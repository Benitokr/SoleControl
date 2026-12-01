import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { prisma } from '../../lib/prisma.js';
import { getPGlite, withTransaction } from '../../lib/db.js';
import { AppError } from '../../middleware/errorHandler.js';
import { randomUUID } from 'crypto';

export const accountingRoutes = Router();
accountingRoutes.use(requireAuth);

// GET /accounts
accountingRoutes.get('/accounts', requirePermission('accounting.view'), async (req, res, next) => {
  try {
    const accounts = await prisma.account.findMany({ orderBy: { code: 'asc' } });
    res.json({ data: accounts });
  } catch (err) { next(err); }
});

// POST /accounts
accountingRoutes.post('/accounts', requirePermission('accounting.create'), async (req, res, next) => {
  try {
    const { code, name, type, parentId } = req.body;
    if (!code || !name || !type) throw new AppError('code, name, type are required', 400, 'VALIDATION_ERROR');
    const account = await prisma.account.create({ data: { id: randomUUID(), code, name, type, parentId } });
    res.status(201).json({ data: account });
  } catch (err) { next(err); }
});

// GET /ledger/:accountId
accountingRoutes.get('/ledger/:accountId', requirePermission('accounting.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT jl.*, je.reference, je.posted_at FROM journal_lines jl JOIN journal_entries je ON jl.entry_id=je.id WHERE jl.account_id=$1 AND je.status='POSTED' ORDER BY je.posted_at DESC LIMIT 100`,
      [req.params.accountId]
    );
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

// GET /trial-balance
accountingRoutes.get('/trial-balance', requirePermission('accounting.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT a.code, a.name, a.type, COALESCE(SUM(CASE WHEN jl.type='DEBIT' THEN jl.amount ELSE 0 END),0) as debit, COALESCE(SUM(CASE WHEN jl.type='CREDIT' THEN jl.amount ELSE 0 END),0) as credit FROM accounts a LEFT JOIN journal_lines jl ON jl.account_id=a.id LEFT JOIN journal_entries je ON jl.entry_id=je.id AND je.status='POSTED' GROUP BY a.id,a.code,a.name,a.type ORDER BY a.code`
    );
    const rows = r.rows as any[];
    const totalDebit = rows.reduce((s, x) => s + parseFloat(x.debit || '0'), 0);
    const totalCredit = rows.reduce((s, x) => s + parseFloat(x.credit || '0'), 0);
    res.json({ data: rows, meta: { totalDebit, totalCredit, balanced: Math.abs(totalDebit - totalCredit) < 0.01 } });
  } catch (err) { next(err); }
});

// GET /pl
accountingRoutes.get('/pl', requirePermission('accounting.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT a.code, a.name, a.type, COALESCE(SUM(CASE WHEN jl.type='CREDIT' THEN jl.amount ELSE -jl.amount END),0) as net_amount FROM accounts a LEFT JOIN journal_lines jl ON jl.account_id=a.id LEFT JOIN journal_entries je ON jl.entry_id=je.id AND je.status='POSTED' WHERE a.type IN ('REVENUE','INCOME','EXPENSE','COGS') GROUP BY a.id,a.code,a.name,a.type ORDER BY a.type, a.code`
    );
    const rows = r.rows as any[];
    const revenue = rows.filter(x => ['REVENUE','INCOME'].includes(x.type));
    const expenses = rows.filter(x => ['EXPENSE','COGS'].includes(x.type));
    const totalRevenue = revenue.reduce((s, x) => s + parseFloat(x.net_amount || '0'), 0);
    const totalExpenses = expenses.reduce((s, x) => s + Math.abs(parseFloat(x.net_amount || '0')), 0);
    res.json({ data: { revenue, expenses, totalRevenue, totalExpenses, grossProfit: totalRevenue - totalExpenses, netProfit: totalRevenue - totalExpenses } });
  } catch (err) { next(err); }
});

// GET /balance-sheet
accountingRoutes.get('/balance-sheet', requirePermission('accounting.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT a.code, a.name, a.type, COALESCE(SUM(CASE WHEN jl.type='DEBIT' THEN jl.amount ELSE -jl.amount END),0) as balance FROM accounts a LEFT JOIN journal_lines jl ON jl.account_id=a.id LEFT JOIN journal_entries je ON jl.entry_id=je.id AND je.status='POSTED' WHERE a.type IN ('ASSET','LIABILITY','EQUITY','CAPITAL') GROUP BY a.id,a.code,a.name,a.type ORDER BY a.type, a.code`
    );
    const rows = r.rows as any[];
    const assets = rows.filter(x => x.type === 'ASSET');
    const liabilities = rows.filter(x => x.type === 'LIABILITY');
    const equity = rows.filter(x => ['EQUITY','CAPITAL'].includes(x.type));
    const totalAssets = assets.reduce((s, x) => s + parseFloat(x.balance || '0'), 0);
    const totalLiabilities = liabilities.reduce((s, x) => s + parseFloat(x.balance || '0'), 0);
    const totalEquity = equity.reduce((s, x) => s + parseFloat(x.balance || '0'), 0);
    res.json({ data: { assets, liabilities, equity, totalAssets, totalLiabilities, totalEquity } });
  } catch (err) { next(err); }
});

// POST /journals
accountingRoutes.post('/journals', requirePermission('accounting.create'), async (req, res, next) => {
  try {
    const { reference, type, notes, storeId, lines } = req.body;
    if (!reference || !lines?.length) throw new AppError('reference and lines are required', 400, 'VALIDATION_ERROR');
    const totalDebit = lines.filter((l: any) => l.type === 'DEBIT').reduce((s: number, l: any) => s + Number(l.amount), 0);
    const totalCredit = lines.filter((l: any) => l.type === 'CREDIT').reduce((s: number, l: any) => s + Number(l.amount), 0);
    if (Math.abs(totalDebit - totalCredit) > 0.01) throw new AppError(`Journal does not balance: DR ${totalDebit} CR ${totalCredit}`, 400, 'UNBALANCED_JOURNAL');
    const pglite = getPGlite();
    const entryId = randomUUID();
    const resolvedStore = storeId || (await pglite.query(`SELECT id FROM stores LIMIT 1`)).rows[0] as any;
    const stId = typeof resolvedStore === 'string' ? resolvedStore : resolvedStore?.id;
    await pglite.query(
      `INSERT INTO journal_entries (id,store_id,reference,reference_type,reference_id,type,status,description,total_debit,total_credit,notes,created_by,created_at,updated_at) VALUES ($1,$2,$3,'MANUAL',$1,$4,'DRAFT',$5,$6,$7,$5,$8,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
      [entryId, stId, reference, type || 'MANUAL', notes || reference, totalDebit, totalCredit, req.user!.id]
    );
    for (const line of lines as any[]) {
      const accRes = await pglite.query(`SELECT id, code, name FROM accounts WHERE id=$1 LIMIT 1`, [line.accountId]);
      const acc = (accRes.rows[0] as any) || { code: '0000', name: 'Account' };
      const amt = Number(line.amount);
      const dr = line.type === 'DEBIT' ? amt : 0;
      const cr = line.type === 'CREDIT' ? amt : 0;
      await pglite.query(
        `INSERT INTO journal_lines (id,journal_entry_id,entry_id,account_id,account_code,account_name,type,debit,credit,amount,description) VALUES ($1,$2,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [randomUUID(), entryId, line.accountId, acc.code, acc.name, line.type, dr, cr, amt, line.description || '']
      );
    }
    res.status(201).json({ data: { id: entryId, status: 'DRAFT', reference, totalDebit, totalCredit } });
  } catch (err) { next(err); }
});

// GET /journals
accountingRoutes.get('/journals', requirePermission('accounting.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const { status } = req.query as any;
    const where = status ? `WHERE je.status=$1` : '';
    const params = status ? [status] : [];
    const r = await pglite.query(`SELECT je.* FROM journal_entries je ${where} ORDER BY je.created_at DESC LIMIT 100`, params);
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

// GET /journals/:id
accountingRoutes.get('/journals/:id', requirePermission('accounting.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const [entry, lines] = await Promise.all([
      pglite.query(`SELECT * FROM journal_entries WHERE id=$1`, [req.params.id]),
      pglite.query(`SELECT jl.*, a.name as account_name, a.code as account_code FROM journal_lines jl JOIN accounts a ON jl.account_id=a.id WHERE jl.entry_id=$1`, [req.params.id]),
    ]);
    if (!entry.rows.length) throw new AppError('Journal entry not found', 404, 'NOT_FOUND');
    res.json({ data: { ...(entry.rows[0] as any), lines: lines.rows } });
  } catch (err) { next(err); }
});

// POST /journals/:id/approve
accountingRoutes.post('/journals/:id/approve', requirePermission('accounting.approve'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(`SELECT status FROM journal_entries WHERE id=$1`, [req.params.id]);
    if (!r.rows.length) throw new AppError('Journal not found', 404, 'NOT_FOUND');
    if ((r.rows[0] as any).status === 'POSTED') throw new AppError('Journal already posted', 400, 'ALREADY_POSTED');
    await pglite.query(
      `UPDATE journal_entries SET status='POSTED', posted_by=$1, posted_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE id=$2`,
      [req.user!.id, req.params.id]
    );
    res.json({ data: { status: 'POSTED' } });
  } catch (err) { next(err); }
});

// POST /journals/:id/reverse
accountingRoutes.post('/journals/:id/reverse', requirePermission('accounting.approve'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const [entryRes, linesRes] = await Promise.all([
      pglite.query(`SELECT * FROM journal_entries WHERE id=$1`, [req.params.id]),
      pglite.query(`SELECT * FROM journal_lines WHERE entry_id=$1`, [req.params.id]),
    ]);
    if (!entryRes.rows.length) throw new AppError('Journal not found', 404, 'NOT_FOUND');
    const original = entryRes.rows[0] as any;
    if (original.status !== 'POSTED') throw new AppError('Only POSTED journals can be reversed', 400, 'INVALID_STATE');
    const revId = randomUUID();
    await pglite.query(
      `INSERT INTO journal_entries (id,store_id,reference,type,status,total_debit,total_credit,notes,posted_by,posted_at,created_by,created_at,updated_at) VALUES ($1,$2,$3,$4,'POSTED',$5,$6,$7,$8,CURRENT_TIMESTAMP,$9,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
      [revId, original.store_id, `REV-${original.reference}`, original.type, original.total_debit, original.total_credit, `Reversal of ${original.id}`, req.user!.id, req.user!.id]
    );
    for (const line of linesRes.rows as any[]) {
      await pglite.query(
        `INSERT INTO journal_lines (id,entry_id,account_id,type,amount,description) VALUES ($1,$2,$3,$4,$5,$6)`,
        [randomUUID(), revId, line.account_id, line.type === 'DEBIT' ? 'CREDIT' : 'DEBIT', line.amount, `Reversal: ${line.description || ''}`]
      );
    }
    res.json({ data: { reversalId: revId, originalId: req.params.id } });
  } catch (err) { next(err); }
});

// GET /cashbook
accountingRoutes.get('/cashbook', requirePermission('accounting.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT je.posted_at, je.reference, jl.type, jl.amount, jl.description FROM journal_lines jl JOIN journal_entries je ON jl.entry_id=je.id JOIN accounts a ON jl.account_id=a.id WHERE a.code='1000' AND je.status='POSTED' ORDER BY je.posted_at DESC LIMIT 200`
    );
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

// GET /payment-register
accountingRoutes.get('/payment-register', requirePermission('accounting.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT pr.*, v.name as vendor_name FROM payment_receipts pr LEFT JOIN vendors v ON pr.party_id=v.id WHERE pr.party_type='VENDOR' ORDER BY pr.created_at DESC LIMIT 200`
    );
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

// POST /payments — record a vendor payment, reduce payable balance, and post balanced journal
accountingRoutes.post('/payments', requirePermission('accounting.create'), async (req, res, next) => {
  try {
    const { vendorId, amount, paymentMode, reference, notes, storeId } = req.body as {
      vendorId: string;
      amount: number;
      paymentMode?: string;
      reference?: string;
      notes?: string;
      storeId?: string;
    };
    const amt = Number(amount);
    if (!vendorId || !Number.isFinite(amt) || amt <= 0) {
      throw new AppError('vendorId and a positive amount are required', 400, 'VALIDATION_ERROR');
    }

    const pglite = getPGlite();
    const vRes = await pglite.query(`SELECT id, name, balance FROM "vendors" WHERE id = $1 LIMIT 1`, [vendorId]);
    if (!vRes.rows.length) throw new AppError('Vendor not found', 404, 'NOT_FOUND');
    const vendor = vRes.rows[0] as any;

    let stId = storeId || req.user!.storeId;
    if (!stId) {
      const storeRes = await pglite.query(`SELECT id FROM "stores" LIMIT 1`);
      stId = (storeRes.rows[0] as any)?.id || 'default';
    }

    const mode = (paymentMode || 'BANK_TRANSFER').toUpperCase();
    const receiptId = randomUUID();
    const docNumber = `PAY-${receiptId.slice(0, 8).toUpperCase()}`;

    const result = await withTransaction(async (tx) => {
      await tx.query(
        `UPDATE "vendors" SET balance = GREATEST(0, COALESCE(balance, 0) - $1), updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
        [amt, vendorId]
      );

      await tx.query(
        `INSERT INTO "payment_receipts" ("id","store_id","party_type","party_id","doc_number","amount","mode","reference","created_at")
         VALUES ($1,$2,'VENDOR',$3,$4,$5,$6,$7,CURRENT_TIMESTAMP)`,
        [receiptId, stId, vendorId, docNumber, amt, mode, reference || notes || `Payment to ${vendor.name}`]
      );

      const creditCode = mode === 'CASH' ? '1000' : '1010';
      let creditAccRes = await tx.query(`SELECT id, code, name FROM "accounts" WHERE "code" = $1 LIMIT 1`, [creditCode]);
      if (!creditAccRes.rows.length) {
        creditAccRes = await tx.query(`SELECT id, code, name FROM "accounts" WHERE "code" = '1000' LIMIT 1`);
      }
      const apAccRes = await tx.query(`SELECT id, code, name FROM "accounts" WHERE "code" = '2000' LIMIT 1`);
      const creditAcc = creditAccRes.rows[0] as any;
      const apAcc = apAccRes.rows[0] as any;

      let journalEntryId: string | null = null;
      if (apAcc?.id && creditAcc?.id) {
        journalEntryId = randomUUID();
        const desc = `Vendor payment (${docNumber}) to ${vendor.name}`;
        await tx.query(
          `INSERT INTO "journal_entries" ("id","store_id","reference","reference_type","reference_id","type","status","description","total_debit","total_credit","notes","posted_by","posted_at","created_by","created_at","updated_at")
           VALUES ($1,$2,$3,'VENDOR_PAYMENT',$4,'VENDOR_PAYMENT','POSTED',$5,$6,$6,$5,$7,CURRENT_TIMESTAMP,$7,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
          [journalEntryId, stId, docNumber, receiptId, desc, amt, req.user!.id]
        );
        await tx.query(
          `INSERT INTO "journal_lines" ("id","journal_entry_id","entry_id","account_id","account_code","account_name","type","debit","credit","amount","description") VALUES ($1,$2,$2,$3,$4,$5,'DEBIT',$6,0,$6,$7)`,
          [randomUUID(), journalEntryId, apAcc.id, apAcc.code, apAcc.name, amt, desc]
        );
        await tx.query(
          `INSERT INTO "journal_lines" ("id","journal_entry_id","entry_id","account_id","account_code","account_name","type","debit","credit","amount","description") VALUES ($1,$2,$2,$3,$4,$5,'CREDIT',0,$6,$6,$7)`,
          [randomUUID(), journalEntryId, creditAcc.id, creditAcc.code, creditAcc.name, amt, `Paid via ${mode}`]
        );
      }

      const updV = await tx.query(`SELECT balance FROM "vendors" WHERE id = $1`, [vendorId]);
      return {
        id: receiptId,
        docNumber,
        vendorId,
        amount: amt,
        mode,
        newBalance: Number((updV.rows[0] as any)?.balance || 0),
        journalEntryId,
      };
    });

    res.status(201).json({ data: result });
  } catch (err) { next(err); }
});

async function ensureExpensesTable() {
  const pglite = getPGlite();
  await pglite.query(`
    CREATE TABLE IF NOT EXISTS "expenses" (
      "id" TEXT PRIMARY KEY,
      "store_id" TEXT NOT NULL,
      "expense_date" DATE NOT NULL DEFAULT CURRENT_DATE,
      "category" TEXT NOT NULL,
      "description" TEXT NOT NULL,
      "amount" NUMERIC(14,2) NOT NULL,
      "payment_mode" TEXT NOT NULL DEFAULT 'CASH',
      "reference" TEXT,
      "account_id" TEXT,
      "journal_entry_id" TEXT,
      "actor_id" TEXT,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

// GET /expenses
accountingRoutes.get('/expenses', requirePermission('accounting.view'), async (req, res, next) => {
  try {
    await ensureExpensesTable();
    const pglite = getPGlite();
    const r = await pglite.query(`SELECT * FROM "expenses" ORDER BY expense_date DESC, created_at DESC LIMIT 200`);
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

// POST /expenses
accountingRoutes.post('/expenses', requirePermission('accounting.create'), async (req, res, next) => {
  try {
    await ensureExpensesTable();
    const { category, description, amount, paymentMode, expenseDate, reference, accountId, storeId } = req.body as {
      category: string;
      description: string;
      amount: number;
      paymentMode?: string;
      expenseDate?: string;
      reference?: string;
      accountId?: string;
      storeId?: string;
    };
    const amt = Number(amount);
    if (!category?.trim() || !description?.trim() || !Number.isFinite(amt) || amt <= 0) {
      throw new AppError('Category, description, and a positive amount are required', 400, 'VALIDATION_ERROR');
    }

    const pglite = getPGlite();
    let stId = storeId || req.user!.storeId;
    if (!stId) {
      const storeRes = await pglite.query(`SELECT id FROM "stores" LIMIT 1`);
      stId = (storeRes.rows[0] as any)?.id || 'default';
    }
    const id = randomUUID();
    const mode = (paymentMode || 'CASH').toUpperCase();

    // Find credit account (1010 Bank for BANK/UPI/CARD, else 1000 Cash)
    const creditCode = mode === 'CASH' ? '1000' : '1010';
    let creditAccRes = await pglite.query(`SELECT id, code, name FROM "accounts" WHERE "code" = $1 LIMIT 1`, [creditCode]);
    if (!creditAccRes.rows.length) {
      creditAccRes = await pglite.query(`SELECT id, code, name FROM "accounts" WHERE "code" = '1000' LIMIT 1`);
    }
    const creditAcc = creditAccRes.rows[0] as any;
    // Find debit expense account (provided or 5100/5000/any EXPENSE)
    let debitAcc: any = null;
    if (accountId) {
      const dRes = await pglite.query(`SELECT id, code, name FROM "accounts" WHERE id = $1 LIMIT 1`, [accountId]);
      debitAcc = dRes.rows[0];
    } else {
      const expAccRes = await pglite.query(
        `SELECT id, code, name FROM "accounts" WHERE "type" = 'EXPENSE' ORDER BY code DESC LIMIT 1`
      );
      debitAcc = expAccRes.rows[0];
    }
    const debitAccId = debitAcc?.id;

    let journalEntryId: string | null = null;
    if (debitAcc?.id && creditAcc?.id) {
      journalEntryId = randomUUID();
      const ref = reference?.trim() || `EXP-${id.slice(0, 8).toUpperCase()}`;
      await pglite.query(
        `INSERT INTO "journal_entries" ("id","store_id","reference","reference_type","reference_id","type","status","description","total_debit","total_credit","notes","posted_by","posted_at","created_by","created_at","updated_at")
         VALUES ($1,$2,$3,'EXPENSE',$4,'EXPENSE','POSTED',$5,$6,$6,$5,$7,CURRENT_TIMESTAMP,$7,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
        [journalEntryId, stId, ref, id, `${category.trim()}: ${description.trim()}`, amt, req.user!.id]
      );
      await pglite.query(
        `INSERT INTO "journal_lines" ("id","journal_entry_id","entry_id","account_id","account_code","account_name","type","debit","credit","amount","description") VALUES ($1,$2,$2,$3,$4,$5,'DEBIT',$6,0,$6,$7)`,
        [randomUUID(), journalEntryId, debitAcc.id, debitAcc.code, debitAcc.name, amt, description.trim()]
      );
      await pglite.query(
        `INSERT INTO "journal_lines" ("id","journal_entry_id","entry_id","account_id","account_code","account_name","type","debit","credit","amount","description") VALUES ($1,$2,$2,$3,$4,$5,'CREDIT',0,$6,$6,$7)`,
        [randomUUID(), journalEntryId, creditAcc.id, creditAcc.code, creditAcc.name, amt, `Paid via ${mode}`]
      );
    }

    const r = await pglite.query(
      `INSERT INTO "expenses" ("id","store_id","expense_date","category","description","amount","payment_mode","reference","account_id","journal_entry_id","actor_id")
       VALUES ($1,$2,COALESCE($3::date, CURRENT_DATE),$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [id, stId, expenseDate || null, category.trim(), description.trim(), amt, mode, reference?.trim() || null, debitAccId || null, journalEntryId, req.user!.id]
    );
    res.status(201).json({ data: r.rows[0] });
  } catch (err) { next(err); }
});

async function ensureChequesTable() {
  const pglite = getPGlite();
  await pglite.query(`
    CREATE TABLE IF NOT EXISTS "cheques" (
      "id" TEXT PRIMARY KEY,
      "store_id" TEXT NOT NULL,
      "cheque_number" TEXT NOT NULL,
      "cheque_date" DATE NOT NULL DEFAULT CURRENT_DATE,
      "direction" TEXT NOT NULL DEFAULT 'RECEIVED',
      "party_name" TEXT NOT NULL,
      "bank_name" TEXT,
      "amount" NUMERIC(14,2) NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'PENDING',
      "bounce_reason" TEXT,
      "notes" TEXT,
      "created_by" TEXT,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

accountingRoutes.get('/cheques', requirePermission('accounting.view'), async (req, res, next) => {
  try {
    await ensureChequesTable();
    const pglite = getPGlite();
    const { status } = req.query as Record<string, string>;
    const where = status && status !== 'ALL' ? `WHERE status = $1` : '';
    const params = status && status !== 'ALL' ? [status.toUpperCase()] : [];
    const r = await pglite.query(`SELECT * FROM "cheques" ${where} ORDER BY cheque_date DESC, created_at DESC LIMIT 200`, params);
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

accountingRoutes.post('/cheques', requirePermission('accounting.create'), async (req, res, next) => {
  try {
    await ensureChequesTable();
    const { chequeNumber, chequeDate, direction, partyName, bankName, amount, notes, storeId } = req.body as {
      chequeNumber: string;
      chequeDate?: string;
      direction?: string;
      partyName: string;
      bankName?: string;
      amount: number;
      notes?: string;
      storeId?: string;
    };
    const amt = Number(amount);
    if (!chequeNumber?.trim() || !partyName?.trim() || !Number.isFinite(amt) || amt <= 0) {
      throw new AppError('chequeNumber, partyName, and a positive amount are required', 400, 'VALIDATION_ERROR');
    }
    const pglite = getPGlite();
    let stId = storeId || req.user!.storeId;
    if (!stId) {
      const storeRes = await pglite.query(`SELECT id FROM "stores" LIMIT 1`);
      stId = (storeRes.rows[0] as any)?.id || 'default';
    }
    const id = randomUUID();
    const r = await pglite.query(
      `INSERT INTO "cheques" ("id","store_id","cheque_number","cheque_date","direction","party_name","bank_name","amount","status","notes","created_by")
       VALUES ($1,$2,$3,COALESCE($4::date, CURRENT_DATE),$5,$6,$7,$8,'PENDING',$9,$10) RETURNING *`,
      [id, stId, chequeNumber.trim(), chequeDate || null, (direction || 'RECEIVED').toUpperCase(), partyName.trim(), bankName?.trim() || null, amt, notes?.trim() || null, req.user!.id]
    );
    res.status(201).json({ data: r.rows[0] });
  } catch (err) { next(err); }
});

accountingRoutes.post('/cheques/:id/status', requirePermission('accounting.edit'), async (req, res, next) => {
  try {
    await ensureChequesTable();
    const { status, bounceReason } = req.body as { status: string; bounceReason?: string };
    const nextStatus = String(status || '').toUpperCase();
    if (!['PENDING', 'DEPOSITED', 'CLEARED', 'BOUNCED'].includes(nextStatus)) {
      throw new AppError('Invalid cheque status', 400, 'VALIDATION_ERROR');
    }
    if (nextStatus === 'BOUNCED' && !bounceReason?.trim()) {
      throw new AppError('Bounce reason is required when marking a cheque BOUNCED', 400, 'VALIDATION_ERROR');
    }
    const pglite = getPGlite();
    const r = await pglite.query(
      `UPDATE "cheques" SET status = $1, bounce_reason = $2 WHERE id = $3 RETURNING *`,
      [nextStatus, nextStatus === 'BOUNCED' ? bounceReason!.trim() : null, req.params.id]
    );
    if (!r.rows.length) throw new AppError('Cheque not found', 404, 'NOT_FOUND');
    res.json({ data: r.rows[0] });
  } catch (err) { next(err); }
});

async function ensureAllocationsTable() {
  const pglite = getPGlite();
  await pglite.query(`
    CREATE TABLE IF NOT EXISTS "payment_allocations" (
      "id" TEXT PRIMARY KEY,
      "receipt_id" TEXT NOT NULL,
      "target_type" TEXT NOT NULL,
      "target_id" TEXT NOT NULL,
      "amount" NUMERIC(14,2) NOT NULL,
      "notes" TEXT,
      "allocated_by" TEXT,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

accountingRoutes.get('/allocations', requirePermission('accounting.view'), async (_req, res, next) => {
  try {
    await ensureAllocationsTable();
    const pglite = getPGlite();
    const [receiptsRes, purchasesRes, allocRes] = await Promise.all([
      pglite.query(`SELECT pr.*, COALESCE((SELECT SUM(pa.amount) FROM "payment_allocations" pa WHERE pa.receipt_id = pr.id), 0) as allocated_amount FROM "payment_receipts" pr ORDER BY pr.created_at DESC LIMIT 100`),
      pglite.query(`SELECT p.id, p.document_number, p.bill_number, p.total_amount, v.name as vendor_name FROM "purchases" p LEFT JOIN "vendors" v ON v.id = p.vendor_id ORDER BY p.created_at DESC LIMIT 100`),
      pglite.query(`SELECT pa.*, pr.doc_number as receipt_doc, pr.mode FROM "payment_allocations" pa LEFT JOIN "payment_receipts" pr ON pr.id = pa.receipt_id ORDER BY pa.created_at DESC LIMIT 200`),
    ]);
    res.json({ data: { receipts: receiptsRes.rows, purchases: purchasesRes.rows, allocations: allocRes.rows } });
  } catch (err) { next(err); }
});

accountingRoutes.post('/payments/allocate', requirePermission('accounting.create'), async (req, res, next) => {
  try {
    await ensureAllocationsTable();
    const { receiptId, targetType, targetId, amount, notes } = req.body as {
      receiptId: string;
      targetType?: string;
      targetId: string;
      amount: number;
      notes?: string;
    };
    const amt = Number(amount);
    if (!receiptId || !targetId || !Number.isFinite(amt) || amt <= 0) {
      throw new AppError('receiptId, targetId, and a positive amount are required', 400, 'VALIDATION_ERROR');
    }
    const pglite = getPGlite();
    const recRes = await pglite.query(`SELECT id, amount FROM "payment_receipts" WHERE id = $1 LIMIT 1`, [receiptId]);
    if (!recRes.rows.length) throw new AppError('Payment receipt not found', 404, 'NOT_FOUND');
    const receiptTotal = Number((recRes.rows[0] as any).amount || 0);
    const prevAllocRes = await pglite.query(`SELECT COALESCE(SUM(amount),0) as total FROM "payment_allocations" WHERE receipt_id = $1`, [receiptId]);
    const alreadyAllocated = Number((prevAllocRes.rows[0] as any)?.total || 0);
    if (alreadyAllocated + amt > receiptTotal + 0.01) {
      throw new AppError(`Allocation exceeds unallocated receipt balance (${Math.max(0, receiptTotal - alreadyAllocated)})`, 400, 'VALIDATION_ERROR');
    }
    const id = randomUUID();
    const r = await pglite.query(
      `INSERT INTO "payment_allocations" ("id","receipt_id","target_type","target_id","amount","notes","allocated_by")
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [id, receiptId, (targetType || 'PURCHASE').toUpperCase(), targetId, amt, notes?.trim() || null, req.user!.id]
    );
    res.status(201).json({ data: r.rows[0] });
  } catch (err) { next(err); }
});

