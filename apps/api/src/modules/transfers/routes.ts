import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { randomUUID } from 'crypto';
import { resolveStoreId, withTransaction } from '../../lib/db.js';

export const transferRoutes = Router();
transferRoutes.use(requireAuth);

transferRoutes.get('/', requirePermission('inventory.view'), async (req, res, next) => {
  try {
    const { status } = req.query as Record<string, string>;
    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    const transfers = await prisma.stockTransfer.findMany({ where, orderBy: { createdAt: 'desc' } });
    for (const t of transfers as any[]) {
      const items = await prisma.stockTransferItem.findMany({ where: { transferId: t.id } });
      t.totalQuantity = (items as any[]).reduce((s, it) => s + Number(it.requestedQty || 0), 0);
      if (t.fromLocationId) t.fromLocation = await prisma.location.findUnique({ where: { id: t.fromLocationId } });
      if (t.toLocationId) t.toLocation = await prisma.location.findUnique({ where: { id: t.toLocationId } });
    }
    res.json({ data: transfers });
  } catch (err) { next(err); }
});

transferRoutes.post('/', requirePermission('inventory.create'), async (req, res, next) => {
  try {
    const { fromStoreId, toStoreId, fromLocationId, toLocationId, items, notes } = req.body as {
      fromStoreId?: string; toStoreId?: string; fromLocationId?: string; toLocationId?: string;
      items: { variantId: string; quantity: number }[]; notes?: string;
    };
    const resolvedFromStore = fromStoreId || await resolveStoreId(req.user?.storeId);
    const resolvedToStore = toStoreId || resolvedFromStore;
    if (!resolvedFromStore || !resolvedToStore || !items?.length) {
      throw new AppError('fromStoreId, toStoreId and items are required', 400, 'VALIDATION_ERROR');
    }
    if (fromLocationId && toLocationId && fromLocationId === toLocationId) {
      throw new AppError('Source and destination locations must be different', 400, 'VALIDATION_ERROR');
    }

    if (fromLocationId) {
      const loc = await prisma.location.findUnique({ where: { id: fromLocationId } });
      if (!loc) throw new AppError('Source location not found', 400, 'INVALID_LOCATION');
    }
    if (toLocationId) {
      const loc = await prisma.location.findUnique({ where: { id: toLocationId } });
      if (!loc) throw new AppError('Destination location not found', 400, 'INVALID_LOCATION');
    }
    for (const item of items) {
      const qty = Number(item.quantity);
      if (!item.variantId || !Number.isInteger(qty) || qty <= 0) {
        throw new AppError('Each transfer item requires variantId and positive integer quantity', 400, 'VALIDATION_ERROR');
      }
      const v = await prisma.productVariant.findUnique({ where: { id: item.variantId } });
      if (!v) throw new AppError(`Product variant not found: ${item.variantId}`, 400, 'INVALID_VARIANT');
    }

    const transfer = await prisma.stockTransfer.create({
      data: { id: randomUUID(), fromStoreId: resolvedFromStore, toStoreId: resolvedToStore, fromLocationId, toLocationId, status: 'REQUESTED', requestedBy: req.user!.id, notes },
    });

    for (const item of items) {
      await prisma.stockTransferItem.create({ data: { id: randomUUID(), transferId: transfer.id, variantId: item.variantId, requestedQty: Number(item.quantity) } });
    }

    res.status(201).json({ data: transfer });
  } catch (err) { next(err); }
});

transferRoutes.get('/:id', requirePermission('inventory.view'), async (req, res, next) => {
  try {
    const transfer = await prisma.stockTransfer.findUnique({ where: { id: req.params.id } });
    if (!transfer) throw new AppError('Transfer not found', 404, 'NOT_FOUND');
    const items = await prisma.stockTransferItem.findMany({ where: { transferId: req.params.id } });
    for (const it of items as any[]) {
      it.variant = await prisma.productVariant.findUnique({ where: { id: it.variantId }, include: { size: true, colour: true, article: true } });
    }
    res.json({ data: { ...transfer, items } });
  } catch (err) { next(err); }
});

transferRoutes.post('/:id/dispatch', requirePermission('inventory.edit'), async (req, res, next) => {
  try {
    await withTransaction(async (tx) => {
      const trRes = await tx.query(`SELECT * FROM "stock_transfers" WHERE id = $1 FOR UPDATE`, [req.params.id]);
      const transfer = trRes.rows[0] as any;
      if (!transfer) throw new AppError('Transfer not found', 404, 'NOT_FOUND');
      if (transfer.status !== 'REQUESTED') throw new AppError('Transfer is not in REQUESTED state', 400, 'INVALID_STATE');

      const itemsRes = await tx.query(`SELECT * FROM "stock_transfer_items" WHERE transfer_id = $1`, [req.params.id]);
      const items = itemsRes.rows as any[];

      for (const item of items) {
        const qty = Number(item.requested_qty || 0);
        const balRes = transfer.from_location_id
          ? await tx.query(`SELECT * FROM "stock_balances" WHERE variant_id = $1 AND location_id = $2 FOR UPDATE`, [item.variant_id, transfer.from_location_id])
          : await tx.query(`SELECT * FROM "stock_balances" WHERE variant_id = $1 ORDER BY quantity DESC LIMIT 1 FOR UPDATE`, [item.variant_id]);
        const bal = balRes.rows[0] as any;
        const avail = Number(bal?.quantity || 0);
        if (avail < qty) {
          throw new AppError(`Insufficient stock (${avail}) at source location for transfer (${qty})`, 400, 'INSUFFICIENT_STOCK');
        }
        await tx.query(`UPDATE "stock_balances" SET quantity = quantity - $1 WHERE id = $2`, [qty, bal.id]);
        await tx.query(
          `INSERT INTO "stock_movements" ("id","store_id","variant_id","location_id","type","quantity","reference_id","reference_type","actor_id","created_at")
           VALUES ($1,$2,$3,$4,'TRANSFER_OUT',$5,$6,'TRANSFER',$7,CURRENT_TIMESTAMP)`,
          [randomUUID(), transfer.from_store_id, item.variant_id, transfer.from_location_id || bal.location_id || transfer.from_store_id, -qty, transfer.id, req.user!.id]
        );
        await tx.query(`UPDATE "stock_transfer_items" SET dispatched_qty = $1 WHERE id = $2`, [qty, item.id]);
      }

      await tx.query(
        `UPDATE "stock_transfers" SET status = 'IN_TRANSIT', dispatched_by = $1, dispatched_at = CURRENT_TIMESTAMP WHERE id = $2`,
        [req.user!.id, req.params.id]
      );
    });
    res.json({ data: { dispatched: true } });
  } catch (err) { next(err); }
});

transferRoutes.post('/:id/receive', requirePermission('inventory.edit'), async (req, res, next) => {
  try {
    await withTransaction(async (tx) => {
      const trRes = await tx.query(`SELECT * FROM "stock_transfers" WHERE id = $1 FOR UPDATE`, [req.params.id]);
      const transfer = trRes.rows[0] as any;
      if (!transfer) throw new AppError('Transfer not found', 404, 'NOT_FOUND');
      if (transfer.status !== 'IN_TRANSIT' && transfer.status !== 'DISPATCHED') {
        throw new AppError('Transfer is not IN_TRANSIT', 400, 'INVALID_STATE');
      }

      const itemsRes = await tx.query(`SELECT * FROM "stock_transfer_items" WHERE transfer_id = $1`, [req.params.id]);
      const targetLocation = transfer.to_location_id || transfer.to_store_id;

      for (const item of itemsRes.rows as any[]) {
        const qty = Number(item.dispatched_qty || item.requested_qty || 0);
        const balRes = await tx.query(
          `SELECT * FROM "stock_balances" WHERE variant_id = $1 AND location_id = $2 FOR UPDATE`,
          [item.variant_id, targetLocation]
        );
        if (balRes.rows[0]) {
          await tx.query(`UPDATE "stock_balances" SET quantity = quantity + $1 WHERE id = $2`, [qty, (balRes.rows[0] as any).id]);
        } else {
          await tx.query(
            `INSERT INTO "stock_balances" ("id","store_id","variant_id","location_id","quantity") VALUES ($1,$2,$3,$4,$5)`,
            [randomUUID(), transfer.to_store_id, item.variant_id, targetLocation, qty]
          );
        }
        await tx.query(
          `INSERT INTO "stock_movements" ("id","store_id","variant_id","location_id","type","quantity","reference_id","reference_type","actor_id","created_at")
           VALUES ($1,$2,$3,$4,'TRANSFER_IN',$5,$6,'TRANSFER',$7,CURRENT_TIMESTAMP)`,
          [randomUUID(), transfer.to_store_id, item.variant_id, targetLocation, qty, transfer.id, req.user!.id]
        );
        await tx.query(`UPDATE "stock_transfer_items" SET received_qty = $1 WHERE id = $2`, [qty, item.id]);
      }

      await tx.query(
        `UPDATE "stock_transfers" SET status = 'RECEIVED', received_by = $1, received_at = CURRENT_TIMESTAMP WHERE id = $2`,
        [req.user!.id, req.params.id]
      );
    });
    res.json({ data: { received: true } });
  } catch (err) { next(err); }
});



