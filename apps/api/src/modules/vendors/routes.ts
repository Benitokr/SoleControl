import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { getPGlite } from '../../lib/db.js';
import { AppError } from '../../middleware/errorHandler.js';

export const vendorRoutes = Router();
vendorRoutes.use(authenticate);

const phoneSchema = z
  .string()
  .refine(
    (v) => !v.trim() || (!/[a-zA-Z]/.test(v) && v.replace(/\D/g, '').length >= 10 && v.replace(/\D/g, '').length <= 15),
    'Phone number must contain 10–15 digits and no letters'
  );

const VendorSchema = z.object({
  name: z.string().min(2, 'Vendor name must be at least 2 characters'),
  code: z.string().nullable().optional(),
  contactPerson: z.string().nullable().optional(),
  phone: phoneSchema.nullable().optional(),
  email: z.string().email('Invalid email').or(z.literal('')).nullable().optional(),
  address: z.string().nullable().optional(),
  gstin: z.string().nullable().optional(),
  pan: z.string().nullable().optional(),
  panNumber: z.string().nullable().optional(),
  balance: z.number().optional().default(0),
  isActive: z.boolean().optional().default(true),
});

vendorRoutes.get('/', requirePermission('vendors.view'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const db = getPGlite();
    const { search, isActive } = req.query as any;
    let query = 'SELECT * FROM vendors WHERE 1=1';
    const params: any[] = [];
    if (search) {
      params.push(`%${search}%`);
      query += ` AND (name ILIKE $${params.length} OR phone ILIKE $${params.length} OR gstin ILIKE $${params.length})`;
    }
    if (isActive !== undefined) {
      params.push(isActive === 'true');
      query += ` AND is_active = $${params.length}`;
    }
    query += ' ORDER BY created_at DESC';
    const result = await db.query(query, params);
    const vendors = (result.rows || []).map((v: any) => ({
      id: v.id,
      name: v.name,
      code: v.code,
      contactPerson: v.contact_person,
      phone: v.phone,
      email: v.email,
      address: v.address,
      gstin: v.gstin,
      pan: v.pan,
      balance: Number(v.balance || 0),
      isActive: Boolean(v.is_active ?? true),
      createdAt: v.created_at,
    }));
    return res.json({ data: vendors, meta: { total: vendors.length } });
  } catch (err) { next(err); }
});

vendorRoutes.get('/:id', requirePermission('vendors.view'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const db = getPGlite();
    const result = await db.query('SELECT * FROM vendors WHERE id = $1', [req.params.id]);
    if (!result.rows || result.rows.length === 0) throw new AppError('Vendor not found.', 404, 'NOT_FOUND');
    const v: any = result.rows[0];
    return res.json({
      data: {
        id: v.id,
        name: v.name,
        code: v.code,
        contactPerson: v.contact_person,
        phone: v.phone,
        email: v.email,
        address: v.address,
        gstin: v.gstin,
        pan: v.pan,
        balance: Number(v.balance || 0),
        isActive: Boolean(v.is_active ?? true),
        createdAt: v.created_at,
      }
    });
  } catch (err) { next(err); }
});

vendorRoutes.post('/', requirePermission('vendors.create'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const body = VendorSchema.parse(req.body);
    const db = getPGlite();
    const id = req.body.id || ('vnd-' + Date.now());
    const code = body.code || ('VND-' + Math.random().toString(36).substring(2, 7).toUpperCase());
    const pan = body.pan || body.panNumber || null;
    const balance = body.balance || 0;
    const isActive = body.isActive !== false;

    await db.query(
      `INSERT INTO vendors (id, name, code, contact_person, phone, email, gstin, pan, address, balance, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         phone = EXCLUDED.phone,
         gstin = EXCLUDED.gstin,
         address = EXCLUDED.address,
         contact_person = EXCLUDED.contact_person,
         updated_at = CURRENT_TIMESTAMP`,
      [id, body.name.trim(), code, body.contactPerson || null, body.phone || null, body.email || null, body.gstin || null, pan, body.address || null, balance, isActive]
    );

    const vendor = {
      id,
      name: body.name.trim(),
      code,
      contactPerson: body.contactPerson,
      phone: body.phone,
      email: body.email,
      address: body.address,
      gstin: body.gstin,
      pan,
      balance,
      isActive,
      createdAt: new Date().toISOString()
    };
    return res.status(201).json({ data: vendor });
  } catch (err) { next(err); }
});

vendorRoutes.put('/:id', requirePermission('vendors.edit'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const body = VendorSchema.partial().parse(req.body);
    const db = getPGlite();
    const updRes = await db.query(
      `UPDATE vendors SET
        name = COALESCE($1, name),
        phone = COALESCE($2, phone),
        email = COALESCE($3, email),
        gstin = COALESCE($4, gstin),
        pan = COALESCE($5, pan),
        address = COALESCE($6, address),
        contact_person = COALESCE($7, contact_person),
        is_active = COALESCE($8, is_active),
        updated_at = CURRENT_TIMESTAMP
       WHERE id = $9
       RETURNING *`,
      [body.name?.trim(), body.phone, body.email, body.gstin, body.pan || body.panNumber, body.address, body.contactPerson, body.isActive, req.params.id]
    );
    const r = updRes.rows?.[0];
    if (!r) throw new AppError('Vendor not found.', 404, 'NOT_FOUND');
    return res.json({
      data: {
        id: r.id,
        name: r.name,
        code: r.code,
        contactPerson: r.contact_person ?? '',
        phone: r.phone ?? '',
        email: r.email ?? '',
        gstin: r.gstin ?? '',
        pan: r.pan ?? '',
        address: r.address ?? '',
        balance: Number(r.balance ?? 0),
        isActive: r.is_active !== false,
      },
    });
  } catch (err) { next(err); }
});

vendorRoutes.post('/:id/deactivate', requirePermission('vendors.edit'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const db = getPGlite();
    await db.query('UPDATE vendors SET is_active = false, updated_at = CURRENT_TIMESTAMP WHERE id = $1', [req.params.id]);
    return res.json({ data: { success: true } });
  } catch (err) { next(err); }
});

vendorRoutes.post('/:id/activate', requirePermission('vendors.edit'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const db = getPGlite();
    await db.query('UPDATE vendors SET is_active = true, updated_at = CURRENT_TIMESTAMP WHERE id = $1', [req.params.id]);
    return res.json({ data: { success: true } });
  } catch (err) { next(err); }
});

// Vendor statement — purchases and payments
vendorRoutes.get('/:id/statement', requirePermission('vendors.view'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const db = getPGlite();
    const vRes = await db.query('SELECT * FROM vendors WHERE id = $1', [req.params.id]);
    if (!vRes.rows || vRes.rows.length === 0) throw new AppError('Vendor not found.', 404, 'NOT_FOUND');
    const pRes = await db.query('SELECT * FROM purchases WHERE vendor_id = $1 ORDER BY created_at DESC', [req.params.id]);
    return res.json({ data: { vendor: vRes.rows[0], purchases: pRes.rows || [], totalPurchases: (pRes.rows || []).length } });
  } catch (err) { next(err); }
});

