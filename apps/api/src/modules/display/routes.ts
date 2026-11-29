import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { randomUUID } from 'crypto';
import { resolveStoreId } from '../../lib/db.js';

export const displayRoutes = Router();
displayRoutes.use(requireAuth);

// GET / — list display allocations
displayRoutes.get('/', requirePermission('inventory.view'), async (req, res, next) => {
  try {
    const { status } = req.query as Record<string, string>;
    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    const allocations = await prisma.displayAllocation.findMany({ where, orderBy: { createdAt: 'desc' } });
    for (const a of allocations as any[]) {
      if (a.variantId) {
        a.variant = await prisma.productVariant.findUnique({ where: { id: a.variantId }, include: { size: true, colour: true, article: true } });
      }
      if (a.fromLocationId) {
        a.fromLocation = await prisma.location.findUnique({ where: { id: a.fromLocationId } });
      }
      if (a.displayLocationId) {
        a.displayLocation = await prisma.location.findUnique({ where: { id: a.displayLocationId } });
      }
    }
    res.json({ data: allocations });
  } catch (err) { next(err); }
});

// POST /allocate — move stock from storage to display
displayRoutes.post('/allocate', requirePermission('inventory.create'), async (req, res, next) => {
  try {
    const { storeId, variantId, fromLocationId, displayLocationId, quantity, notes } = req.body as {
      storeId?: string; variantId: string; fromLocationId: string; displayLocationId: string; quantity: number; notes?: string;
    };
    const qty = Number(quantity);
    if (!variantId || !fromLocationId || !displayLocationId || !Number.isInteger(qty) || qty <= 0) {
      throw new AppError('variantId, fromLocationId, displayLocationId and positive integer quantity are required', 400, 'VALIDATION_ERROR');
    }
    if (fromLocationId === displayLocationId) {
      throw new AppError('Source and display locations must be different', 400, 'VALIDATION_ERROR');
    }

    const [variant, fromLoc, dispLoc] = await Promise.all([
      prisma.productVariant.findUnique({ where: { id: variantId } }),
      prisma.location.findUnique({ where: { id: fromLocationId } }),
      prisma.location.findUnique({ where: { id: displayLocationId } }),
    ]);
    if (!variant) throw new AppError('Product variant not found', 400, 'INVALID_VARIANT');
    if (!fromLoc) throw new AppError('Source location not found', 400, 'INVALID_LOCATION');
    if (!dispLoc) throw new AppError('Display location not found', 400, 'INVALID_LOCATION');

    const bal = await prisma.stockBalance.findFirst({ where: { variantId, locationId: fromLocationId } });
    if (!bal || Number((bal as any).quantity) < qty) {
      throw new AppError('Insufficient stock at source location', 400, 'INSUFFICIENT_STOCK');
    }

    const resolvedStore = await resolveStoreId(storeId);
    const allocation = await prisma.displayAllocation.create({
      data: { id: randomUUID(), storeId: resolvedStore, variantId, fromLocationId, displayLocationId, quantity: qty, status: 'ACTIVE', notes, createdBy: req.user!.id },
    });

    // Deduct from storage
    await prisma.stockBalance.update({ where: { id: (bal as any).id }, data: { quantity: Number((bal as any).quantity) - qty } });
    await prisma.stockMovement.create({ data: { id: randomUUID(), storeId: resolvedStore, variantId, locationId: fromLocationId, type: 'DISPLAY_OUT', quantity: -qty, referenceId: allocation.id, referenceType: 'DISPLAY', actorId: req.user!.id } });

    // Add to display location
    const dispBal = await prisma.stockBalance.findFirst({ where: { variantId, locationId: displayLocationId } });
    if (dispBal) {
      await prisma.stockBalance.update({ where: { id: (dispBal as any).id }, data: { quantity: Number((dispBal as any).quantity) + qty } });
    } else {
      await prisma.stockBalance.create({ data: { id: randomUUID(), storeId: resolvedStore, variantId, locationId: displayLocationId, quantity: qty } });
    }
    await prisma.stockMovement.create({ data: { id: randomUUID(), storeId: resolvedStore, variantId, locationId: displayLocationId, type: 'DISPLAY_IN', quantity: qty, referenceId: allocation.id, referenceType: 'DISPLAY', actorId: req.user!.id } });

    res.status(201).json({ data: allocation });
  } catch (err) { next(err); }
});

// POST /:id/return — return display stock back to storage
displayRoutes.post('/:id/return', requirePermission('inventory.edit'), async (req, res, next) => {
  try {
    const { quantity } = req.body as { quantity?: number };
    const allocation = await prisma.displayAllocation.findUnique({ where: { id: req.params.id } });
    if (!allocation) throw new AppError('Allocation not found', 404, 'NOT_FOUND');
    if ((allocation as any).status !== 'ACTIVE') throw new AppError('Allocation is not active', 400, 'INVALID_STATE');

    const returnQty = quantity !== undefined ? Number(quantity) : Number((allocation as any).quantity);
    if (!Number.isInteger(returnQty) || returnQty <= 0 || returnQty > Number((allocation as any).quantity)) {
      throw new AppError(`Invalid return quantity: must be 1–${(allocation as any).quantity}`, 400, 'VALIDATION_ERROR');
    }

    // Check display balance before mutating
    const dispBal = await prisma.stockBalance.findFirst({ where: { variantId: (allocation as any).variantId, locationId: (allocation as any).displayLocationId } });
    if (!dispBal || Number((dispBal as any).quantity) < returnQty) {
      throw new AppError('Insufficient display stock to return', 400, 'INSUFFICIENT_STOCK');
    }

    await prisma.stockBalance.update({ where: { id: (dispBal as any).id }, data: { quantity: Number((dispBal as any).quantity) - returnQty } });

    const storBal = await prisma.stockBalance.findFirst({ where: { variantId: (allocation as any).variantId, locationId: (allocation as any).fromLocationId } });
    if (storBal) {
      await prisma.stockBalance.update({ where: { id: (storBal as any).id }, data: { quantity: Number((storBal as any).quantity) + returnQty } });
    } else {
      await prisma.stockBalance.create({ data: { id: randomUUID(), storeId: (allocation as any).storeId, variantId: (allocation as any).variantId, locationId: (allocation as any).fromLocationId, quantity: returnQty } });
    }

    await prisma.stockMovement.create({ data: { id: randomUUID(), storeId: (allocation as any).storeId, variantId: (allocation as any).variantId, locationId: (allocation as any).displayLocationId, type: 'DISPLAY_RETURN', quantity: -returnQty, referenceId: allocation.id, referenceType: 'DISPLAY', actorId: req.user!.id } });
    await prisma.stockMovement.create({ data: { id: randomUUID(), storeId: (allocation as any).storeId, variantId: (allocation as any).variantId, locationId: (allocation as any).fromLocationId, type: 'DISPLAY_RETURN_IN', quantity: returnQty, referenceId: allocation.id, referenceType: 'DISPLAY', actorId: req.user!.id } });
    await prisma.displayAllocation.update({ where: { id: req.params.id }, data: { status: 'RETURNED', returnedQty: returnQty } });

    res.json({ data: { returned: true, quantity: returnQty } });
  } catch (err) { next(err); }
});



