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

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

async function ensureGstPrepTables() {
  const pglite = getPGlite();
  await pglite.query(`
    CREATE TABLE IF NOT EXISTS "gst_return_preparations" (
      "id" TEXT PRIMARY KEY,
      "store_id" TEXT NOT NULL,
      "return_type" TEXT NOT NULL,
      "period" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'DRAFT',
      "summary_json" JSONB,
      "notes" TEXT,
      "updated_by" TEXT,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pglite.query(`
    CREATE TABLE IF NOT EXISTS "e_invoices" (
      "id" TEXT PRIMARY KEY,
      "store_id" TEXT NOT NULL,
      "sale_id" TEXT NOT NULL UNIQUE,
      "invoice_number" TEXT NOT NULL,
      "invoice_date" TIMESTAMPTZ,
      "customer_name" TEXT,
      "customer_gstin" TEXT,
      "taxable_value" NUMERIC(14,2) NOT NULL DEFAULT 0,
      "tax_amount" NUMERIC(14,2) NOT NULL DEFAULT 0,
      "total_amount" NUMERIC(14,2) NOT NULL DEFAULT 0,
      "irn_status" TEXT NOT NULL DEFAULT 'PENDING',
      "validation_errors" JSONB,
      "notes" TEXT,
      "updated_by" TEXT,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

function resolvePeriodBounds(period?: string): { period: string; start: string; end: string } {
  const now = new Date();
  const clean = period && /^\d{4}-\d{2}$/.test(period)
    ? period
    : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [y, m] = clean.split('-').map(Number);
  const start = `${clean}-01`;
  const nextMonth = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return { period: clean, start, end: nextMonth };
}

function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
}

async function computeGstr1Data(periodInput?: string, category?: string, search?: string) {
  await ensureGstPrepTables();
  const { period, start, end } = resolvePeriodBounds(periodInput);
  const pglite = getPGlite();
  const salesRes = await pglite.query(
    `SELECT s.id, s.document_number, s.created_at, s.subtotal, s.discount_amount, s.tax_amount, s.total_amount, s.status,
            c.name as customer_name, c.phone as customer_phone, c.gstin as customer_gstin,
            gt.taxable_value as gt_taxable, gt.cgst as gt_cgst, gt.sgst as gt_sgst, gt.igst as gt_igst
     FROM "sales" s
     LEFT JOIN "customers" c ON c.id = s.customer_id
     LEFT JOIN "gst_transactions" gt ON gt.reference_id = s.id AND gt.reference_type = 'SALE'
     WHERE s.created_at >= $1::date AND s.created_at < $2::date
       AND UPPER(COALESCE(s.status, 'COMPLETED')) NOT IN ('VOID', 'VOIDED', 'CANCELLED')
     ORDER BY s.created_at DESC LIMIT 1000`,
    [start, end]
  );

  let rows = (salesRes.rows as any[]).map((r) => {
    const gstin = (r.customer_gstin || '').trim().toUpperCase();
    const isB2B = gstin.length > 0;
    const total = Number(r.total_amount || 0);
    const tax = Number(r.tax_amount || 0);
    const taxable = r.gt_taxable != null ? Number(r.gt_taxable) : Math.max(0, total - tax);
    const cgst = r.gt_cgst != null ? Number(r.gt_cgst) : Number((tax / 2).toFixed(2));
    const sgst = r.gt_sgst != null ? Number(r.gt_sgst) : Number((tax - cgst).toFixed(2));
    const igst = r.gt_igst != null ? Number(r.gt_igst) : 0;
    const gstRate = taxable > 0 ? Math.round(((cgst + sgst + igst) / taxable) * 100) : 0;
    const issues: string[] = [];
    if (isB2B && !GSTIN_REGEX.test(gstin)) issues.push('Invalid 15-char customer GSTIN');
    if (tax > 0 && r.gt_taxable == null) issues.push('Missing gst_transactions entry (derived from invoice)');
    return {
      id: r.id,
      document_number: r.document_number,
      invoice_date: r.created_at,
      customer_name: r.customer_name || 'Walk-in Customer',
      customer_gstin: gstin || null,
      category: isB2B ? 'B2B' : 'B2C',
      taxable_value: Number(taxable.toFixed(2)),
      gst_rate: gstRate,
      cgst: Number(cgst.toFixed(2)),
      sgst: Number(sgst.toFixed(2)),
      igst: Number(igst.toFixed(2)),
      total_amount: Number(total.toFixed(2)),
      issues,
    };
  });

  if (category && category !== 'ALL') {
    rows = rows.filter((x) => x.category === category.toUpperCase());
  }
  if (search?.trim()) {
    const q = search.trim().toLowerCase();
    rows = rows.filter(
      (x) =>
        (x.document_number || '').toLowerCase().includes(q) ||
        (x.customer_name || '').toLowerCase().includes(q) ||
        (x.customer_gstin || '').toLowerCase().includes(q)
    );
  }

  const summary = {
    period,
    invoiceCount: rows.length,
    b2bCount: rows.filter((x) => x.category === 'B2B').length,
    b2cCount: rows.filter((x) => x.category === 'B2C').length,
    taxableValue: Number(rows.reduce((s, x) => s + x.taxable_value, 0).toFixed(2)),
    cgst: Number(rows.reduce((s, x) => s + x.cgst, 0).toFixed(2)),
    sgst: Number(rows.reduce((s, x) => s + x.sgst, 0).toFixed(2)),
    igst: Number(rows.reduce((s, x) => s + x.igst, 0).toFixed(2)),
    totalTax: Number(rows.reduce((s, x) => s + x.cgst + x.sgst + x.igst, 0).toFixed(2)),
    totalValue: Number(rows.reduce((s, x) => s + x.total_amount, 0).toFixed(2)),
    issueCount: rows.filter((x) => x.issues.length > 0).length,
  };

  const prepRes = await pglite.query(
    `SELECT * FROM "gst_return_preparations" WHERE return_type = 'GSTR1' AND period = $1 ORDER BY updated_at DESC LIMIT 1`,
    [period]
  );
  return { period, rows, summary, preparation: prepRes.rows[0] || { status: 'DRAFT', period } };
}

bankRoutes.get('/gstr1', requirePermission('bank_gst.view'), async (req, res, next) => {
  try {
    const { period, category, search } = req.query as Record<string, string>;
    const data = await computeGstr1Data(period, category, search);
    res.json({ data });
  } catch (err) { next(err); }
});

bankRoutes.post('/gstr1/prepare', requirePermission('bank_gst.create'), async (req, res, next) => {
  try {
    const { period, status, notes } = req.body as { period?: string; status?: string; notes?: string };
    const nextStatus = String(status || 'VALIDATED').toUpperCase();
    if (!['DRAFT', 'VALIDATED', 'READY', 'FILED_LOCAL'].includes(nextStatus)) {
      throw new AppError('Invalid preparation status', 400, 'VALIDATION_ERROR');
    }
    const calc = await computeGstr1Data(period);
    const pglite = getPGlite();
    const storeId = req.user!.storeId || 'default';
    await pglite.query(`DELETE FROM "gst_return_preparations" WHERE store_id = $1 AND return_type = 'GSTR1' AND period = $2`, [storeId, calc.period]);
    const id = randomUUID();
    const ins = await pglite.query(
      `INSERT INTO "gst_return_preparations" ("id","store_id","return_type","period","status","summary_json","notes","updated_by")
       VALUES ($1,$2,'GSTR1',$3,$4,$5::jsonb,$6,$7) RETURNING *`,
      [id, storeId, calc.period, nextStatus, JSON.stringify(calc.summary), notes?.trim() || null, req.user!.id]
    );
    res.json({ data: ins.rows[0] });
  } catch (err) { next(err); }
});

bankRoutes.get('/gstr1/export', requirePermission('bank_gst.view'), async (req, res, next) => {
  try {
    const { period, category, search } = req.query as Record<string, string>;
    const calc = await computeGstr1Data(period, category, search);
    const csv = toCsv(
      ['Invoice No', 'Date', 'Category', 'Customer', 'GSTIN', 'Taxable Value', 'GST %', 'CGST', 'SGST', 'IGST', 'Invoice Total', 'Issues'],
      calc.rows.map((r) => [
        r.document_number,
        String(r.invoice_date).slice(0, 10),
        r.category,
        r.customer_name,
        r.customer_gstin || '',
        r.taxable_value,
        r.gst_rate,
        r.cgst,
        r.sgst,
        r.igst,
        r.total_amount,
        r.issues.join('; '),
      ])
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gstr1-${calc.period}.csv"`);
    res.send(csv);
  } catch (err) { next(err); }
});

async function computeGstr2Data(periodInput?: string, pClass?: string, search?: string) {
  await ensureGstPrepTables();
  const { period, start, end } = resolvePeriodBounds(periodInput);
  const pglite = getPGlite();
  const purRes = await pglite.query(
    `SELECT p.id, p.document_number, p.bill_number, p.bill_date, p.class, p.tax_amount, p.total_amount, p.status,
            v.name as vendor_name, v.gstin as vendor_gstin,
            gt.taxable_value as gt_taxable, gt.cgst as gt_cgst, gt.sgst as gt_sgst, gt.igst as gt_igst
     FROM "purchases" p
     LEFT JOIN "vendors" v ON v.id = p.vendor_id
     LEFT JOIN "gst_transactions" gt ON gt.reference_id = p.id AND gt.reference_type = 'PURCHASE'
     WHERE p.bill_date >= $1::date AND p.bill_date < $2::date
       AND UPPER(COALESCE(p.status, 'FINALISED')) NOT IN ('VOID', 'VOIDED', 'CANCELLED')
     ORDER BY p.bill_date DESC LIMIT 1000`,
    [start, end]
  );

  let rows = (purRes.rows as any[]).map((r) => {
    const cls = String(r.class || 'CLASS_A').toUpperCase();
    const isClassA = cls !== 'CLASS_B' && cls !== 'B';
    const gstin = (r.vendor_gstin || '').trim().toUpperCase();
    const total = Number(r.total_amount || 0);
    const tax = Number(r.tax_amount || 0);
    const taxable = r.gt_taxable != null ? Number(r.gt_taxable) : Math.max(0, total - tax);
    const cgst = isClassA ? (r.gt_cgst != null ? Number(r.gt_cgst) : Number((tax / 2).toFixed(2))) : 0;
    const sgst = isClassA ? (r.gt_sgst != null ? Number(r.gt_sgst) : Number((tax - cgst).toFixed(2))) : 0;
    const igst = isClassA && r.gt_igst != null ? Number(r.gt_igst) : 0;
    const issues: string[] = [];
    if (isClassA && !gstin) issues.push('Missing vendor GSTIN for Class A ITC');
    else if (isClassA && !GSTIN_REGEX.test(gstin)) issues.push('Invalid 15-char vendor GSTIN');
    if (isClassA && tax > 0 && r.gt_taxable == null) issues.push('No gst_transactions ITC row (derived from bill)');
    return {
      id: r.id,
      document_number: r.document_number,
      bill_number: r.bill_number,
      bill_date: r.bill_date,
      purchase_class: isClassA ? 'CLASS_A' : 'CLASS_B',
      itc_eligible: isClassA,
      vendor_name: r.vendor_name || 'Unknown Vendor',
      vendor_gstin: gstin || null,
      taxable_value: Number(taxable.toFixed(2)),
      cgst: Number(cgst.toFixed(2)),
      sgst: Number(sgst.toFixed(2)),
      igst: Number(igst.toFixed(2)),
      total_amount: Number(total.toFixed(2)),
      issues,
    };
  });

  if (pClass && pClass !== 'ALL') {
    rows = rows.filter((x) => x.purchase_class === pClass.toUpperCase());
  }
  if (search?.trim()) {
    const q = search.trim().toLowerCase();
    rows = rows.filter(
      (x) =>
        (x.document_number || '').toLowerCase().includes(q) ||
        (x.bill_number || '').toLowerCase().includes(q) ||
        (x.vendor_name || '').toLowerCase().includes(q) ||
        (x.vendor_gstin || '').toLowerCase().includes(q)
    );
  }

  const eligible = rows.filter((x) => x.itc_eligible);
  const summary = {
    period,
    billCount: rows.length,
    classACount: eligible.length,
    classBCount: rows.length - eligible.length,
    eligibleTaxableValue: Number(eligible.reduce((s, x) => s + x.taxable_value, 0).toFixed(2)),
    cgstItc: Number(eligible.reduce((s, x) => s + x.cgst, 0).toFixed(2)),
    sgstItc: Number(eligible.reduce((s, x) => s + x.sgst, 0).toFixed(2)),
    igstItc: Number(eligible.reduce((s, x) => s + x.igst, 0).toFixed(2)),
    totalItc: Number(eligible.reduce((s, x) => s + x.cgst + x.sgst + x.igst, 0).toFixed(2)),
    issueCount: rows.filter((x) => x.issues.length > 0).length,
  };

  const prepRes = await pglite.query(
    `SELECT * FROM "gst_return_preparations" WHERE return_type = 'GSTR2' AND period = $1 ORDER BY updated_at DESC LIMIT 1`,
    [period]
  );
  return { period, rows, summary, preparation: prepRes.rows[0] || { status: 'DRAFT', period } };
}

bankRoutes.get('/gstr2', requirePermission('bank_gst.view'), async (req, res, next) => {
  try {
    const { period, purchaseClass, search } = req.query as Record<string, string>;
    const data = await computeGstr2Data(period, purchaseClass, search);
    res.json({ data });
  } catch (err) { next(err); }
});

bankRoutes.post('/gstr2/prepare', requirePermission('bank_gst.create'), async (req, res, next) => {
  try {
    const { period, status, notes } = req.body as { period?: string; status?: string; notes?: string };
    const nextStatus = String(status || 'VALIDATED').toUpperCase();
    if (!['DRAFT', 'VALIDATED', 'READY', 'FILED_LOCAL'].includes(nextStatus)) {
      throw new AppError('Invalid preparation status', 400, 'VALIDATION_ERROR');
    }
    const calc = await computeGstr2Data(period);
    const pglite = getPGlite();
    const storeId = req.user!.storeId || 'default';
    await pglite.query(`DELETE FROM "gst_return_preparations" WHERE store_id = $1 AND return_type = 'GSTR2' AND period = $2`, [storeId, calc.period]);
    const id = randomUUID();
    const ins = await pglite.query(
      `INSERT INTO "gst_return_preparations" ("id","store_id","return_type","period","status","summary_json","notes","updated_by")
       VALUES ($1,$2,'GSTR2',$3,$4,$5::jsonb,$6,$7) RETURNING *`,
      [id, storeId, calc.period, nextStatus, JSON.stringify(calc.summary), notes?.trim() || null, req.user!.id]
    );
    res.json({ data: ins.rows[0] });
  } catch (err) { next(err); }
});

bankRoutes.get('/gstr2/export', requirePermission('bank_gst.view'), async (req, res, next) => {
  try {
    const { period, purchaseClass, search } = req.query as Record<string, string>;
    const calc = await computeGstr2Data(period, purchaseClass, search);
    const csv = toCsv(
      ['Doc No', 'Bill No', 'Date', 'Class', 'ITC Eligible', 'Vendor', 'Vendor GSTIN', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Bill Total', 'Issues'],
      calc.rows.map((r) => [
        r.document_number,
        r.bill_number || '',
        String(r.bill_date).slice(0, 10),
        r.purchase_class,
        r.itc_eligible ? 'YES' : 'NO',
        r.vendor_name,
        r.vendor_gstin || '',
        r.taxable_value,
        r.cgst,
        r.sgst,
        r.igst,
        r.total_amount,
        r.issues.join('; '),
      ])
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gstr2-${calc.period}.csv"`);
    res.send(csv);
  } catch (err) { next(err); }
});

async function computeGstr3bData(periodInput?: string) {
  const g1 = await computeGstr1Data(periodInput);
  const g2 = await computeGstr2Data(g1.period, 'ALL');
  const pglite = getPGlite();

  const cgstPayable = Number(Math.max(0, g1.summary.cgst - g2.summary.cgstItc).toFixed(2));
  const sgstPayable = Number(Math.max(0, g1.summary.sgst - g2.summary.sgstItc).toFixed(2));
  const igstPayable = Number(Math.max(0, g1.summary.igst - g2.summary.igstItc).toFixed(2));
  const netPayable = Number((cgstPayable + sgstPayable + igstPayable).toFixed(2));
  const itcCarryForward = Number(
    Math.max(0, g2.summary.totalItc - g1.summary.totalTax).toFixed(2)
  );

  const warnings: string[] = [];
  if (g1.summary.issueCount > 0) warnings.push(`${g1.summary.issueCount} outward invoice(s) have GST validation warnings.`);
  if (g2.summary.issueCount > 0) warnings.push(`${g2.summary.issueCount} purchase bill(s) have missing/invalid vendor GSTIN or ITC entries.`);

  const prepRes = await pglite.query(
    `SELECT * FROM "gst_return_preparations" WHERE return_type = 'GSTR3B' AND period = $1 ORDER BY updated_at DESC LIMIT 1`,
    [g1.period]
  );

  return {
    period: g1.period,
    outwardSupplies: g1.summary,
    eligibleItc: g2.summary,
    taxLiability: {
      cgstOutput: g1.summary.cgst,
      sgstOutput: g1.summary.sgst,
      igstOutput: g1.summary.igst,
      cgstItc: g2.summary.cgstItc,
      sgstItc: g2.summary.sgstItc,
      igstItc: g2.summary.igstItc,
      cgstPayable,
      sgstPayable,
      igstPayable,
      netPayable,
      itcCarryForward,
    },
    warnings,
    preparation: prepRes.rows[0] || { status: 'DRAFT', period: g1.period },
  };
}

bankRoutes.get('/gstr3b', requirePermission('bank_gst.view'), async (req, res, next) => {
  try {
    const { period } = req.query as Record<string, string>;
    const data = await computeGstr3bData(period);
    res.json({ data });
  } catch (err) { next(err); }
});

bankRoutes.post('/gstr3b/prepare', requirePermission('bank_gst.create'), async (req, res, next) => {
  try {
    const { period, status, notes } = req.body as { period?: string; status?: string; notes?: string };
    const nextStatus = String(status || 'VALIDATED').toUpperCase();
    if (!['DRAFT', 'VALIDATED', 'READY', 'FILED_LOCAL'].includes(nextStatus)) {
      throw new AppError('Invalid preparation status', 400, 'VALIDATION_ERROR');
    }
    const calc = await computeGstr3bData(period);
    const pglite = getPGlite();
    const storeId = req.user!.storeId || 'default';
    await pglite.query(`DELETE FROM "gst_return_preparations" WHERE store_id = $1 AND return_type = 'GSTR3B' AND period = $2`, [storeId, calc.period]);
    const id = randomUUID();
    const ins = await pglite.query(
      `INSERT INTO "gst_return_preparations" ("id","store_id","return_type","period","status","summary_json","notes","updated_by")
       VALUES ($1,$2,'GSTR3B',$3,$4,$5::jsonb,$6,$7) RETURNING *`,
      [id, storeId, calc.period, nextStatus, JSON.stringify(calc.taxLiability), notes?.trim() || null, req.user!.id]
    );
    res.json({ data: ins.rows[0] });
  } catch (err) { next(err); }
});

bankRoutes.get('/gstr3b/export', requirePermission('bank_gst.view'), async (req, res, next) => {
  try {
    const { period } = req.query as Record<string, string>;
    const calc = await computeGstr3bData(period);
    const t = calc.taxLiability;
    const csv = toCsv(
      ['Section', 'Tax Head', 'Output Tax', 'Eligible ITC', 'Net Cash Payable'],
      [
        ['3.1 / 4 / 6.1', 'CGST', t.cgstOutput, t.cgstItc, t.cgstPayable],
        ['3.1 / 4 / 6.1', 'SGST', t.sgstOutput, t.sgstItc, t.sgstPayable],
        ['3.1 / 4 / 6.1', 'IGST', t.igstOutput, t.igstItc, t.igstPayable],
        ['Total', 'ALL', calc.outwardSupplies.totalTax, calc.eligibleItc.totalItc, t.netPayable],
      ]
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gstr3b-${calc.period}.csv"`);
    res.send(csv);
  } catch (err) { next(err); }
});

bankRoutes.get('/e-invoices', requirePermission('bank_gst.view'), async (req, res, next) => {
  try {
    await ensureGstPrepTables();
    const { status, search } = req.query as Record<string, string>;
    const pglite = getPGlite();
    const storeRes = await pglite.query(`SELECT gstin FROM "stores" LIMIT 1`);
    const storeGstin = String((storeRes.rows[0] as any)?.gstin || '').trim().toUpperCase();

    const salesRes = await pglite.query(
      `SELECT s.id, s.document_number, s.created_at, s.tax_amount, s.total_amount, s.status as sale_status,
              c.name as customer_name, c.gstin as customer_gstin,
              ei.irn_status, ei.notes as prep_notes, ei.updated_at as prep_updated_at
       FROM "sales" s
       LEFT JOIN "customers" c ON c.id = s.customer_id
       LEFT JOIN "e_invoices" ei ON ei.sale_id = s.id
       WHERE UPPER(COALESCE(s.status, 'COMPLETED')) NOT IN ('VOID', 'VOIDED', 'CANCELLED')
       ORDER BY s.created_at DESC LIMIT 300`
    );

    let rows = (salesRes.rows as any[]).map((r) => {
      const custGstin = (r.customer_gstin || '').trim().toUpperCase();
      const validationErrors: string[] = [];
      if (!GSTIN_REGEX.test(storeGstin)) validationErrors.push('Seller store GSTIN is missing or invalid');
      if (!custGstin) validationErrors.push('B2C invoice (no customer GSTIN) — e-Invoice not applicable');
      else if (!GSTIN_REGEX.test(custGstin)) validationErrors.push('Customer GSTIN is not a valid 15-char GSTIN');
      if (Number(r.total_amount || 0) <= 0) validationErrors.push('Invoice total must be greater than zero');

      const eligible = validationErrors.length === 0;
      const irnStatus = r.irn_status || (eligible ? 'PENDING' : 'INELIGIBLE');
      return {
        sale_id: r.id,
        document_number: r.document_number,
        invoice_date: r.created_at,
        customer_name: r.customer_name || 'Walk-in Customer',
        customer_gstin: custGstin || null,
        taxable_value: Number(Math.max(0, Number(r.total_amount || 0) - Number(r.tax_amount || 0)).toFixed(2)),
        tax_amount: Number(Number(r.tax_amount || 0).toFixed(2)),
        total_amount: Number(Number(r.total_amount || 0).toFixed(2)),
        eligible,
        irn_status: irnStatus,
        validation_errors: validationErrors,
        notes: r.prep_notes || null,
        updated_at: r.prep_updated_at || null,
      };
    });

    if (status && status !== 'ALL') {
      rows = rows.filter((x) => x.irn_status === status.toUpperCase());
    }
    if (search?.trim()) {
      const q = search.trim().toLowerCase();
      rows = rows.filter(
        (x) =>
          (x.document_number || '').toLowerCase().includes(q) ||
          (x.customer_name || '').toLowerCase().includes(q) ||
          (x.customer_gstin || '').toLowerCase().includes(q)
      );
    }

    res.json({
      data: rows,
      meta: {
        irpConnected: false,
        sellerGstin: storeGstin || null,
        eligibleCount: rows.filter((x) => x.eligible).length,
        readyCount: rows.filter((x) => x.irn_status === 'PAYLOAD_READY').length,
      },
    });
  } catch (err) { next(err); }
});

bankRoutes.post('/e-invoices/:saleId/prepare', requirePermission('bank_gst.create'), async (req, res, next) => {
  try {
    await ensureGstPrepTables();
    const { notes } = req.body as { notes?: string };
    const pglite = getPGlite();
    const storeRes = await pglite.query(`SELECT id, gstin FROM "stores" LIMIT 1`);
    const storeId = req.user!.storeId || (storeRes.rows[0] as any)?.id || 'default';
    const storeGstin = String((storeRes.rows[0] as any)?.gstin || '').trim().toUpperCase();

    const saleRes = await pglite.query(
      `SELECT s.id, s.document_number, s.created_at, s.tax_amount, s.total_amount, c.name as customer_name, c.gstin as customer_gstin
       FROM "sales" s LEFT JOIN "customers" c ON c.id = s.customer_id
       WHERE s.id = $1`,
      [req.params.saleId]
    );
    if (!saleRes.rows.length) throw new AppError('Invoice not found', 404, 'NOT_FOUND');
    const sale = saleRes.rows[0] as any;
    const custGstin = String(sale.customer_gstin || '').trim().toUpperCase();
    const errs: string[] = [];
    if (!GSTIN_REGEX.test(storeGstin)) errs.push('Seller store GSTIN is invalid');
    if (!GSTIN_REGEX.test(custGstin)) errs.push('Valid 15-char buyer GSTIN is required for e-Invoice');
    if (errs.length) throw new AppError(errs.join('; '), 400, 'VALIDATION_ERROR');

    const taxable = Number(Math.max(0, Number(sale.total_amount || 0) - Number(sale.tax_amount || 0)).toFixed(2));
    const taxAmt = Number(Number(sale.tax_amount || 0).toFixed(2));
    const totAmt = Number(Number(sale.total_amount || 0).toFixed(2));

    await pglite.query(`DELETE FROM "e_invoices" WHERE sale_id = $1`, [sale.id]);
    const ins = await pglite.query(
      `INSERT INTO "e_invoices" ("id","store_id","sale_id","invoice_number","invoice_date","customer_name","customer_gstin","taxable_value","tax_amount","total_amount","irn_status","validation_errors","notes","updated_by")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'PAYLOAD_READY','[]'::jsonb,$11,$12) RETURNING *`,
      [
        randomUUID(),
        storeId,
        sale.id,
        sale.document_number,
        sale.created_at,
        sale.customer_name || 'Customer',
        custGstin,
        taxable,
        taxAmt,
        totAmt,
        notes?.trim() || 'Local NIC e-Invoice payload prepared (live IRP portal submission not connected)',
        req.user!.id,
      ]
    );
    res.json({ data: ins.rows[0] });
  } catch (err) { next(err); }
});

bankRoutes.get('/e-invoices/:saleId/payload', requirePermission('bank_gst.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const storeRes = await pglite.query(`SELECT name, gstin, address FROM "stores" LIMIT 1`);
    const store = (storeRes.rows[0] as any) || {};
    const saleRes = await pglite.query(
      `SELECT s.id, s.document_number, s.created_at, s.tax_amount, s.total_amount, c.name as customer_name, c.gstin as customer_gstin, c.address as customer_address
       FROM "sales" s LEFT JOIN "customers" c ON c.id = s.customer_id
       WHERE s.id = $1`,
      [req.params.saleId]
    );
    if (!saleRes.rows.length) throw new AppError('Invoice not found', 404, 'NOT_FOUND');
    const sale = saleRes.rows[0] as any;
    const tax = Number(sale.tax_amount || 0);
    const total = Number(sale.total_amount || 0);
    const taxable = Number(Math.max(0, total - tax).toFixed(2));
    res.json({
      data: {
        Version: '1.1',
        TranDtls: { TaxSch: 'GST', SupTyp: 'B2B' },
        DocDtls: { Typ: 'INV', No: sale.document_number, Dt: String(sale.created_at).slice(0, 10) },
        SellerDtls: { Gstin: store.gstin || '', LglNm: store.name || 'SoleControl Store', Addr1: store.address || '' },
        BuyerDtls: { Gstin: sale.customer_gstin || '', LglNm: sale.customer_name || '', Addr1: sale.customer_address || '' },
        ValDtls: {
          AssVal: taxable,
          CgstVal: Number((tax / 2).toFixed(2)),
          SgstVal: Number((tax - Number((tax / 2).toFixed(2))).toFixed(2)),
          IgstVal: 0,
          TotInvVal: total,
        },
        irpStatus: 'LOCAL_PAYLOAD_ONLY_IRP_NOT_CONNECTED',
      },
    });
  } catch (err) { next(err); }
});

