import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { prisma } from '../../lib/prisma.js';
import { getPGlite, withTransaction } from '../../lib/db.js';
import { AppError } from '../../middleware/errorHandler.js';
import { randomUUID } from 'crypto';

import { z } from 'zod';

const phoneSchema = z
  .string()
  .refine(
    (v) => !v.trim() || (!/[a-zA-Z]/.test(v) && v.replace(/\D/g, '').length >= 10 && v.replace(/\D/g, '').length <= 15),
    'Phone number must contain 10–15 digits and no letters'
  );

const CustomerSchema = z.object({
  name: z.string().min(2, 'Customer name must be at least 2 characters'),
  phone: phoneSchema.optional().or(z.literal('')),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  address: z.string().optional(),
  gstin: z.string().optional(),
  creditLimit: z.number().min(0, 'Credit limit cannot be negative').optional(),
  isActive: z.boolean().optional(),
});

export const customerRoutes = Router();
customerRoutes.use(requireAuth);

customerRoutes.get('/', requirePermission('customers.view'), async (req, res, next) => {
  try {
    const { page = '1', pageSize = '50', search, isActive } = req.query as Record<string, string>;
    const pg = Math.max(1, Number(page) || 1);
    const ps = Math.min(200, Math.max(1, Number(pageSize) || 50));
    const pglite = getPGlite();
    const conds: string[] = [];
    const params: unknown[] = [];
    let idx = 1;
    if (search) { conds.push(`LOWER(c.name) LIKE $${idx++}`); params.push(`%${search.toLowerCase()}%`); }
    if (isActive !== undefined) { conds.push(`c.is_active = $${idx++}`); params.push(isActive === 'true'); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const [countRes, rowsRes] = await Promise.all([
      pglite.query(`SELECT COUNT(*) as cnt FROM "customers" c ${where}`, params),
      pglite.query(
        `SELECT c.*,
                COALESCE(s_agg.invoice_spend, 0)::numeric(14,2) as computed_lifetime_value,
                COALESCE(s_agg.invoice_count, 0)::int as invoice_count
           FROM "customers" c
           LEFT JOIN (
             SELECT customer_id,
                    SUM(total_amount) as invoice_spend,
                    COUNT(*) as invoice_count
               FROM "sales"
              WHERE status NOT IN ('VOID', 'VOIDED', 'CANCELLED') AND customer_id IS NOT NULL
              GROUP BY customer_id
           ) s_agg ON s_agg.customer_id = c.id
           ${where}
           ORDER BY c.name ASC
           LIMIT $${idx++} OFFSET $${idx}`,
        [...params, ps, (pg - 1) * ps]
      ),
    ]);
    const customers = (rowsRes.rows as any[]).map((c) => ({
      ...c,
      lifetimeValue: Number(c.computed_lifetime_value || 0),
      lifetime_value: Number(c.computed_lifetime_value || 0),
      creditOutstanding: Number(c.credit_outstanding || 0),
      creditLimit: Number(c.credit_limit || 0),
      isActive: c.is_active !== false,
    }));
    res.json({ data: customers, meta: { total: Number((countRes.rows[0] as any)?.cnt || 0), page: pg, pageSize: ps } });
  } catch (err) { next(err); }
});

customerRoutes.post('/', requirePermission('customers.create'), async (req, res, next) => {
  try {
    const body = CustomerSchema.parse(req.body);
    if (body.phone) {
      const existing = await prisma.customer.findFirst({ where: { phone: body.phone.trim() } });
      if (existing) throw new AppError(`Customer with phone ${body.phone} already exists.`, 409, 'DUPLICATE_CUSTOMER');
    }
    const customer = await prisma.customer.create({
      data: {
        id: randomUUID(),
        name: body.name.trim(),
        phone: body.phone?.trim() || null,
        email: body.email?.trim() || null,
        address: body.address?.trim() || null,
        gstin: body.gstin?.trim().toUpperCase() || null,
        creditLimit: body.creditLimit ?? 0,
        isActive: body.isActive ?? true,
      },
    });
    res.status(201).json({ data: customer });
  } catch (err) { next(err); }
});

customerRoutes.get('/follow-ups/all', requirePermission('customers.view'), async (_req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(
      `SELECT cc.*, c.name as customer_name, c.phone as customer_phone, c.credit_outstanding
       FROM "customer_communications" cc
       JOIN "customers" c ON c.id = cc.customer_id
       ORDER BY cc.created_at DESC LIMIT 200`
    );
    res.json({ data: r.rows });
  } catch (err) { next(err); }
});

async function ensureReferralsTable() {
  const pglite = getPGlite();
  await pglite.query(`ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "loyalty_points" INTEGER NOT NULL DEFAULT 0`);
  await pglite.query(`
    CREATE TABLE IF NOT EXISTS "customer_referrals" (
      "id" TEXT PRIMARY KEY,
      "store_id" TEXT,
      "referrer_customer_id" TEXT NOT NULL,
      "referred_customer_id" TEXT,
      "referred_name" TEXT NOT NULL,
      "referred_phone" TEXT NOT NULL,
      "referral_code" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'PENDING',
      "reward_points" INTEGER NOT NULL DEFAULT 0,
      "reward_amount" NUMERIC(14,2) NOT NULL DEFAULT 0,
      "notes" TEXT,
      "created_by" TEXT,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

customerRoutes.get('/referrals/list', requirePermission('customers.view'), async (req, res, next) => {
  try {
    await ensureReferralsTable();
    const { status, search, fromDate, toDate } = req.query as Record<string, string>;
    const pglite = getPGlite();
    const conds: string[] = [];
    const params: unknown[] = [];
    let idx = 1;
    if (status && status !== 'ALL') {
      conds.push(`cr.status = $${idx++}`);
      params.push(status.toUpperCase());
    }
    if (search?.trim()) {
      conds.push(`(LOWER(cr.referred_name) LIKE $${idx} OR cr.referred_phone LIKE $${idx} OR LOWER(cr.referral_code) LIKE $${idx} OR LOWER(ref.name) LIKE $${idx})`);
      params.push(`%${search.trim().toLowerCase()}%`);
      idx++;
    }
    if (fromDate) {
      conds.push(`DATE(cr.created_at) >= $${idx++}::date`);
      params.push(fromDate);
    }
    if (toDate) {
      conds.push(`DATE(cr.created_at) <= $${idx++}::date`);
      params.push(toDate);
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const r = await pglite.query(
      `SELECT cr.*, ref.name as referrer_name, ref.phone as referrer_phone, rc.name as linked_customer_name
       FROM "customer_referrals" cr
       LEFT JOIN "customers" ref ON ref.id = cr.referrer_customer_id
       LEFT JOIN "customers" rc ON rc.id = cr.referred_customer_id
       ${where}
       ORDER BY cr.created_at DESC LIMIT 300`,
      params
    );
    const rows = r.rows as any[];
    const meta = {
      total: rows.length,
      pending: rows.filter((x) => x.status === 'PENDING').length,
      converted: rows.filter((x) => x.status === 'CONVERTED').length,
      rewarded: rows.filter((x) => x.status === 'REWARDED').length,
      totalRewardAmount: rows.reduce((s, x) => s + Number(x.reward_amount || 0), 0),
    };
    res.json({ data: rows, meta });
  } catch (err) { next(err); }
});

customerRoutes.post('/referrals', requirePermission('customers.create'), async (req, res, next) => {
  try {
    await ensureReferralsTable();
    const { referrerCustomerId, referredCustomerId, referredName, referredPhone, referralCode, rewardPoints, rewardAmount, notes } = req.body as {
      referrerCustomerId: string;
      referredCustomerId?: string;
      referredName: string;
      referredPhone: string;
      referralCode?: string;
      rewardPoints?: number;
      rewardAmount?: number;
      notes?: string;
    };
    if (!referrerCustomerId?.trim() || !referredName?.trim() || !referredPhone?.trim()) {
      throw new AppError('referrerCustomerId, referredName, and referredPhone are required', 400, 'VALIDATION_ERROR');
    }
    if (!phoneSchema.safeParse(referredPhone).success) {
      throw new AppError('Referred phone must contain 10–15 digits and no letters', 400, 'VALIDATION_ERROR');
    }
    if (referredCustomerId && referredCustomerId === referrerCustomerId) {
      throw new AppError('Referrer and referred customer cannot be the same', 400, 'VALIDATION_ERROR');
    }
    const pglite = getPGlite();
    const referrerRes = await pglite.query(`SELECT id, phone FROM "customers" WHERE id = $1`, [referrerCustomerId]);
    if (!referrerRes.rows.length) throw new AppError('Referrer customer not found', 404, 'NOT_FOUND');
    if ((referrerRes.rows[0] as any).phone && (referrerRes.rows[0] as any).phone === referredPhone.trim()) {
      throw new AppError('Cannot refer the same phone number as the referrer', 400, 'VALIDATION_ERROR');
    }
    const dup = await pglite.query(
      `SELECT id FROM "customer_referrals" WHERE referred_phone = $1 AND status IN ('PENDING','CONVERTED','REWARDED') LIMIT 1`,
      [referredPhone.trim()]
    );
    if (dup.rows.length) {
      throw new AppError(`An active referral already exists for phone ${referredPhone.trim()}`, 409, 'DUPLICATE_REFERRAL');
    }
    const storeRes = await pglite.query(`SELECT id FROM "stores" LIMIT 1`);
    const storeId = req.user!.storeId || (storeRes.rows[0] as any)?.id || 'default';
    const id = randomUUID();
    const code = referralCode?.trim().toUpperCase() || `REF-${id.slice(0, 6).toUpperCase()}`;
    const r = await pglite.query(
      `INSERT INTO "customer_referrals" ("id","store_id","referrer_customer_id","referred_customer_id","referred_name","referred_phone","referral_code","status","reward_points","reward_amount","notes","created_by")
       VALUES ($1,$2,$3,$4,$5,$6,$7,'PENDING',$8,$9,$10,$11) RETURNING *`,
      [
        id,
        storeId,
        referrerCustomerId,
        referredCustomerId || null,
        referredName.trim(),
        referredPhone.trim(),
        code,
        Math.max(0, Math.round(Number(rewardPoints || 0))),
        Math.max(0, Number(rewardAmount || 0)),
        notes?.trim() || null,
        req.user!.id,
      ]
    );
    res.status(201).json({ data: r.rows[0] });
  } catch (err) { next(err); }
});

customerRoutes.put('/referrals/:id', requirePermission('customers.edit'), async (req, res, next) => {
  try {
    await ensureReferralsTable();
    const { status, referredCustomerId, rewardPoints, rewardAmount, notes } = req.body as {
      status?: string;
      referredCustomerId?: string;
      rewardPoints?: number;
      rewardAmount?: number;
      notes?: string;
    };
    const nextStatus = status ? String(status).toUpperCase() : undefined;
    if (nextStatus && !['PENDING', 'CONVERTED', 'REWARDED', 'EXPIRED'].includes(nextStatus)) {
      throw new AppError('Invalid referral status', 400, 'VALIDATION_ERROR');
    }
    const updated = await withTransaction(async (tx) => {
      const existingRes = await tx.query(`SELECT * FROM "customer_referrals" WHERE id = $1`, [req.params.id]);
      if (!existingRes.rows.length) throw new AppError('Referral not found', 404, 'NOT_FOUND');
      const existing = existingRes.rows[0] as any;
      const finalStatus = nextStatus || existing.status;
      const pts = rewardPoints !== undefined ? Math.max(0, Math.round(Number(rewardPoints))) : Number(existing.reward_points || 0);
      const amt = rewardAmount !== undefined ? Math.max(0, Number(rewardAmount)) : Number(existing.reward_amount || 0);

      const r = await tx.query(
        `UPDATE "customer_referrals"
         SET status = $1,
             referred_customer_id = COALESCE($2, referred_customer_id),
             reward_points = $3,
             reward_amount = $4,
             notes = COALESCE($5, notes),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $6 RETURNING *`,
        [finalStatus, referredCustomerId || null, pts, amt, notes?.trim() || null, req.params.id]
      );
      if (existing.status !== 'REWARDED' && finalStatus === 'REWARDED' && pts > 0) {
        await tx.query(
          `UPDATE "customers" SET loyalty_points = COALESCE(loyalty_points, 0) + $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
          [pts, existing.referrer_customer_id]
        );
      }
      return r.rows[0];
    });
    res.json({ data: updated });
  } catch (err) { next(err); }
});

customerRoutes.get('/:id', requirePermission('customers.view'), async (req, res, next) => {
  try {
    const customer = await prisma.customer.findUnique({ where: { id: req.params.id } });
    if (!customer) throw new AppError('Customer not found', 404, 'NOT_FOUND');
    const comms = await prisma.customerCommunication.findMany({ where: { customerId: req.params.id }, orderBy: { createdAt: 'desc' } });
    res.json({ data: { ...customer, communications: comms } });
  } catch (err) { next(err); }
});

customerRoutes.put('/:id', requirePermission('customers.edit'), async (req, res, next) => {
  try {
    const body = CustomerSchema.partial().parse(req.body);
    const updateData: Record<string, unknown> = {};
    if (body.name !== undefined) updateData.name = body.name.trim();
    if (body.phone !== undefined) updateData.phone = body.phone.trim() || null;
    if (body.email !== undefined) updateData.email = body.email.trim() || null;
    if (body.address !== undefined) updateData.address = body.address.trim() || null;
    if (body.gstin !== undefined) updateData.gstin = body.gstin.trim().toUpperCase() || null;
    if (body.creditLimit !== undefined) updateData.creditLimit = body.creditLimit;
    if (body.isActive !== undefined) updateData.isActive = body.isActive;
    const customer = await prisma.customer.update({ where: { id: req.params.id }, data: updateData });
    res.json({ data: customer });
  } catch (err) { next(err); }
});

customerRoutes.post('/:id/deactivate', requirePermission('customers.edit'), async (req, res, next) => {
  try {
    await prisma.customer.update({ where: { id: req.params.id }, data: { isActive: false } });
    res.json({ data: { success: true } });
  } catch (err) { next(err); }
});

customerRoutes.post('/:id/activate', requirePermission('customers.edit'), async (req, res, next) => {
  try {
    await prisma.customer.update({ where: { id: req.params.id }, data: { isActive: true } });
    res.json({ data: { success: true } });
  } catch (err) { next(err); }
});

customerRoutes.get('/:id/history', requirePermission('customers.view'), async (req, res, next) => {
  try {
    const sales = await prisma.sale.findMany({ where: { customerId: req.params.id }, orderBy: { createdAt: 'desc' } });
    res.json({ data: sales });
  } catch (err) { next(err); }
});

customerRoutes.post('/:id/collect-payment', requirePermission('customers.edit'), async (req, res, next) => {
  try {
    const { amount, paymentMode, reference, notes } = req.body as {
      amount: number;
      paymentMode?: string;
      reference?: string;
      notes?: string;
    };
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new AppError('Payment amount must be greater than zero', 400, 'VALIDATION_ERROR');
    }

    const customer = await prisma.customer.findUnique({ where: { id: req.params.id } }) as any;
    if (!customer) throw new AppError('Customer not found', 404, 'NOT_FOUND');

    const currentDue = Number(customer.creditOutstanding || 0);
    if (amt > currentDue + 0.01) {
      throw new AppError(`Payment (${amt}) exceeds outstanding credit (${currentDue})`, 400, 'VALIDATION_ERROR');
    }

    const receipt = await withTransaction(async (tx) => {
      const storeRes = await tx.query(`SELECT id FROM "stores" LIMIT 1`);
      const storeId = (storeRes.rows[0] as any)?.id || 'default';
      const receiptId = randomUUID();

      await tx.query(
        `UPDATE "customers" SET credit_outstanding = GREATEST(0, credit_outstanding - $1), updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
        [amt, req.params.id]
      );

      await tx.query(
        `INSERT INTO "payment_receipts" ("id","store_id","party_type","party_id","doc_number","amount","mode","reference","created_at")
         VALUES ($1,$2,'CUSTOMER',$3,$4,$5,$6,$7,CURRENT_TIMESTAMP)`,
        [receiptId, storeId, req.params.id, `RCPT-${receiptId.slice(0, 8).toUpperCase()}`, amt, (paymentMode || 'CASH').toUpperCase(), reference || notes || 'Customer credit collection']
      );

      return { id: receiptId, amount: amt, newCreditOutstanding: Math.max(0, currentDue - amt) };
    });

    res.status(201).json({ data: receipt });
  } catch (err) { next(err); }
});

customerRoutes.post('/:id/communications', requirePermission('customers.create'), async (req, res, next) => {
  try {
    const { type, message } = req.body as { type?: string; message: string };
    if (!message) throw new AppError('message is required', 400, 'VALIDATION_ERROR');
    const comm = await prisma.customerCommunication.create({
      data: { id: randomUUID(), customerId: req.params.id, type: type || 'NOTE', message, createdBy: req.user!.id },
    });
    res.status(201).json({ data: comm });
  } catch (err) { next(err); }
});

