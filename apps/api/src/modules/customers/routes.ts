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
    const pg = Number(page);
    const ps = Number(pageSize);
    const where: Record<string, unknown> = {};
    if (search) where.name = { contains: search };
    if (isActive !== undefined) where.isActive = isActive === 'true';

    const [customers, total] = await Promise.all([
      prisma.customer.findMany({ where, orderBy: { name: 'asc' }, skip: (pg - 1) * ps, take: ps }),
      prisma.customer.count({ where }),
    ]);
    res.json({ data: customers, meta: { total, page: pg, pageSize: ps } });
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

