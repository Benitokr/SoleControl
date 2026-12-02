import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { randomUUID } from 'crypto';
import { getPGlite, withTransaction } from '../../lib/db.js';

export const saleRoutes = Router();
saleRoutes.use(requireAuth);

/** Check sales.admin_entry_enabled setting — throws 403 if disabled */
async function checkSalesEnabled(): Promise<void> {
  const setting = await prisma.setting.findUnique({ where: { key: 'sales.admin_entry_enabled' } });
  const raw = (setting as any)?.value;
  const enabled = raw === undefined || raw === null || raw === true || raw === 'true' || raw === 1;
  if (!enabled) throw new AppError('Sales entry is disabled for Super Admin.', 403, 'ADMIN_SALE_DISABLED');
}

/** Apply active offers to items, return total discount and list of redemptions */
async function applyOffers(subtotal: number): Promise<{ totalDiscount: number; appliedOffers: { offer: any; discount: number }[] }> {
  const now = new Date();
  const allOffers = await prisma.offer.findMany({ where: { isActive: true } });
  const active = (allOffers as any[])
    .filter(o => {
      const from = new Date(o.validFrom);
      const until = o.validUntil ? new Date(o.validUntil) : null;
      return from <= now && (!until || until >= now) && subtotal >= Number(o.minAmount || 0);
    })
    .sort((a, b) => b.priority - a.priority);

  let totalDiscount = 0;
  const appliedOffers: { offer: any; discount: number }[] = [];

  for (const offer of active) {
    if (offer.discountType === 'PERCENTAGE') {
      const discount = subtotal * (Number(offer.discountValue) / 100);
      totalDiscount += discount;
      appliedOffers.push({ offer, discount });
    } else if (offer.discountType === 'FLAT') {
      const discount = Math.min(Number(offer.discountValue), subtotal - totalDiscount);
      if (discount > 0) { totalDiscount += discount; appliedOffers.push({ offer, discount }); }
    }
  }

  return { totalDiscount, appliedOffers };
}

saleRoutes.get('/', requirePermission('sales.view'), async (req, res, next) => {
  try {
    const { page = '1', pageSize = '50', status, customerId } = req.query as Record<string, string>;
    const pg = Math.max(1, Number(page) || 1);
    const ps = Math.min(200, Math.max(1, Number(pageSize) || 50));
    const pglite = getPGlite();
    const conds: string[] = [];
    const params: unknown[] = [];
    let idx = 1;
    if (status) { conds.push(`s.status = $${idx++}`); params.push(status); }
    if (customerId) { conds.push(`s.customer_id = $${idx++}`); params.push(customerId); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const [countRes, rowsRes] = await Promise.all([
      pglite.query(`SELECT COUNT(*) as cnt FROM "sales" s ${where}`, params),
      pglite.query(
        `SELECT s.*,
                c.name as customer_name,
                c.phone as customer_phone,
                COALESCE(sp_agg.payment_mode, CASE WHEN s.credit_amount > 0 THEN 'CREDIT' ELSE NULL END) as payment_mode,
                COALESCE(sp_agg.paid_sum, s.paid_amount, 0) as reconciled_paid_amount
           FROM "sales" s
           LEFT JOIN "customers" c ON c.id = s.customer_id
           LEFT JOIN (
             SELECT sale_id,
                    STRING_AGG(DISTINCT payment_mode, ' + ') as payment_mode,
                    SUM(amount) as paid_sum
               FROM "sale_payments"
              GROUP BY sale_id
           ) sp_agg ON sp_agg.sale_id = s.id
           ${where}
           ORDER BY s.created_at DESC
           LIMIT $${idx++} OFFSET $${idx}`,
        [...params, ps, (pg - 1) * ps]
      ),
    ]);
    const sales = (rowsRes.rows as any[]).map((r) => ({
      ...r,
      customer: r.customer_id ? { id: r.customer_id, name: r.customer_name, phone: r.customer_phone } : null,
      subtotal: Number.isFinite(Number(r.subtotal)) ? Number(r.subtotal) : 0,
      discount_amount: Number.isFinite(Number(r.discount_amount)) ? Number(r.discount_amount) : 0,
      tax_amount: Number.isFinite(Number(r.tax_amount)) ? Number(r.tax_amount) : 0,
      total_amount: Number.isFinite(Number(r.total_amount)) ? Number(r.total_amount) : 0,
      paid_amount: Number.isFinite(Number(r.reconciled_paid_amount ?? r.paid_amount)) ? Number(r.reconciled_paid_amount ?? r.paid_amount) : 0,
    }));
    const total = Number((countRes.rows[0] as any)?.cnt || 0);
    res.json({ data: sales, meta: { total, page: pg, pageSize: ps } });
  } catch (err) { next(err); }
});

async function ensurePosTables() {
  const pglite = getPGlite();
  await pglite.query(`
    CREATE TABLE IF NOT EXISTS "pos_hold_bills" (
      "id" TEXT PRIMARY KEY,
      "store_id" TEXT,
      "label" TEXT,
      "customer_id" TEXT,
      "items" JSONB NOT NULL,
      "actor_id" TEXT,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pglite.query(`
    CREATE TABLE IF NOT EXISTS "eod_cash_closes" (
      "id" TEXT PRIMARY KEY,
      "store_id" TEXT,
      "bills_count" INTEGER NOT NULL DEFAULT 0,
      "expected_cash" NUMERIC(14,2) NOT NULL DEFAULT 0,
      "actual_cash" NUMERIC(14,2) NOT NULL DEFAULT 0,
      "variance" NUMERIC(14,2) NOT NULL DEFAULT 0,
      "notes" TEXT,
      "actor_id" TEXT,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

saleRoutes.get('/holds', requirePermission('sales.view'), async (req, res, next) => {
  try {
    await ensurePosTables();
    const pglite = getPGlite();
    const r = await pglite.query(`SELECT * FROM "pos_hold_bills" ORDER BY created_at DESC LIMIT 25`);
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

saleRoutes.post('/holds', requirePermission('sales.create'), async (req, res, next) => {
  try {
    await ensurePosTables();
    const { label, customerId, items } = req.body as { label?: string; customerId?: string; items: any[] };
    if (!Array.isArray(items) || items.length === 0) throw new AppError('Hold bill items are required', 400, 'VALIDATION_ERROR');
    const pglite = getPGlite();
    const id = randomUUID();
    const r = await pglite.query(
      `INSERT INTO "pos_hold_bills" ("id","store_id","label","customer_id","items","actor_id") VALUES ($1,$2,$3,$4,$5::jsonb,$6) RETURNING *`,
      [id, req.user!.storeId || 'default', label || `Hold ${new Date().toLocaleTimeString('en-IN')}`, customerId || null, JSON.stringify(items), req.user!.id]
    );
    res.status(201).json({ data: r.rows[0] });
  } catch (err) { next(err); }
});

saleRoutes.delete('/holds/:id', requirePermission('sales.create'), async (req, res, next) => {
  try {
    await ensurePosTables();
    const pglite = getPGlite();
    await pglite.query(`DELETE FROM "pos_hold_bills" WHERE id = $1`, [req.params.id]);
    res.json({ data: { deleted: true } });
  } catch (err) { next(err); }
});

saleRoutes.post('/eod-close', requirePermission('sales.create'), async (req, res, next) => {
  try {
    await ensurePosTables();
    const { actualCash, notes } = req.body as { actualCash: number; notes?: string };
    const pglite = getPGlite();
    const statsRes = await pglite.query(
      `SELECT COUNT(*) as cnt, COALESCE(SUM(sp.amount),0) as expected_cash
       FROM "sales" s
       LEFT JOIN "sale_payments" sp ON sp.sale_id = s.id AND sp.payment_mode = 'CASH'
       WHERE DATE(s.created_at) = CURRENT_DATE AND s.status NOT IN ('VOID','VOIDED','CANCELLED')`
    );
    const billsCount = Number((statsRes.rows[0] as any)?.cnt || 0);
    const expectedCash = Number((statsRes.rows[0] as any)?.expected_cash || 0);
    const actual = Number(actualCash || 0);
    const variance = actual - expectedCash;
    const id = randomUUID();
    const r = await pglite.query(
      `INSERT INTO "eod_cash_closes" ("id","store_id","bills_count","expected_cash","actual_cash","variance","notes","actor_id")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [id, req.user!.storeId || 'default', billsCount, expectedCash, actual, variance, notes || null, req.user!.id]
    );
    res.status(201).json({ data: r.rows[0] });
  } catch (err) { next(err); }
});

saleRoutes.get('/:id', requirePermission('sales.view'), async (req, res, next) => {
  try {
    const sale = await prisma.sale.findUnique({ where: { id: req.params.id } });
    if (!sale) throw new AppError('Sale not found', 404, 'NOT_FOUND');
    const pglite = getPGlite();
    const [itemsRes, payments, returns, customer] = await Promise.all([
      pglite.query(
        `SELECT si.*, pv.sku, pv.barcode, a.name as article_name, s.name as size_label, c.name as colour_name
         FROM "sale_items" si
         LEFT JOIN "product_variants" pv ON pv.id = si.variant_id
         LEFT JOIN "articles" a ON a.id = pv.article_id
         LEFT JOIN "sizes" s ON s.id = pv.size_id
         LEFT JOIN "colours" c ON c.id = pv.colour_id
         WHERE si.sale_id = $1`,
        [req.params.id]
      ),
      prisma.salePayment.findMany({ where: { saleId: req.params.id } }),
      prisma.saleReturn.findMany({ where: { saleId: req.params.id }, orderBy: { createdAt: 'desc' } }),
      (sale as any).customerId ? prisma.customer.findUnique({ where: { id: (sale as any).customerId } }) : Promise.resolve(null),
    ]);
    const returnedByItemRes = await pglite.query(
      `SELECT sri.sale_item_id, COALESCE(SUM(sri.quantity), 0) as returned_qty
       FROM "sale_return_items" sri
       JOIN "sale_returns" sr ON sr.id = sri.return_id
       WHERE sr.sale_id = $1
       GROUP BY sri.sale_item_id`,
      [req.params.id]
    );
    const returnedMap = new Map<string, number>();
    for (const row of returnedByItemRes.rows as any[]) {
      returnedMap.set(String(row.sale_item_id), Number(row.returned_qty || 0));
    }
    const items = (itemsRes.rows as any[]).map((r) => ({
      ...r,
      returnedQty: returnedMap.get(String(r.id)) || 0,
    }));
    res.json({ data: { ...sale, customer, items, payments, returns } });
  } catch (err) { next(err); }
});

saleRoutes.post('/', requirePermission('sales.create'), async (req, res, next) => {
  try {
    await checkSalesEnabled();

    const { storeId, customerId, items, payments, notes, class: saleClass } = req.body as {
      storeId?: string;
      customerId?: string;
      items: { variantId: string; quantity: number; mrp: number; sellingPrice: number; discountAmount?: number; taxRate?: number; taxAmount?: number }[];
      payments: { paymentMode: string; amount: number; reference?: string }[];
      notes?: string;
      class?: string;
    };
    if (!items?.length || !payments?.length) {
      throw new AppError('items and payments are required', 400, 'VALIDATION_ERROR');
    }

    const resolvedStore = storeId || 'default';
    const pglite = getPGlite();
    const negSetting = await prisma.setting.findUnique({ where: { key: 'stock.allow_negative' } }).catch(() => null);
    const allowNegative = (negSetting as any)?.value === true || (negSetting as any)?.value === 'true';

    // Validate stock availability
    for (const item of items) {
      const balRes = await pglite.query(`SELECT COALESCE(SUM(quantity),0) as total FROM "stock_balances" WHERE variant_id = $1`, [item.variantId]);
      if (Number((balRes.rows[0] as any)?.total || 0) < item.quantity) {
        throw new AppError(`Insufficient stock for variant ${item.variantId}`, 400, 'INSUFFICIENT_STOCK');
      }
    }

    // Calculate totals safely (never allow NaN)
    const subtotal = items.reduce((s, i) => {
      const price = Number(i.sellingPrice ?? (i as any).unitPrice ?? i.mrp ?? 0);
      const qty = Number(i.quantity || 0);
      return s + (Number.isFinite(price) && Number.isFinite(qty) ? price * qty : 0);
    }, 0);
    const { totalDiscount, appliedOffers } = await applyOffers(subtotal);
    const taxAmount = items.reduce((s, i) => {
      const tax = Number(i.taxAmount || 0);
      return s + (Number.isFinite(tax) ? tax : 0);
    }, 0);
    const totalAmount = Math.max(0, Number((subtotal - totalDiscount + taxAmount).toFixed(2)));
    const paidAmount = payments.reduce((s, p) => {
      const amt = Number(p.amount || 0);
      return s + (Number.isFinite(amt) ? amt : 0);
    }, 0);
    const creditAmount = Math.max(0, Number((totalAmount - paidAmount).toFixed(2)));

    // Generate document number
    let docNumber: string | null = null;
    const dsRes = await pglite.query(`SELECT * FROM "document_series" WHERE type = 'SALE' AND store_id = $1 LIMIT 1`, [resolvedStore]);
    if ((dsRes.rows[0] as any)?.id) {
      const ds = dsRes.rows[0] as any;
      const yr = new Date().getFullYear().toString().slice(-2);
      const num = ds.current_number + 1;
      docNumber = `${ds.prefix}-${yr}-${num}`;
      await pglite.query(`UPDATE "document_series" SET current_number = $1 WHERE id = $2`, [num, ds.id]);
    }
    const saleResult = await withTransaction(async (tx) => {
      // Lock stock rows with FOR UPDATE so concurrent cashiers cannot oversell the last pair
      const lockedBalances: { item: any; bal: any }[] = [];
      for (const item of items) {
        if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
          throw new AppError('Sale quantity must be a positive whole number', 400, 'INVALID_QUANTITY');
        }
        const balRes = await tx.query(
          `SELECT * FROM "stock_balances" WHERE variant_id = $1 ORDER BY quantity DESC LIMIT 1 FOR UPDATE`,
          [item.variantId]
        );
        const bal = balRes.rows[0] as any;
        const available = Number(bal?.quantity || 0);
        if (!allowNegative && available < item.quantity) {
          throw new AppError(`Insufficient stock for variant ${item.variantId} (available: ${available})`, 400, 'INSUFFICIENT_STOCK');
        }
        lockedBalances.push({ item, bal });
      }

      // Generate invoice number
      let docNumber: string | null = null;
      const dsRes = await tx.query(`SELECT * FROM "document_series" WHERE type = 'SALE' AND store_id = $1 LIMIT 1 FOR UPDATE`, [resolvedStore]);
      if ((dsRes.rows[0] as any)?.id) {
        const ds = dsRes.rows[0] as any;
        const yr = new Date().getFullYear().toString().slice(-2);
        const num = Number(ds.current_number) + 1;
        docNumber = `${ds.prefix}-${yr}-${num}`;
        await tx.query(`UPDATE "document_series" SET current_number = $1 WHERE id = $2`, [num, ds.id]);
      } else {
        docNumber = `INV-${new Date().getFullYear().toString().slice(-2)}-${Date.now().toString().slice(-5)}`;
      }

      const saleId = randomUUID();
      await tx.query(
        `INSERT INTO "sales" ("id","store_id","document_number","customer_id","status","class","subtotal","discount_amount","tax_amount","total_amount","paid_amount","credit_amount","notes","created_by","created_at","updated_at")
         VALUES ($1,$2,$3,$4,'COMPLETED',$5,$6,$7,$8,$9,$10,$11,$12,$13,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
        [saleId, resolvedStore, docNumber, customerId || null, saleClass || 'CLASS_A', subtotal, totalDiscount, taxAmount, totalAmount, paidAmount, creditAmount, notes || null, req.user!.id]
      );

      for (const { item, bal } of lockedBalances) {
        const sellingPrice = Number(item.sellingPrice ?? item.unitPrice ?? item.mrp ?? 0);
        const mrp = Number(item.mrp ?? sellingPrice);
        await tx.query(
          `INSERT INTO "sale_items" ("id","sale_id","variant_id","quantity","mrp","selling_price","discount_amount","tax_rate","tax_amount")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [randomUUID(), saleId, item.variantId, item.quantity, mrp, sellingPrice, item.discountAmount || 0, item.taxRate || 0, item.taxAmount || 0]
        );

        if (bal) {
          await tx.query(`UPDATE "stock_balances" SET quantity = quantity - $1 WHERE id = $2`, [item.quantity, bal.id]);
          await tx.query(
            `INSERT INTO "stock_movements" ("id","store_id","variant_id","location_id","type","quantity","reference_id","reference_type","actor_id","created_at")
             VALUES ($1,$2,$3,$4,'SALE',$5,$6,'SALE',$7,CURRENT_TIMESTAMP)`,
            [randomUUID(), resolvedStore, item.variantId, bal.location_id, -item.quantity, saleId, req.user!.id]
          );
        }
      }

      // Create payment records
      for (const payment of payments) {
        await tx.query(
          `INSERT INTO "sale_payments" ("id","sale_id","payment_mode","amount","reference")
           VALUES ($1,$2,$3,$4,$5)`,
          [randomUUID(), saleId, payment.paymentMode || 'CASH', payment.amount, payment.reference || null]
        );
      }

      // Post balanced journal: Dr Cash/Bank, Cr Sales Revenue (+ Output GST)
      const cashAccRes = await tx.query(`SELECT id, code, name FROM "accounts" WHERE "code" = '1000' LIMIT 1`);
      const salesAccRes = await tx.query(`SELECT id, code, name FROM "accounts" WHERE "code" = '4000' LIMIT 1`);
      const cashAcc = cashAccRes.rows[0] as any;
      const salesAcc = salesAccRes.rows[0] as any;
      if (cashAcc?.id && salesAcc?.id) {
        const entryId = randomUUID();
        await tx.query(
          `INSERT INTO "journal_entries" ("id","store_id","reference","reference_type","reference_id","type","status","description","total_debit","total_credit","notes","posted_by","posted_at","created_at","updated_at")
           VALUES ($1,$2,$3,'SALE',$4,'SALE','POSTED',$5,$6,$6,$5,$7,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
          [entryId, resolvedStore, docNumber, saleId, `Sale ${docNumber}`, totalAmount, req.user!.id]
        );
        await tx.query(
          `INSERT INTO "journal_lines" ("id","journal_entry_id","entry_id","account_id","account_code","account_name","type","debit","credit","amount","description") VALUES ($1,$2,$2,$3,$4,$5,'DEBIT',$6,0,$6,'Sale receipt')`,
          [randomUUID(), entryId, cashAcc.id, cashAcc.code, cashAcc.name, totalAmount]
        );
        await tx.query(
          `INSERT INTO "journal_lines" ("id","journal_entry_id","entry_id","account_id","account_code","account_name","type","debit","credit","amount","description") VALUES ($1,$2,$2,$3,$4,$5,'CREDIT',0,$6,$6,'Sales revenue')`,
          [randomUUID(), entryId, salesAcc.id, salesAcc.code, salesAcc.name, totalAmount]
        );
      }

      // Audit log
      await tx.query(
        `INSERT INTO "audit_logs" ("id","entity","entity_id","action","user_id","after_state","created_at")
         VALUES ($1,'Sale',$2,'CREATE',$3,$4::jsonb,CURRENT_TIMESTAMP)`,
        [randomUUID(), saleId, req.user!.id, JSON.stringify({ documentNumber: docNumber, totalAmount })]
      );

      // Record offer redemptions
      for (const { offer, discount } of appliedOffers) {
        await tx.query(
          `INSERT INTO "offer_redemptions" ("id","offer_id","sale_id","discount_amount","created_at")
           VALUES ($1,$2,$3,$4,CURRENT_TIMESTAMP)`,
          [randomUUID(), offer.id, saleId, discount]
        );
      }

      return { id: saleId, document_number: docNumber, documentNumber: docNumber, totalAmount, status: 'COMPLETED' };
    });

    // Update customer LTV and credit outstanding
    if (customerId) {
      const cust = await prisma.customer.findUnique({ where: { id: customerId } });
      if (cust) {
        await prisma.customer.update({
          where: { id: customerId },
          data: {
            lifetimeValue: Number((cust as any).lifetimeValue) + totalAmount,
            creditOutstanding: Number((cust as any).creditOutstanding) + creditAmount,
          },
        });
      }
    }

    res.status(201).json({
      data: { ...saleResult, appliedOffers: appliedOffers.map((a) => ({ name: a.offer.name, discount: a.discount })) },
    });
  } catch (err) { next(err); }
});

saleRoutes.post('/:id/return', requirePermission('sales.create'), async (req, res, next) => {
  try {
    await checkSalesEnabled();

    const { items, refundMode, notes } = req.body as {
      items: { saleItemId: string; variantId: string; quantity: number; amount: number }[];
      refundMode?: string;
      notes?: string;
    };
    if (!items?.length) throw new AppError('items are required', 400, 'VALIDATION_ERROR');

    const sale = await prisma.sale.findUnique({ where: { id: req.params.id } });
    if (!sale) throw new AppError('Sale not found', 404, 'NOT_FOUND');
    if (['VOIDED', 'CANCELLED'].includes(String((sale as any).status).toUpperCase())) {
      throw new AppError('Cannot return a voided or cancelled sale', 400, 'INVALID_STATE');
    }

    const saleItems = await prisma.saleItem.findMany({ where: { saleId: req.params.id } });
    const saleItemMap = new Map(saleItems.map((si: any) => [si.id, si]));

    const pglite = getPGlite();
    const prevReturnsRes = await pglite.query(
      `SELECT sri.sale_item_id, COALESCE(SUM(sri.quantity), 0) as returned_qty
       FROM "sale_return_items" sri
       JOIN "sale_returns" sr ON sr.id = sri.return_id
       WHERE sr.sale_id = $1
       GROUP BY sri.sale_item_id`,
      [req.params.id]
    );
    const alreadyReturned = new Map<string, number>();
    for (const r of prevReturnsRes.rows as any[]) {
      alreadyReturned.set(String(r.sale_item_id), Number(r.returned_qty || 0));
    }

    for (const item of items) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new AppError('Return quantity must be a positive whole number', 400, 'INVALID_QUANTITY');
      }
      if (Number(item.amount) < 0) {
        throw new AppError('Return amount cannot be negative', 400, 'VALIDATION_ERROR');
      }
      const matched = saleItemMap.get(item.saleItemId) as any;
      if (!matched) {
        throw new AppError(`Sale item ${item.saleItemId} does not belong to this invoice`, 400, 'VALIDATION_ERROR');
      }
      const prevQty = alreadyReturned.get(item.saleItemId) || 0;
      const remaining = Number(matched.quantity) - prevQty;
      if (item.quantity > remaining) {
        throw new AppError(
          `Cannot return ${item.quantity} unit(s); only ${remaining} remaining on invoice`,
          400,
          'INVALID_QUANTITY'
        );
      }
      alreadyReturned.set(item.saleItemId, prevQty + item.quantity);
    }

    const totalAmount = items.reduce((s, i) => s + Number(i.amount), 0);

    const saleReturn = await withTransaction(async (tx) => {
      const returnId = randomUUID();
      await tx.query(
        `INSERT INTO "sale_returns" ("id","sale_id","store_id","total_amount","refund_mode","notes","created_by","created_at")
         VALUES ($1,$2,$3,$4,$5,$6,$7,CURRENT_TIMESTAMP)`,
        [returnId, req.params.id, (sale as any).storeId, totalAmount, refundMode || 'CASH', notes || null, req.user!.id]
      );

      const locRes = await tx.query(
        `SELECT id FROM "locations" WHERE store_id = $1 ORDER BY created_at LIMIT 1`,
        [(sale as any).storeId]
      );
      const locationId = (locRes.rows[0] as any)?.id || (sale as any).storeId;

      for (const item of items) {
        await tx.query(
          `INSERT INTO "sale_return_items" ("id","return_id","sale_item_id","variant_id","quantity","amount")
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [randomUUID(), returnId, item.saleItemId, item.variantId, item.quantity, item.amount]
        );

        const balRes = await tx.query(
          `SELECT id FROM "stock_balances" WHERE variant_id = $1 AND location_id = $2 LIMIT 1 FOR UPDATE`,
          [item.variantId, locationId]
        );
        if (balRes.rows[0]) {
          await tx.query(`UPDATE "stock_balances" SET quantity = quantity + $1 WHERE id = $2`, [
            item.quantity,
            (balRes.rows[0] as any).id,
          ]);
        } else {
          await tx.query(
            `INSERT INTO "stock_balances" ("id","variant_id","location_id","quantity") VALUES ($1,$2,$3,$4)`,
            [randomUUID(), item.variantId, locationId, item.quantity]
          );
        }

        await tx.query(
          `INSERT INTO "stock_movements" ("id","store_id","variant_id","location_id","type","quantity","reference_id","reference_type","actor_id","created_at")
           VALUES ($1,$2,$3,$4,'RETURN_IN',$5,$6,'SALE_RETURN',$7,CURRENT_TIMESTAMP)`,
          [randomUUID(), (sale as any).storeId, item.variantId, locationId, item.quantity, returnId, req.user!.id]
        );
      }

      // Update sale status (RETURNED if all items returned, else PARTIALLY_RETURNED)
      const allReturned = saleItems.every((si: any) => (alreadyReturned.get(si.id) || 0) >= Number(si.quantity));
      await tx.query(`UPDATE "sales" SET status = $1 WHERE id = $2`, [
        allReturned ? 'RETURNED' : 'PARTIALLY_RETURNED',
        req.params.id,
      ]);

      // Post reversal journal
      const cashAccRes = await tx.query(`SELECT id, code, name FROM "accounts" WHERE "code" = '1000' LIMIT 1`);
      const salesAccRes = await tx.query(`SELECT id, code, name FROM "accounts" WHERE "code" = '4000' LIMIT 1`);
      const cashAcc = cashAccRes.rows[0] as any;
      const salesAcc = salesAccRes.rows[0] as any;
      if (cashAcc?.id && salesAcc?.id && totalAmount > 0) {
        const entryId = randomUUID();
        await tx.query(
          `INSERT INTO "journal_entries" ("id","store_id","reference","reference_type","reference_id","type","status","description","total_debit","total_credit","notes","posted_by","posted_at","created_at","updated_at")
           VALUES ($1,$2,$3,'SALE_RETURN',$4,'SALE_RETURN','POSTED',$5,$6,$6,$5,$7,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
          [entryId, (sale as any).storeId, `RET-${returnId.slice(0, 8)}`, returnId, `Return for sale ${req.params.id}`, totalAmount, req.user!.id]
        );
        await tx.query(
          `INSERT INTO "journal_lines" ("id","journal_entry_id","entry_id","account_id","account_code","account_name","type","debit","credit","amount","description") VALUES ($1,$2,$2,$3,$4,$5,'DEBIT',$6,0,$6,'Return refund')`,
          [randomUUID(), entryId, salesAcc.id, salesAcc.code, salesAcc.name, totalAmount]
        );
        await tx.query(
          `INSERT INTO "journal_lines" ("id","journal_entry_id","entry_id","account_id","account_code","account_name","type","debit","credit","amount","description") VALUES ($1,$2,$2,$3,$4,$5,'CREDIT',0,$6,$6,'Refund paid')`,
          [randomUUID(), entryId, cashAcc.id, cashAcc.code, cashAcc.name, totalAmount]
        );
      }

      const retRes = await tx.query(`SELECT * FROM "sale_returns" WHERE id = $1`, [returnId]);
      return retRes.rows[0];
    });

    res.status(201).json({ data: saleReturn });
  } catch (err) { next(err); }
});

saleRoutes.post('/:id/exchange', requirePermission('sales.create'), async (req, res, next) => {
  try {
    await checkSalesEnabled();

    const { returnItem, newItem, paymentMode, notes } = req.body as {
      returnItem: { saleItemId: string; variantId: string; quantity: number };
      newItem: { variantId: string; quantity: number; sellingPrice?: number };
      paymentMode?: string;
      notes?: string;
    };

    if (!returnItem?.saleItemId || !returnItem?.variantId || !newItem?.variantId) {
      throw new AppError('returnItem and newItem are required', 400, 'VALIDATION_ERROR');
    }
    if (!Number.isInteger(returnItem.quantity) || returnItem.quantity <= 0 || !Number.isInteger(newItem.quantity) || newItem.quantity <= 0) {
      throw new AppError('Exchange quantities must be positive whole numbers', 400, 'INVALID_QUANTITY');
    }

    const sale = await prisma.sale.findUnique({ where: { id: req.params.id } });
    if (!sale) throw new AppError('Sale not found', 404, 'NOT_FOUND');
    if (['VOIDED', 'CANCELLED'].includes(String((sale as any).status).toUpperCase())) {
      throw new AppError('Cannot exchange items on a voided or cancelled sale', 400, 'INVALID_STATE');
    }

    const saleItems = await prisma.saleItem.findMany({ where: { saleId: req.params.id } });
    const matchedItem = saleItems.find((si: any) => si.id === returnItem.saleItemId) as any;
    if (!matchedItem) {
      throw new AppError('Original sale item not found on this invoice', 400, 'VALIDATION_ERROR');
    }

    const pglite = getPGlite();
    const prevRetRes = await pglite.query(
      `SELECT COALESCE(SUM(sri.quantity), 0) as returned_qty
       FROM "sale_return_items" sri
       JOIN "sale_returns" sr ON sr.id = sri.return_id
       WHERE sr.sale_id = $1 AND sri.sale_item_id = $2`,
      [req.params.id, returnItem.saleItemId]
    );
    const alreadyRet = Number((prevRetRes.rows[0] as any)?.returned_qty || 0);
    const remaining = Number(matchedItem.quantity) - alreadyRet;
    if (returnItem.quantity > remaining) {
      throw new AppError(`Only ${remaining} unit(s) available to exchange`, 400, 'INVALID_QUANTITY');
    }

    const newVariant = await prisma.productVariant.findUnique({ where: { id: newItem.variantId } }) as any;
    if (!newVariant) throw new AppError('Replacement variant not found', 404, 'NOT_FOUND');

    const unitReturnPrice = Number(matchedItem.unitPrice ?? matchedItem.sellingPrice ?? matchedItem.mrp ?? 0);
    const returnAmount = unitReturnPrice * returnItem.quantity;
    const unitNewPrice = Number(newItem.sellingPrice ?? newVariant.sellingPrice ?? newVariant.mrp ?? 0);
    const newAmount = unitNewPrice * newItem.quantity;
    const priceDiff = Math.round((newAmount - returnAmount) * 100) / 100;

    const negSetting = await prisma.setting.findUnique({ where: { key: 'stock.allow_negative' } }).catch(() => null);
    const allowNegative = (negSetting as any)?.value === true || (negSetting as any)?.value === 'true';

    const result = await withTransaction(async (tx) => {
      // Lock & validate replacement stock
      const newBalRes = await tx.query(
        `SELECT * FROM "stock_balances" WHERE variant_id = $1 ORDER BY quantity DESC LIMIT 1 FOR UPDATE`,
        [newItem.variantId]
      );
      const newBal = newBalRes.rows[0] as any;
      const available = Number(newBal?.quantity || 0);
      if (!allowNegative && available < newItem.quantity) {
        throw new AppError(`Insufficient stock for replacement SKU (${available} available)`, 400, 'INSUFFICIENT_STOCK');
      }

      const locRes = await tx.query(
        `SELECT id FROM "locations" WHERE store_id = $1 ORDER BY created_at LIMIT 1`,
        [(sale as any).storeId]
      );
      const defaultLocId = (locRes.rows[0] as any)?.id || (sale as any).storeId;

      // 1. Record return of old item & restore its stock
      const returnId = randomUUID();
      const exchangeNote = `Exchange: returned ${returnItem.quantity}x -> issued ${newItem.quantity}x ${newVariant.sku}${notes ? ` (${notes})` : ''}`;
      await tx.query(
        `INSERT INTO "sale_returns" ("id","sale_id","store_id","total_amount","refund_mode","notes","created_by","created_at")
         VALUES ($1,$2,$3,$4,$5,$6,$7,CURRENT_TIMESTAMP)`,
        [returnId, req.params.id, (sale as any).storeId, returnAmount, paymentMode || 'EXCHANGE', exchangeNote, req.user!.id]
      );
      await tx.query(
        `INSERT INTO "sale_return_items" ("id","return_id","sale_item_id","variant_id","quantity","amount")
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [randomUUID(), returnId, returnItem.saleItemId, returnItem.variantId, returnItem.quantity, returnAmount]
      );

      const retBalRes = await tx.query(
        `SELECT id FROM "stock_balances" WHERE variant_id = $1 AND location_id = $2 LIMIT 1 FOR UPDATE`,
        [returnItem.variantId, defaultLocId]
      );
      if (retBalRes.rows[0]) {
        await tx.query(`UPDATE "stock_balances" SET quantity = quantity + $1 WHERE id = $2`, [
          returnItem.quantity,
          (retBalRes.rows[0] as any).id,
        ]);
      } else {
        await tx.query(
          `INSERT INTO "stock_balances" ("id","variant_id","location_id","quantity") VALUES ($1,$2,$3,$4)`,
          [randomUUID(), returnItem.variantId, defaultLocId, returnItem.quantity]
        );
      }
      await tx.query(
        `INSERT INTO "stock_movements" ("id","store_id","variant_id","location_id","type","quantity","reference_id","reference_type","actor_id","created_at")
         VALUES ($1,$2,$3,$4,'RETURN_IN',$5,$6,'SALE_EXCHANGE',$7,CURRENT_TIMESTAMP)`,
        [randomUUID(), (sale as any).storeId, returnItem.variantId, defaultLocId, returnItem.quantity, returnId, req.user!.id]
      );

      // 2. Deduct replacement stock
      const outLocId = newBal?.location_id || defaultLocId;
      if (newBal) {
        await tx.query(`UPDATE "stock_balances" SET quantity = quantity - $1 WHERE id = $2`, [
          newItem.quantity,
          newBal.id,
        ]);
      } else {
        await tx.query(
          `INSERT INTO "stock_balances" ("id","variant_id","location_id","quantity") VALUES ($1,$2,$3,$4)`,
          [randomUUID(), newItem.variantId, outLocId, -newItem.quantity]
        );
      }
      await tx.query(
        `INSERT INTO "stock_movements" ("id","store_id","variant_id","location_id","type","quantity","reference_id","reference_type","actor_id","created_at")
         VALUES ($1,$2,$3,$4,'SALE_OUT',$5,$6,'SALE_EXCHANGE',$7,CURRENT_TIMESTAMP)`,
        [randomUUID(), (sale as any).storeId, newItem.variantId, outLocId, -newItem.quantity, returnId, req.user!.id]
      );

      // 3. Post journal if there is a price difference
      if (priceDiff !== 0) {
        const cashAccRes = await tx.query(`SELECT id, code, name FROM "accounts" WHERE "code" = '1000' LIMIT 1`);
        const salesAccRes = await tx.query(`SELECT id, code, name FROM "accounts" WHERE "code" = '4000' LIMIT 1`);
        const cashAcc = cashAccRes.rows[0] as any;
        const salesAcc = salesAccRes.rows[0] as any;
        if (cashAcc?.id && salesAcc?.id) {
          const absDiff = Math.abs(priceDiff);
          const entryId = randomUUID();
          await tx.query(
            `INSERT INTO "journal_entries" ("id","store_id","reference","reference_type","reference_id","type","status","description","total_debit","total_credit","notes","posted_by","posted_at","created_at","updated_at")
             VALUES ($1,$2,$3,'SALE_EXCHANGE',$4,'SALE_EXCHANGE','POSTED',$5,$6,$6,$5,$7,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
            [entryId, (sale as any).storeId, `EXC-${returnId.slice(0, 8)}`, returnId, exchangeNote, absDiff, req.user!.id]
          );
          if (priceDiff > 0) {
            await tx.query(
              `INSERT INTO "journal_lines" ("id","journal_entry_id","entry_id","account_id","account_code","account_name","type","debit","credit","amount","description") VALUES ($1,$2,$2,$3,$4,$5,'DEBIT',$6,0,$6,'Exchange top-up received')`,
              [randomUUID(), entryId, cashAcc.id, cashAcc.code, cashAcc.name, absDiff]
            );
            await tx.query(
              `INSERT INTO "journal_lines" ("id","journal_entry_id","entry_id","account_id","account_code","account_name","type","debit","credit","amount","description") VALUES ($1,$2,$2,$3,$4,$5,'CREDIT',0,$6,$6,'Exchange price difference')`,
              [randomUUID(), entryId, salesAcc.id, salesAcc.code, salesAcc.name, absDiff]
            );
          } else {
            await tx.query(
              `INSERT INTO "journal_lines" ("id","journal_entry_id","entry_id","account_id","account_code","account_name","type","debit","credit","amount","description") VALUES ($1,$2,$2,$3,$4,$5,'DEBIT',$6,0,$6,'Exchange price refund')`,
              [randomUUID(), entryId, salesAcc.id, salesAcc.code, salesAcc.name, absDiff]
            );
            await tx.query(
              `INSERT INTO "journal_lines" ("id","journal_entry_id","entry_id","account_id","account_code","account_name","type","debit","credit","amount","description") VALUES ($1,$2,$2,$3,$4,$5,'CREDIT',0,$6,$6,'Exchange refund paid')`,
              [randomUUID(), entryId, cashAcc.id, cashAcc.code, cashAcc.name, absDiff]
            );
          }
        }
      }

      return { returnId, returnAmount, newAmount, priceDiff, newSku: newVariant.sku };
    });

    res.status(201).json({ data: result });
  } catch (err) { next(err); }
});

saleRoutes.post('/:id/void', requirePermission('sales.approve'), async (req, res, next) => {
  try {
    const { reason } = req.body as { reason?: string };
    const sale = await prisma.sale.findUnique({ where: { id: req.params.id } });
    if (!sale) throw new AppError('Sale not found', 404, 'NOT_FOUND');
    if ((sale as any).status === 'VOIDED') throw new AppError('Sale is already voided', 400, 'INVALID_STATE');

    await prisma.sale.update({ where: { id: req.params.id }, data: { status: 'VOIDED', voidedAt: new Date(), voidedBy: req.user!.id, voidReason: reason } });
    res.json({ data: { voided: true } });
  } catch (err) { next(err); }
});

// Sales Executive Mobile Scan Lookup (barcode or SKU + rack location)
saleRoutes.get('/scan/:code', requirePermission('sales.view'), async (req, res, next) => {
  try {
    const code = decodeURIComponent(req.params.code || '').trim();
    if (!code) throw new AppError('Barcode or SKU is required', 400, 'VALIDATION_ERROR');
    const pglite = getPGlite();
    const vRes = await pglite.query(
      `SELECT pv.id, pv.sku, pv.barcode, pv.mrp, pv.selling_price, a.name as article_name, s.name as size_label, c.name as colour_name
       FROM "product_variants" pv
       LEFT JOIN "articles" a ON a.id = pv.article_id
       LEFT JOIN "sizes" s ON s.id = pv.size_id
       LEFT JOIN "colours" c ON c.id = pv.colour_id
       WHERE LOWER(pv.barcode) = LOWER($1) OR LOWER(pv.sku) = LOWER($1)
       LIMIT 1`,
      [code]
    );
    if (!vRes.rows.length) throw new AppError(`No footwear variant matched '${code}'`, 404, 'NOT_FOUND');
    const variant = vRes.rows[0] as any;
    const stockRes = await pglite.query(
      `SELECT sb.quantity, l.name as location_name, l.code as location_code, l.type as location_type
       FROM "stock_balances" sb
       LEFT JOIN "locations" l ON l.id = sb.location_id
       WHERE sb.variant_id = $1 AND sb.quantity > 0
       ORDER BY sb.quantity DESC`,
      [variant.id]
    );
    const totalQty = (stockRes.rows as any[]).reduce((sum, r) => sum + Number(r.quantity || 0), 0);
    res.json({ data: { variant, totalQty, locations: stockRes.rows } });
  } catch (err) { next(err); }
});

async function ensureApprovalsTable() {
  const pglite = getPGlite();
  await pglite.query(`
    CREATE TABLE IF NOT EXISTS "approval_requests" (
      "id" TEXT PRIMARY KEY,
      "store_id" TEXT NOT NULL,
      "type" TEXT NOT NULL,
      "reference_id" TEXT,
      "requested_value" TEXT NOT NULL,
      "reason" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'PENDING',
      "requested_by" TEXT,
      "requested_by_name" TEXT,
      "reviewed_by" TEXT,
      "review_notes" TEXT,
      "reviewed_at" TIMESTAMPTZ,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

saleRoutes.get('/approvals/list', requirePermission('sales.view'), async (_req, res, next) => {
  try {
    await ensureApprovalsTable();
    const pglite = getPGlite();
    const r = await pglite.query(`SELECT * FROM "approval_requests" ORDER BY created_at DESC LIMIT 200`);
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

saleRoutes.post('/approvals', requirePermission('sales.create'), async (req, res, next) => {
  try {
    await ensureApprovalsTable();
    const { type, referenceId, requestedValue, reason } = req.body as {
      type: string;
      referenceId?: string;
      requestedValue: string;
      reason: string;
    };
    if (!type?.trim() || !requestedValue?.trim() || !reason?.trim()) {
      throw new AppError('type, requestedValue, and reason are required', 400, 'VALIDATION_ERROR');
    }
    const pglite = getPGlite();
    const id = randomUUID();
    const storeId = req.user!.storeId || 'default';
    const r = await pglite.query(
      `INSERT INTO "approval_requests" ("id","store_id","type","reference_id","requested_value","reason","status","requested_by","requested_by_name")
       VALUES ($1,$2,$3,$4,$5,$6,'PENDING',$7,$8) RETURNING *`,
      [id, storeId, type.trim().toUpperCase(), referenceId || null, requestedValue.trim(), reason.trim(), req.user!.id, req.user!.name || req.user!.email]
    );
    res.status(201).json({ data: r.rows[0] });
  } catch (err) { next(err); }
});

saleRoutes.post('/approvals/:id/review', requirePermission('sales.approve'), async (req, res, next) => {
  try {
    await ensureApprovalsTable();
    const { status, reviewNotes } = req.body as { status: string; reviewNotes?: string };
    const nextStatus = String(status || '').toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(nextStatus)) {
      throw new AppError("status must be 'APPROVED' or 'REJECTED'", 400, 'VALIDATION_ERROR');
    }
    const pglite = getPGlite();
    const r = await pglite.query(
      `UPDATE "approval_requests" SET status = $1, reviewed_by = $2, review_notes = $3, reviewed_at = CURRENT_TIMESTAMP WHERE id = $4 RETURNING *`,
      [nextStatus, req.user!.id, reviewNotes?.trim() || null, req.params.id]
    );
    if (!r.rows.length) throw new AppError('Approval request not found', 404, 'NOT_FOUND');
    res.json({ data: r.rows[0] });
  } catch (err) { next(err); }
});



