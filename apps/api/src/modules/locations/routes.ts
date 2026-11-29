import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';

export const locationRoutes = Router();
locationRoutes.use(authenticate);

// Get tree for a store
locationRoutes.get('/tree', requirePermission('locations.view'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const storeId = req.query.storeId as string || req.user!.storeId;
    const all = await prisma.location.findMany({ where: { storeId, isActive: true }, orderBy: { code: 'asc' } });
    // Build tree
    function buildTree(parentId: string | null): any[] {
      return (all as any[])
        .filter(n => n.parentId === parentId || (!n.parentId && parentId === null))
        .map(n => ({ ...n, children: buildTree(n.id) }));
    }
    return res.json({ data: buildTree(null) });
  } catch (err) { next(err); }
});

// Flat list
locationRoutes.get('/', requirePermission('locations.view'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const storeId = req.query.storeId as string || req.user!.storeId;
    const locations = await prisma.location.findMany({ where: { storeId }, orderBy: { code: 'asc' } });
    return res.json({ data: locations });
  } catch (err) { next(err); }
});

const HIERARCHY_ORDER: Record<string, number> = {
  FLOOR: 1,
  DEPARTMENT: 2,
  RACK: 3,
  SHELF: 4,
  POSITION: 5,
};

async function resolveStoreId(req: AuthRequest, provided?: string): Promise<string> {
  if (provided) return provided;
  if (req.user?.storeId) return req.user.storeId;
  const store = await prisma.store.findFirst({ where: { isActive: true } });
  if (!store) throw new AppError('No active store found', 400, 'NO_STORE');
  return (store as any).id;
}

async function validateParentChild(parentId: string | null | undefined, childType: string) {
  if (!parentId) return;
  const parent = await prisma.location.findUnique({ where: { id: parentId } });
  if (!parent) throw new AppError('Parent location not found', 404, 'NOT_FOUND');
  const pRank = HIERARCHY_ORDER[String((parent as any).type)] ?? 0;
  const cRank = HIERARCHY_ORDER[childType] ?? 0;
  if (cRank <= pRank) {
    throw new AppError(
      `Invalid hierarchy: ${childType} cannot be placed under ${(parent as any).type}`,
      400,
      'INVALID_HIERARCHY'
    );
  }
}

const LocationSchema = z.object({
  storeId: z.string().optional(),
  parentId: z.string().nullable().optional(),
  name: z.string().min(1),
  code: z.string().min(1),
  type: z.enum(['FLOOR', 'DEPARTMENT', 'RACK', 'SHELF', 'POSITION']),
  barcode: z.string().optional(),
});

locationRoutes.post('/', requirePermission('locations.create'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const body = LocationSchema.parse(req.body);
    const storeId = await resolveStoreId(req, body.storeId);
    const code = body.code.trim().toUpperCase();
    await validateParentChild(body.parentId, body.type);
    const dup = await prisma.location.findFirst({ where: { storeId, code } } as any);
    if (dup) throw new AppError(`Location code ${code} already exists in this store.`, 409, 'DUPLICATE_LOCATION');
    const loc = await prisma.location.create({ data: { ...body, storeId, code, name: body.name.trim() } });
    return res.status(201).json({ data: loc });
  } catch (err) { next(err); }
});

locationRoutes.put('/:id', requirePermission('locations.edit'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const body = LocationSchema.partial().parse(req.body);
    if (body.parentId !== undefined && body.parentId === req.params.id) {
      throw new AppError('Location cannot be its own parent', 400, 'INVALID_HIERARCHY');
    }
    if (body.parentId && body.type) {
      await validateParentChild(body.parentId, body.type);
    }
    const data: any = { ...body };
    if (data.code) data.code = data.code.trim().toUpperCase();
    if (data.name) data.name = data.name.trim();
    const loc = await prisma.location.update({ where: { id: req.params.id }, data } as any);
    return res.json({ data: loc });
  } catch (err) { next(err); }
});

locationRoutes.post('/:id/deactivate', requirePermission('locations.edit'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const children = await prisma.location.count({ where: { parentId: req.params.id, isActive: true } });
    if (children > 0) throw new AppError(`Cannot deactivate: ${children} active child location(s) exist.`, 400, 'HAS_CHILDREN');
    const loc = await prisma.location.update({ where: { id: req.params.id }, data: { isActive: false } } as any);
    return res.json({ data: loc });
  } catch (err) { next(err); }
});

locationRoutes.post('/:id/activate', requirePermission('locations.edit'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const loc = await prisma.location.update({ where: { id: req.params.id }, data: { isActive: true } } as any);
    return res.json({ data: loc });
  } catch (err) { next(err); }
});

// Bulk generate positions
const BulkGenerateSchema = z.object({
  parentId: z.string(), type: z.enum(['FLOOR', 'DEPARTMENT', 'RACK', 'SHELF', 'POSITION']),
  count: z.number().int().min(1).max(100), prefix: z.string().min(1),
  storeId: z.string().optional(),
});

locationRoutes.post('/bulk-generate', requirePermission('locations.create'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const body = BulkGenerateSchema.parse(req.body);
    const storeId = await resolveStoreId(req, body.storeId);
    await validateParentChild(body.parentId, body.type);
    const created = [];
    for (let i = 1; i <= body.count; i++) {
      const code = `${body.prefix.trim().toUpperCase()}-${String(i).padStart(2, '0')}`;
      const loc = await prisma.location.create({
        data: { storeId, parentId: body.parentId, name: code, code, type: body.type },
      });
      created.push(loc);
    }
    return res.status(201).json({ data: { created: created.length, locations: created } });
  } catch (err) { next(err); }
});

