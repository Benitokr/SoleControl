import { Router } from 'express';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { getPGlite } from '../../lib/db.js';
import { AppError } from '../../middleware/errorHandler.js';

export const reportsRoutes = Router();
reportsRoutes.use(requireAuth);

reportsRoutes.get('/sales', requirePermission('reports.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const { startDate, endDate, status } = req.query as Record<string, string>;
    let where = "WHERE s.status NOT IN ('VOID', 'VOIDED', 'CANCELLED')";
    const params: unknown[] = [];
    let idx = 1;
    if (startDate) { where += ` AND DATE(s.created_at) >= $${idx++}::date`; params.push(startDate); }
    if (endDate) { where += ` AND DATE(s.created_at) <= $${idx++}::date`; params.push(endDate); }
    if (status) { where += ` AND s.status = $${idx++}`; params.push(status); }
    const r = await pglite.query(
      `SELECT s.document_number as doc_number,
              COALESCE(c.name, 'Walk-in Customer') as customer,
              s.created_at as sale_date,
              COALESCE(s.subtotal, 0)::numeric(14,2) as subtotal_amount,
              COALESCE(s.discount_amount, 0)::numeric(14,2) as discount_amount,
              COALESCE(s.tax_amount, 0)::numeric(14,2) as tax_amount,
              COALESCE(s.total_amount, 0)::numeric(14,2) as total_amount,
              LEAST(COALESCE(sp_agg.paid_sum, s.paid_amount, 0), COALESCE(s.total_amount, 0))::numeric(14,2) as paid_amount,
              GREATEST(0, COALESCE(s.total_amount, 0) - LEAST(COALESCE(sp_agg.paid_sum, s.paid_amount, 0), COALESCE(s.total_amount, 0)))::numeric(14,2) as balance_due,
              s.status,
              COALESCE(sp_agg.payment_mode, CASE WHEN s.credit_amount > 0 THEN 'CREDIT' ELSE 'CASH' END) as payment_mode
         FROM sales s
         LEFT JOIN customers c ON s.customer_id = c.id
         LEFT JOIN (
           SELECT sale_id,
                  STRING_AGG(DISTINCT payment_mode, ' + ') as payment_mode,
                  SUM(amount) as paid_sum
             FROM sale_payments
            GROUP BY sale_id
         ) sp_agg ON sp_agg.sale_id = s.id
         ${where}
         ORDER BY s.created_at DESC LIMIT 500`,
      params
    );
    const rows = (r.rows as any[]).map((row) => ({
      ...row,
      subtotal_amount: Number(row.subtotal_amount || 0),
      discount_amount: Number(row.discount_amount || 0),
      tax_amount: Number(row.tax_amount || 0),
      total_amount: Number(row.total_amount || 0),
      paid_amount: Number(row.paid_amount || 0),
      balance_due: Number(row.balance_due || 0),
    }));
    res.json({ data: rows });
  } catch (err) { next(err); }
});

reportsRoutes.get('/purchases', requirePermission('reports.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const { startDate, endDate, purchaseClass } = req.query as Record<string, string>;
    let where = 'WHERE 1=1';
    const params: unknown[] = [];
    let idx = 1;
    if (startDate) { where += ` AND p.bill_date >= $${idx++}`; params.push(startDate); }
    if (endDate) { where += ` AND p.bill_date <= $${idx++}`; params.push(endDate); }
    if (purchaseClass) { where += ` AND p.class = $${idx++}`; params.push(purchaseClass); }
    const r = await pglite.query(
      `SELECT p.document_number as doc_number, p.bill_number, v.name as vendor, p.bill_date, p.total_amount, p.class as purchase_class, p.status FROM purchases p LEFT JOIN vendors v ON p.vendor_id=v.id ${where} ORDER BY p.bill_date DESC LIMIT 500`,
      params
    );
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

reportsRoutes.get('/inventory', requirePermission('reports.view'), async (_req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT pv.sku,
              pv.barcode,
              a.name as article,
              sz.name as size,
              cl.name as colour,
              COALESCE(SUM(sb.quantity), 0)::int as qty,
              COALESCE(pv.cost_price, 0)::numeric(14,2) as cost_price,
              (COALESCE(SUM(sb.quantity), 0) * COALESCE(pv.cost_price, 0))::numeric(14,2) as cost_value,
              COALESCE(pv.mrp, 0)::numeric(14,2) as mrp,
              (COALESCE(SUM(sb.quantity), 0) * COALESCE(pv.mrp, 0))::numeric(14,2) as retail_value
         FROM product_variants pv
         JOIN articles a ON pv.article_id = a.id
         JOIN sizes sz ON pv.size_id = sz.id
         JOIN colours cl ON pv.colour_id = cl.id
         LEFT JOIN stock_balances sb ON sb.variant_id = pv.id
         GROUP BY pv.id, pv.sku, pv.barcode, a.name, sz.name, cl.name, pv.mrp, pv.cost_price
         ORDER BY a.name, sz.name LIMIT 500`
    );
    const rows = (r.rows as any[]).map((row) => ({
      ...row,
      qty: Number(row.qty || 0),
      cost_price: Number(row.cost_price || 0),
      cost_value: Number(row.cost_value || 0),
      mrp: Number(row.mrp || 0),
      retail_value: Number(row.retail_value || 0),
    }));
    res.json({ data: rows });
  } catch (err) { next(err); }
});

reportsRoutes.get('/ageing', requirePermission('reports.view'), async (_req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT pv.sku, a.name as article, cat.name as category, COALESCE(SUM(sb.quantity),0) as qty, MIN(sm.created_at) as first_movement FROM product_variants pv JOIN articles a ON pv.article_id=a.id JOIN categories cat ON a.category_id=cat.id LEFT JOIN stock_balances sb ON sb.variant_id=pv.id LEFT JOIN stock_movements sm ON sm.variant_id=pv.id AND sm.type='PURCHASE_IN' GROUP BY pv.id, pv.sku, a.name, cat.name HAVING COALESCE(SUM(sb.quantity),0) > 0 ORDER BY first_movement ASC NULLS LAST LIMIT 500`
    );
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

reportsRoutes.get('/gst', requirePermission('reports.view'), async (_req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT gt.*, p.document_number as purchase_doc, s.document_number as sale_doc FROM gst_transactions gt LEFT JOIN purchases p ON gt.reference_id=p.id AND gt.reference_type='PURCHASE' LEFT JOIN sales s ON gt.reference_id=s.id AND gt.reference_type='SALE' WHERE gt.purchase_class != 'B' OR gt.purchase_class IS NULL ORDER BY gt.transaction_date DESC LIMIT 500`
    );
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

reportsRoutes.get('/trial-balance', requirePermission('reports.view'), async (_req, res, next) => {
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

reportsRoutes.get('/expenses', requirePermission('reports.view'), async (req, res, next) => {
  try {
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
    const { startDate, endDate } = req.query as Record<string, string>;
    let where = 'WHERE 1=1';
    const params: unknown[] = [];
    let idx = 1;
    if (startDate) { where += ` AND expense_date >= $${idx++}::date`; params.push(startDate); }
    if (endDate) { where += ` AND expense_date <= $${idx++}::date`; params.push(endDate); }
    const r = await pglite.query(
      `SELECT expense_date, category, description, payment_mode, amount, reference FROM "expenses" ${where} ORDER BY expense_date DESC LIMIT 500`,
      params
    );
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

reportsRoutes.get('/customer-dues', requirePermission('reports.view'), async (_req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT name, phone, email, lifetime_value, credit_limit, credit_outstanding, is_active FROM "customers" ORDER BY credit_outstanding DESC, lifetime_value DESC LIMIT 500`
    );
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

async function getExportRows(reportId: string, startDate?: string, endDate?: string): Promise<{ title: string; rows: Record<string, any>[] }> {
  const pglite = getPGlite();
  switch (reportId) {
    case 'sales-summary':
    case 'sales': {
      let where = "WHERE s.status != 'VOID'";
      const params: unknown[] = [];
      let idx = 1;
      if (startDate) { where += ` AND s.created_at >= $${idx++}`; params.push(startDate); }
      if (endDate) { where += ` AND s.created_at <= $${idx++}`; params.push(endDate); }
      const r = await pglite.query(
        `SELECT s.document_number as doc_number, COALESCE(c.name, 'Walk-in') as customer, s.created_at as sale_date, s.total_amount, s.paid_amount, s.status FROM sales s LEFT JOIN customers c ON s.customer_id=c.id ${where} ORDER BY s.created_at DESC LIMIT 500`,
        params
      );
      return { title: 'Daily Sales & Margin Report', rows: r.rows };
    }
    case 'stock-valuation':
    case 'inventory': {
      const r = await pglite.query(
        `SELECT pv.sku, pv.barcode, a.name as article, sz.name as size, cl.name as colour, pv.mrp, pv.cost_price as cost, COALESCE(SUM(sb.quantity),0) as qty FROM product_variants pv JOIN articles a ON pv.article_id=a.id JOIN sizes sz ON pv.size_id=sz.id JOIN colours cl ON pv.colour_id=cl.id LEFT JOIN stock_balances sb ON sb.variant_id=pv.id GROUP BY pv.id, pv.sku, pv.barcode, a.name, sz.name, cl.name, pv.mrp, pv.cost_price ORDER BY a.name, sz.name LIMIT 500`
      );
      return { title: 'Stock Valuation Report', rows: r.rows };
    }
    case 'ageing-report':
    case 'ageing': {
      const r = await pglite.query(
        `SELECT pv.sku, a.name as article, cat.name as category, COALESCE(SUM(sb.quantity),0) as qty, MIN(sm.created_at) as first_movement FROM product_variants pv JOIN articles a ON pv.article_id=a.id JOIN categories cat ON a.category_id=cat.id LEFT JOIN stock_balances sb ON sb.variant_id=pv.id LEFT JOIN stock_movements sm ON sm.variant_id=pv.id AND sm.type='PURCHASE_IN' GROUP BY pv.id, pv.sku, a.name, cat.name HAVING COALESCE(SUM(sb.quantity),0) > 0 ORDER BY first_movement ASC NULLS LAST LIMIT 500`
      );
      return { title: 'Stock Ageing Report', rows: r.rows };
    }
    case 'purchase-register':
    case 'purchases': {
      let where = 'WHERE 1=1';
      const params: unknown[] = [];
      let idx = 1;
      if (startDate) { where += ` AND p.bill_date >= $${idx++}`; params.push(startDate); }
      if (endDate) { where += ` AND p.bill_date <= $${idx++}`; params.push(endDate); }
      const r = await pglite.query(
        `SELECT p.document_number as doc_number, p.bill_number, v.name as vendor, p.bill_date, p.total_amount, p.class as purchase_class, p.status FROM purchases p LEFT JOIN vendors v ON p.vendor_id=v.id ${where} ORDER BY p.bill_date DESC LIMIT 500`,
        params
      );
      return { title: 'Purchase Bill Register', rows: r.rows };
    }
    case 'expenses-report':
    case 'expenses': {
      let where = 'WHERE 1=1';
      const params: unknown[] = [];
      let idx = 1;
      if (startDate) { where += ` AND expense_date >= $${idx++}::date`; params.push(startDate); }
      if (endDate) { where += ` AND expense_date <= $${idx++}::date`; params.push(endDate); }
      const r = await pglite.query(
        `SELECT expense_date, category, description, payment_mode, amount, reference FROM "expenses" ${where} ORDER BY expense_date DESC LIMIT 500`,
        params
      );
      return { title: 'Operating Expenses Report', rows: r.rows };
    }
    case 'trial-balance': {
      const r = await pglite.query(
        `SELECT a.code, a.name, a.type, COALESCE(SUM(CASE WHEN jl.type='DEBIT' THEN jl.amount ELSE 0 END),0) as debit, COALESCE(SUM(CASE WHEN jl.type='CREDIT' THEN jl.amount ELSE 0 END),0) as credit FROM accounts a LEFT JOIN journal_lines jl ON jl.account_id=a.id LEFT JOIN journal_entries je ON jl.entry_id=je.id AND je.status='POSTED' GROUP BY a.id,a.code,a.name,a.type ORDER BY a.code`
      );
      return { title: 'Trial Balance', rows: r.rows };
    }
    case 'gst-summary':
    case 'gst': {
      const r = await pglite.query(
        `SELECT gt.transaction_date, gt.type, gt.taxable_value, gt.cgst, gt.sgst, gt.igst, p.document_number as purchase_doc, s.document_number as sale_doc FROM gst_transactions gt LEFT JOIN purchases p ON gt.reference_id=p.id AND gt.reference_type='PURCHASE' LEFT JOIN sales s ON gt.reference_id=s.id AND gt.reference_type='SALE' WHERE gt.purchase_class != 'B' OR gt.purchase_class IS NULL ORDER BY gt.transaction_date DESC LIMIT 500`
      );
      return { title: 'HSN & GST Summary', rows: r.rows };
    }
    case 'customer-spend':
    case 'customer-dues': {
      const r = await pglite.query(
        `SELECT name, phone, email, lifetime_value, credit_limit, credit_outstanding, is_active FROM "customers" ORDER BY credit_outstanding DESC, lifetime_value DESC LIMIT 500`
      );
      return { title: 'Customer Spend & Credit', rows: r.rows };
    }
    default:
      throw new AppError(`Unknown report '${reportId}'`, 404, 'NOT_FOUND');
  }
}

reportsRoutes.get('/:reportId/export', requirePermission('reports.view'), async (req, res, next) => {
  try {
    const { reportId } = req.params;
    const { format = 'xlsx', startDate, endDate } = req.query as Record<string, string>;
    const { title, rows } = await getExportRows(reportId, startDate, endDate);
    const cols = rows.length > 0 ? Object.keys(rows[0]) : ['notice'];
    const exportRows = rows.length > 0 ? rows : [{ notice: 'No records matched the selected filters.' }];

    if (format === 'xlsx') {
      const wb = new ExcelJS.Workbook();
      wb.creator = 'SoleControl';
      const ws = wb.addWorksheet(title.slice(0, 31));
      ws.columns = cols.map((c) => ({
        header: c.replace(/_/g, ' ').toUpperCase(),
        key: c,
        width: Math.max(14, c.length + 4),
      }));
      ws.getRow(1).font = { bold: true };
      for (const row of exportRows) {
        const clean: Record<string, any> = {};
        for (const c of cols) {
          const val = row[c];
          clean[c] = val instanceof Date ? val.toISOString().slice(0, 10) : val ?? '';
        }
        ws.addRow(clean);
      }
      const buffer = await wb.xlsx.writeBuffer();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="solecontrol-${reportId}.xlsx"`);
      return res.send(Buffer.from(buffer));
    }

    if (format === 'pdf') {
      const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => {
        const pdfBuf = Buffer.concat(chunks);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="solecontrol-${reportId}.pdf"`);
        res.send(pdfBuf);
      });

      doc.fontSize(16).text(`SoleControl — ${title}`, { align: 'left' });
      doc.fontSize(9).fillColor('#64748B').text(
        `Generated: ${new Date().toISOString().slice(0, 10)}${startDate || endDate ? `  |  Range: ${startDate || 'Start'} to ${endDate || 'Today'}` : ''}  |  Rows: ${rows.length}`
      );
      doc.moveDown(0.8);

      const displayCols = cols.slice(0, 7);
      const colWidth = Math.floor((doc.page.width - 72) / displayCols.length);
      let y = doc.y;
      doc.fontSize(8).fillColor('#0F172A');
      displayCols.forEach((c, i) => {
        doc.text(c.replace(/_/g, ' ').toUpperCase(), 36 + i * colWidth, y, { width: colWidth - 4, ellipsis: true });
      });
      y += 16;
      doc.moveTo(36, y - 3).lineTo(doc.page.width - 36, y - 3).stroke('#CBD5E1');

      for (const row of exportRows.slice(0, 200)) {
        if (y > doc.page.height - 54) {
          doc.addPage({ margin: 36, size: 'A4', layout: 'landscape' });
          y = 36;
        }
        displayCols.forEach((c, i) => {
          const val = row[c];
          const text = val instanceof Date ? val.toISOString().slice(0, 10) : String(val ?? '—');
          doc.text(text, 36 + i * colWidth, y, { width: colWidth - 4, ellipsis: true });
        });
        y += 14;
      }

      doc.fontSize(8).fillColor('#64748B').text('Powered by SoleControl', 36, doc.page.height - 30);
      doc.end();
      return;
    }

    throw new AppError("Unsupported export format. Use 'xlsx' or 'pdf'.", 400, 'VALIDATION_ERROR');
  } catch (err) { next(err); }
});
