import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { prisma } from '../../lib/prisma.js';
import { getPGlite, withTransaction } from '../../lib/db.js';
import { AppError } from '../../middleware/errorHandler.js';
import { randomUUID } from 'crypto';

export const bankRoutes = Router();
bankRoutes.use(requireAuth);

bankRoutes.get('/accounts', requirePermission('bank_gst.view'), async (req, res, next) => {
  try {
    const list = await prisma.bankAccount.findMany({ orderBy: { createdAt: 'desc' } });
    res.json({ data: list });
  } catch (err) { next(err); }
});

bankRoutes.post('/accounts', requirePermission('bank_gst.create'), async (req, res, next) => {
  try {
    const { name, accountNumber, ifsc, bankName, storeId } = req.body;
    if (!name || !accountNumber) throw new AppError('name and accountNumber are required', 400, 'VALIDATION_ERROR');
    const pglite = getPGlite();
    const resolvedStore = storeId || (await pglite.query(`SELECT id FROM stores LIMIT 1`)).rows[0] as any;
    const stId = typeof resolvedStore === 'string' ? resolvedStore : resolvedStore?.id;
    const acc = await prisma.bankAccount.create({
      data: { id: randomUUID(), name, accountNumber, ifsc, bankName, storeId: stId }
    });
    res.status(201).json({ data: acc });
  } catch (err) { next(err); }
});

bankRoutes.get('/accounts/:id/statement', requirePermission('bank_gst.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT * FROM bank_statement_lines WHERE bank_account_id=$1 ORDER BY transaction_date DESC, created_at DESC LIMIT 200`,
      [req.params.id]
    );
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

bankRoutes.post('/accounts/:id/import-statement', requirePermission('bank_gst.create'), async (req, res, next) => {
  try {
    const account = await prisma.bankAccount.findUnique({ where: { id: req.params.id } });
    if (!account) throw new AppError('Bank account not found', 404, 'NOT_FOUND');

    const { lines } = req.body as {
      lines: {
        transactionDate: string;
        description: string;
        debit?: number;
        credit?: number;
        amount?: number;
        reference?: string;
        balance?: number;
      }[];
    };
    if (!Array.isArray(lines) || lines.length === 0) {
      throw new AppError('At least one statement line is required', 400, 'VALIDATION_ERROR');
    }

    const pglite = getPGlite();
    const existingRes = await pglite.query(
      `SELECT TO_CHAR(transaction_date, 'YYYY-MM-DD') as dt, COALESCE(description,'') as desc_text, COALESCE(debit,0) as debit, COALESCE(credit,0) as credit
       FROM "bank_statement_lines" WHERE bank_account_id = $1`,
      [req.params.id]
    );
    const seen = new Set<string>(
      (existingRes.rows as any[]).map(
        (r) => `${r.dt}|${String(r.desc_text).trim().toLowerCase()}|${Number(r.debit).toFixed(2)}|${Number(r.credit).toFixed(2)}`
      )
    );

    const validToInsert: {
      isoDate: string;
      description: string;
      reference: string | null;
      debit: number;
      credit: number;
      balance: number;
    }[] = [];
    let skippedDuplicates = 0;
    const invalidRows: { rowIndex: number; reason: string }[] = [];

    lines.forEach((raw, idx) => {
      const parsedTime = Date.parse(String(raw.transactionDate || '').trim());
      if (Number.isNaN(parsedTime)) {
        invalidRows.push({ rowIndex: idx + 1, reason: 'Invalid transaction date' });
        return;
      }
      const isoDate = new Date(parsedTime).toISOString().slice(0, 10);
      const description = String(raw.description || '').trim();
      if (!description) {
        invalidRows.push({ rowIndex: idx + 1, reason: 'Missing description' });
        return;
      }

      let debit = Number(raw.debit ?? 0);
      let credit = Number(raw.credit ?? 0);
      if (raw.amount !== undefined && raw.debit === undefined && raw.credit === undefined) {
        const amt = Number(raw.amount);
        if (!Number.isFinite(amt) || amt === 0) {
          invalidRows.push({ rowIndex: idx + 1, reason: 'Invalid amount' });
          return;
        }
        if (amt < 0) debit = Math.abs(amt);
        else credit = amt;
      }
      if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0 || (debit === 0 && credit === 0)) {
        invalidRows.push({ rowIndex: idx + 1, reason: 'Debit or credit must be a positive number' });
        return;
      }

      const key = `${isoDate}|${description.toLowerCase()}|${debit.toFixed(2)}|${credit.toFixed(2)}`;
      if (seen.has(key)) {
        skippedDuplicates += 1;
        return;
      }
      seen.add(key);
      validToInsert.push({
        isoDate,
        description,
        reference: raw.reference ? String(raw.reference).trim() : null,
        debit: Math.round(debit * 100) / 100,
        credit: Math.round(credit * 100) / 100,
        balance: Number.isFinite(Number(raw.balance)) ? Number(raw.balance) : 0,
      });
    });

    if (validToInsert.length === 0 && invalidRows.length > 0 && skippedDuplicates === 0) {
      throw new AppError(`All ${invalidRows.length} rows failed validation`, 400, 'VALIDATION_ERROR');
    }

    await withTransaction(async (tx) => {
      for (const row of validToInsert) {
        await tx.query(
          `INSERT INTO "bank_statement_lines" ("id","bank_account_id","transaction_date","description","reference","debit","credit","balance","is_reconciled","created_at")
           VALUES ($1,$2,$3::timestamp,$4,$5,$6,$7,$8,false,CURRENT_TIMESTAMP)`,
          [randomUUID(), req.params.id, row.isoDate, row.description, row.reference, row.debit, row.credit, row.balance]
        );
      }
    });

    res.status(201).json({
      data: {
        importedCount: validToInsert.length,
        skippedDuplicates,
        invalidRows,
      },
    });
  } catch (err) { next(err); }
});

bankRoutes.post('/reconcile', requirePermission('bank_gst.create'), async (req, res, next) => {
  try {
    const { statementLineId, journalLineId } = req.body;
    if (!statementLineId) throw new AppError('statementLineId is required', 400, 'VALIDATION_ERROR');
    const pglite = getPGlite();
    await pglite.query(
      `UPDATE bank_statement_lines SET is_reconciled=true, reconciled_journal_line_id=$1 WHERE id=$2`,
      [journalLineId || null, statementLineId]
    );
    res.json({ data: { reconciled: true } });
  } catch (err) { next(err); }
});

bankRoutes.post('/unreconcile', requirePermission('bank_gst.create'), async (req, res, next) => {
  try {
    const { statementLineId } = req.body;
    if (!statementLineId) throw new AppError('statementLineId is required', 400, 'VALIDATION_ERROR');
    const pglite = getPGlite();
    await pglite.query(
      `UPDATE bank_statement_lines SET is_reconciled=false, reconciled_journal_line_id=NULL WHERE id=$1`,
      [statementLineId]
    );
    res.json({ data: { reconciled: false } });
  } catch (err) { next(err); }
});

bankRoutes.post('/reconcile/:id', requirePermission('bank_gst.create'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    await pglite.query(
      `UPDATE bank_statement_lines SET is_reconciled=true WHERE id=$1 OR bank_account_id=$1`,
      [req.params.id]
    );
    res.json({ data: { reconciled: true, id: req.params.id } });
  } catch (err) { next(err); }
});

bankRoutes.get('/gst', requirePermission('bank_gst.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const reg = await pglite.query(
      `SELECT gt.*, p.document_number as purchase_doc, s.document_number as sale_doc
       FROM gst_transactions gt
       LEFT JOIN purchases p ON gt.reference_id=p.id AND gt.reference_type='PURCHASE'
       LEFT JOIN sales s ON gt.reference_id=s.id AND gt.reference_type='SALE'
       WHERE gt.purchase_class != 'CLASS_B' AND gt.purchase_class != 'B' OR gt.purchase_class IS NULL
       ORDER BY gt.transaction_date DESC LIMIT 500`
    );
    const rows = reg.rows as any[];
    const outputTax = rows.filter(x => x.type === 'OUTPUT').reduce((s, x) => s + Number(x.cgst || 0) + Number(x.sgst || 0) + Number(x.igst || 0), 0);
    const inputTax = rows.filter(x => x.type === 'INPUT').reduce((s, x) => s + Number(x.cgst || 0) + Number(x.sgst || 0) + Number(x.igst || 0), 0);
    res.json({ data: { outputTax, inputTax, netPayable: outputTax - inputTax, transactions: rows } });
  } catch (err) { next(err); }
});

bankRoutes.get('/gst-register', requirePermission('bank_gst.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT gt.*, p.document_number as purchase_doc, s.document_number as sale_doc
       FROM gst_transactions gt
       LEFT JOIN purchases p ON gt.reference_id=p.id AND gt.reference_type='PURCHASE'
       LEFT JOIN sales s ON gt.reference_id=s.id AND gt.reference_type='SALE'
       WHERE gt.purchase_class != 'CLASS_B' AND gt.purchase_class != 'B' OR gt.purchase_class IS NULL
       ORDER BY gt.transaction_date DESC LIMIT 500`
    );
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

bankRoutes.get('/gst-summary', requirePermission('bank_gst.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT DATE_TRUNC('month', transaction_date) as month,
              SUM(CASE WHEN type='OUTPUT' THEN taxable_value ELSE 0 END) as output_taxable,
              SUM(CASE WHEN type='OUTPUT' THEN (cgst + sgst + igst) ELSE 0 END) as output_tax,
              SUM(CASE WHEN type='INPUT' THEN taxable_value ELSE 0 END) as input_taxable,
              SUM(CASE WHEN type='INPUT' THEN (cgst + sgst + igst) ELSE 0 END) as input_tax
       FROM gst_transactions
       WHERE purchase_class!='CLASS_B' AND purchase_class!='B' OR purchase_class IS NULL
       GROUP BY DATE_TRUNC('month', transaction_date)
       ORDER BY month DESC`
    );
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

