import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { prisma } from '../../lib/prisma.js';
import { getPGlite, withTransaction } from '../../lib/db.js';
import { AppError } from '../../middleware/errorHandler.js';
import { randomUUID } from 'crypto';

export const purchaseRoutes = Router();
purchaseRoutes.use(authenticate);

// ─── StockService ─────────────────────────────────────────────────────────────
async function adjustStock(params: {
  storeId: string; variantId: string; locationId?: string;
  delta: number; type: string; referenceType: string; referenceId: string;
  note?: string; actorId?: string;
}) {
  // Create movement (append-only)
  await prisma.stockMovement.create({
    data: {
      storeId: params.storeId, variantId: params.variantId, locationId: params.locationId,
      type: params.type, quantity: params.delta,
      referenceType: params.referenceType, referenceId: params.referenceId,
      note: params.note, actorId: params.actorId,
    },
  });
  // Upsert balance
  const existing = await prisma.stockBalance.findFirst({
    where: { storeId: params.storeId, variantId: params.variantId, locationId: params.locationId || null },
  } as any);
  if (existing) {
    await prisma.stockBalance.update({
      where: { id: (existing as any).id },
      data: { quantity: (existing as any).quantity + params.delta },
    } as any);
  } else {
    await prisma.stockBalance.create({
      data: { storeId: params.storeId, variantId: params.variantId, locationId: params.locationId, quantity: params.delta },
    });
  }
}

// ─── PostingService ───────────────────────────────────────────────────────────
async function postPurchaseJournal(purchase: any, storeId: string) {
  const entry = await prisma.journalEntry.create({
    data: { storeId, referenceType: 'PURCHASE', referenceId: purchase.id, description: `Purchase ${purchase.documentNumber || purchase.billNumber}`, isPosted: true },
  });
  const total = Number(purchase.totalAmount);
  const taxAmt = Number(purchase.taxAmount);
  const netCost = total - taxAmt;
  // Dr: Stock (net cost), Dr: Input GST (tax), Cr: Vendor (total)
  await prisma.journalLine.create({ data: { journalEntryId: (entry as any).id, accountCode: '1300', accountName: 'Stock / Inventory', debit: netCost, credit: 0 } });
  if (taxAmt > 0) {
    await prisma.journalLine.create({ data: { journalEntryId: (entry as any).id, accountCode: '2110', accountName: 'Input GST', debit: taxAmt, credit: 0 } });
  }
  await prisma.journalLine.create({ data: { journalEntryId: (entry as any).id, accountCode: '2010', accountName: 'Vendor Payable', debit: 0, credit: total } });
}

// ─── PURCHASE ROUTES ─────────────────────────────────────────────────────────
const PurchaseItemSchema = z.object({
  variantId: z.string().min(1).optional(),
  articleId: z.string().min(1).optional(),
  sizeName: z.string().min(1).optional(),
  colourName: z.string().min(1).optional(),
  quantity: z.number().int().min(1),
  costPrice: z.number().min(0), mrp: z.number().min(0), sellingPrice: z.number().min(0),
  taxRate: z.number().min(0).default(0), discountAmount: z.number().min(0).default(0),
  rackLocationId: z.string().optional(),
}).refine((it) => Boolean(it.variantId) || Boolean(it.articleId && it.sizeName && it.colourName), {
  message: 'Each purchase item requires variantId or articleId + sizeName + colourName',
});

async function generateUniqueBarcode(db: any): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const candidate = `890${Math.floor(1000000000 + Math.random() * 9000000000)}`;
    const exists = await db.query(`SELECT id FROM "product_variants" WHERE barcode = $1 LIMIT 1`, [candidate]);
    if (exists.rows.length === 0) return candidate;
  }
  return `890${Date.now().toString().slice(-10)}`;
}

async function resolveOrCreateVariantId(item: z.infer<typeof PurchaseItemSchema>): Promise<string> {
  if (item.variantId) return item.variantId;
  const db = getPGlite();
  const article = await prisma.article.findUnique({ where: { id: item.articleId! } }) as any;
  if (!article) throw new AppError(`Article not found: ${item.articleId}`, 400, 'INVALID_ARTICLE');

  const sizeName = item.sizeName!.trim();
  const colourName = item.colourName!.trim();

  const sizeCodeNorm = sizeName.replace(/\s+/g, '').toUpperCase();
  let sizeRes = await db.query(
    `SELECT id, name FROM "sizes" WHERE LOWER(name) = LOWER($1) OR LOWER(code) = LOWER($2) LIMIT 1`,
    [sizeName, sizeCodeNorm]
  );
  let sizeId = (sizeRes.rows[0] as any)?.id;
  if (!sizeId) {
    sizeId = randomUUID();
    const seq = parseInt(sizeName.replace(/\D/g, ''), 10) || 99;
    await db.query(
      `INSERT INTO "sizes" ("id","code","name","sequence") VALUES ($1,$2,$3,$4) ON CONFLICT (code) DO NOTHING`,
      [sizeId, sizeCodeNorm, sizeName, seq]
    );
    const reSel = await db.query(`SELECT id FROM "sizes" WHERE LOWER(name) = LOWER($1) OR LOWER(code) = LOWER($2) LIMIT 1`, [sizeName, sizeCodeNorm]);
    sizeId = (reSel.rows[0] as any)?.id || sizeId;
  }

  const colCodeNorm = colourName.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 8) || 'STD';
  let colRes = await db.query(
    `SELECT id, name FROM "colours" WHERE LOWER(name) = LOWER($1) OR LOWER(code) = LOWER($2) LIMIT 1`,
    [colourName, colCodeNorm]
  );
  let colourId = (colRes.rows[0] as any)?.id;
  if (!colourId) {
    colourId = randomUUID();
    await db.query(
      `INSERT INTO "colours" ("id","code","name") VALUES ($1,$2,$3) ON CONFLICT (code) DO NOTHING`,
      [colourId, colCodeNorm, colourName]
    );
    const reSel = await db.query(`SELECT id FROM "colours" WHERE LOWER(name) = LOWER($1) OR LOWER(code) = LOWER($2) LIMIT 1`, [colourName, colCodeNorm]);
    colourId = (reSel.rows[0] as any)?.id || colourId;
  }

  const existingVar = await db.query(
    `SELECT id FROM "product_variants" WHERE article_id = $1 AND size_id = $2 AND colour_id = $3 LIMIT 1`,
    [item.articleId, sizeId, colourId]
  );
  if (existingVar.rows[0]) {
    return (existingVar.rows[0] as any).id;
  }

  const artCode = String(article.code || article.name || 'ART').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6);
  const colCode = colourName.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 3) || 'STD';
  const sizeCode = sizeName.replace(/[^A-Z0-9]/gi, '').toUpperCase() || 'SZ';
  let sku = `${artCode}-${colCode}-${sizeCode}`;
  const skuCheck = await db.query(`SELECT id FROM "product_variants" WHERE sku = $1 LIMIT 1`, [sku]);
  if (skuCheck.rows.length > 0) {
    sku = `${sku}-${Date.now().toString().slice(-4)}`;
  }

  const barcode = await generateUniqueBarcode(db);
  const variantId = randomUUID();
  await db.query(
    `INSERT INTO "product_variants" ("id","article_id","size_id","colour_id","sku","barcode","cost_price","mrp","selling_price","is_active","created_at","updated_at")
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
    [variantId, item.articleId, sizeId, colourId, sku, barcode, item.costPrice, item.mrp, item.sellingPrice || item.mrp]
  );
  return variantId;
}

const CreatePurchaseSchema = z.object({
  vendorId: z.string().min(1), billDate: z.string().min(1),
  billNumber: z.string().optional(), class: z.enum(['CLASS_A', 'CLASS_B']).default('CLASS_A'),
  freight: z.number().min(0).default(0), packaging: z.number().min(0).default(0), otherExpenses: z.number().min(0).default(0),
  discountAmount: z.number().min(0).default(0), landedCostMethod: z.enum(['VALUE', 'QUANTITY', 'EQUAL']).default('VALUE'),
  notes: z.string().optional(),
  items: z.array(PurchaseItemSchema).min(1, 'At least one purchase item is required'),
});

// List purchases
purchaseRoutes.get('/', requirePermission('purchases.view'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { page = 1, limit = 50, status, vendorId, class: cls } = req.query as any;
    const where: any = {};
    if (req.user?.storeId) where.storeId = req.user.storeId;
    if (status) where.status = status;
    if (vendorId) where.vendorId = vendorId;
    if (cls) where.class = cls;
    const skip = (Math.max(1, +page) - 1) * Math.min(100, +limit);
    const [items, total] = await Promise.all([
      prisma.purchase.findMany({ where, skip, take: +limit, orderBy: { createdAt: 'desc' } }),
      prisma.purchase.count({ where }),
    ]);
    for (const p of items as any[]) {
      if (p.vendorId && !p.vendor) {
        p.vendor = await prisma.vendor.findUnique({ where: { id: p.vendorId } });
      }
    }
    return res.json({ data: items, meta: { total, page: +page, limit: +limit, totalPages: Math.ceil(total / +limit) } });
  } catch (err) { next(err); }
});

async function ensurePurchaseOrdersTable(db: any) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS "purchase_orders" (
      "id" TEXT PRIMARY KEY,
      "store_id" TEXT NOT NULL,
      "vendor_id" TEXT NOT NULL,
      "po_number" TEXT NOT NULL,
      "expected_date" TEXT,
      "status" TEXT NOT NULL DEFAULT 'ORDERED',
      "subtotal" NUMERIC(14,2) NOT NULL DEFAULT 0,
      "tax_amount" NUMERIC(14,2) NOT NULL DEFAULT 0,
      "total_amount" NUMERIC(14,2) NOT NULL DEFAULT 0,
      "items" JSONB NOT NULL DEFAULT '[]'::jsonb,
      "notes" TEXT,
      "actor_id" TEXT,
      "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updated_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

// Purchase Orders
purchaseRoutes.get('/orders', requirePermission('purchases.view'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { getPGlite } = await import('../../lib/db.js');
    const db = getPGlite();
    await ensurePurchaseOrdersTable(db);
    const r = await db.query(
      `SELECT po.*, v.name as vendor_name FROM "purchase_orders" po LEFT JOIN "vendors" v ON v.id = po.vendor_id ORDER BY po.created_at DESC LIMIT 50`
    );
    return res.json({ data: r.rows });
  } catch (err) { next(err); }
});

purchaseRoutes.post('/orders', requirePermission('purchases.create'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { vendorId, expectedDate, items, notes } = req.body as any;
    if (!vendorId || !Array.isArray(items) || items.length === 0) {
      throw new AppError('vendorId and items are required', 400, 'VALIDATION_ERROR');
    }
    const { getPGlite } = await import('../../lib/db.js');
    const db = getPGlite();
    await ensurePurchaseOrdersTable(db);
    const subtotal = items.reduce((s: number, it: any) => s + Number(it.quantity || 0) * Number(it.costPrice || 0), 0);
    const taxAmount = items.reduce((s: number, it: any) => s + Number(it.quantity || 0) * Number(it.costPrice || 0) * (Number(it.taxRate || 12) / 100), 0);
    const totalAmount = subtotal + taxAmount;
    const id = randomUUID();
    const poNumber = `PO-${new Date().getFullYear().toString().slice(-2)}-${Date.now().toString().slice(-5)}`;
    const r = await db.query(
      `INSERT INTO "purchase_orders" ("id","store_id","vendor_id","po_number","expected_date","status","subtotal","tax_amount","total_amount","items","notes","actor_id")
       VALUES ($1,$2,$3,$4,$5,'ORDERED',$6,$7,$8,$9::jsonb,$10,$11) RETURNING *`,
      [id, req.user!.storeId || 'default', vendorId, poNumber, expectedDate || null, subtotal, taxAmount, totalAmount, JSON.stringify(items), notes || null, req.user!.id]
    );
    return res.status(201).json({ data: r.rows[0] });
  } catch (err) { next(err); }
});

// Get purchase detail
purchaseRoutes.get('/:id', requirePermission('purchases.view'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const purchase = await prisma.purchase.findUnique({ where: { id: req.params.id } });
    if (!purchase) throw new AppError('Purchase not found.', 404, 'NOT_FOUND');
    const items = await prisma.purchaseItem.findMany({ where: { purchaseId: req.params.id } });
    const vendor = (purchase as any).vendorId ? await prisma.vendor.findUnique({ where: { id: (purchase as any).vendorId } }) : null;
    // Enrich items with variant info
    for (const item of items as any[]) {
      const variant = await prisma.productVariant.findUnique({ where: { id: item.variantId }, include: { size: true, colour: true, article: true } });
      item.variant = variant;
    }
    return res.json({ data: { ...purchase, vendor, items } });
  } catch (err) { next(err); }
});

async function validatePurchaseRefs(vendorId: string, items: { variantId: string; rackLocationId?: string }[]) {
  const vendor = await prisma.vendor.findUnique({ where: { id: vendorId } });
  if (!vendor) throw new AppError(`Vendor not found: ${vendorId}`, 400, 'INVALID_VENDOR');
  for (const item of items) {
    const v = await prisma.productVariant.findUnique({ where: { id: item.variantId } });
    if (!v) throw new AppError(`Product variant not found: ${item.variantId}`, 400, 'INVALID_VARIANT');
    if (item.rackLocationId) {
      const loc = await prisma.location.findUnique({ where: { id: item.rackLocationId } });
      if (!loc) throw new AppError(`Location not found: ${item.rackLocationId}`, 400, 'INVALID_LOCATION');
    }
  }
}

// Create draft purchase
purchaseRoutes.post('/', requirePermission('purchases.create'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const body = CreatePurchaseSchema.parse(req.body);
    const store = await prisma.store.findFirst({ where: { isActive: true } });
    if (!store) throw new AppError('No active store found.', 400, 'NO_STORE');

    const resolvedItems = [];
    for (const item of body.items) {
      resolvedItems.push({
        ...item,
        variantId: await resolveOrCreateVariantId(item),
      });
    }

    await validatePurchaseRefs(body.vendorId, resolvedItems);

    // Calculate totals
    let subtotal = 0, taxAmount = 0;
    const itemsWithTax = resolvedItems.map(item => {
      const lineSubtotal = item.quantity * item.costPrice;
      const lineTax = body.class === 'CLASS_A' ? lineSubtotal * (item.taxRate / 100) : 0;
      const lineTaxAmt = Math.round(lineTax * 100) / 100;
      subtotal += lineSubtotal;
      taxAmount += lineTaxAmt;
      return { ...item, taxAmount: lineTaxAmt };
    });

    const expenses = body.freight + body.packaging + body.otherExpenses;
    const totalAmount = Math.max(0, subtotal + taxAmount + expenses - body.discountAmount);

    const purchase = await prisma.purchase.create({
      data: {
        storeId: (store as any).id, vendorId: body.vendorId,
        billDate: new Date(body.billDate), billNumber: body.billNumber,
        class: body.class, status: 'DRAFT',
        subtotal, taxAmount, freight: body.freight, packaging: body.packaging,
        otherExpenses: body.otherExpenses, discountAmount: body.discountAmount,
        totalAmount, landedCostMethod: body.landedCostMethod, notes: body.notes,
      },
    });

    // Create items
    for (const item of itemsWithTax) {
      await prisma.purchaseItem.create({
        data: {
          purchaseId: (purchase as any).id,
          variantId: item.variantId, quantity: item.quantity,
          costPrice: item.costPrice, mrp: item.mrp, sellingPrice: item.sellingPrice,
          taxRate: item.taxRate, taxAmount: item.taxAmount, discountAmount: item.discountAmount,
          rackLocationId: item.rackLocationId,
        },
      });
    }

    await prisma.auditLog.create({ data: { entity: 'Purchase', entityId: (purchase as any).id, action: 'CREATE_DRAFT', actorId: req.user!.id, afterState: { total: totalAmount } } });
    return res.status(201).json({ data: purchase });
  } catch (err) { next(err); }
});

// Update draft purchase
purchaseRoutes.put('/:id', requirePermission('purchases.edit'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await prisma.purchase.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new AppError('Purchase not found.', 404, 'NOT_FOUND');
    if ((existing as any).status !== 'DRAFT') throw new AppError('Only DRAFT purchases can be edited.', 400, 'NOT_DRAFT');

    const body = CreatePurchaseSchema.partial().parse(req.body);
    const effectiveVendorId = body.vendorId ?? (existing as any).vendorId;
    const effectiveClass = body.class ?? (existing as any).class ?? 'CLASS_A';
    let resolvedItems: any[] | undefined;
    if (body.items) {
      resolvedItems = [];
      for (const item of body.items) {
        resolvedItems.push({
          ...item,
          variantId: await resolveOrCreateVariantId(item),
        });
      }
    }

    if (body.vendorId || resolvedItems) {
      await validatePurchaseRefs(effectiveVendorId, resolvedItems || []);
    }

    const freight = body.freight ?? Number((existing as any).freight ?? 0);
    const packaging = body.packaging ?? Number((existing as any).packaging ?? 0);
    const otherExpenses = body.otherExpenses ?? Number((existing as any).otherExpenses ?? 0);
    const discountAmount = body.discountAmount ?? Number((existing as any).discountAmount ?? 0);

    let subtotal = Number((existing as any).subtotal ?? 0);
    let taxAmount = Number((existing as any).taxAmount ?? 0);

    if (resolvedItems !== undefined) {
      await prisma.purchaseItem.deleteMany({ where: { purchaseId: req.params.id } });
      subtotal = 0;
      taxAmount = 0;
      for (const item of resolvedItems) {
        const lineTaxAmt = effectiveClass === 'CLASS_A'
          ? Math.round(item.quantity * item.costPrice * (item.taxRate / 100) * 100) / 100
          : 0;
        subtotal += item.quantity * item.costPrice;
        taxAmount += lineTaxAmt;
        await prisma.purchaseItem.create({
          data: { purchaseId: req.params.id, variantId: item.variantId, quantity: item.quantity, costPrice: item.costPrice, mrp: item.mrp, sellingPrice: item.sellingPrice, taxRate: item.taxRate, taxAmount: lineTaxAmt, discountAmount: item.discountAmount, rackLocationId: item.rackLocationId },
        });
      }
    }

    const totalAmount = Math.max(0, subtotal + taxAmount + freight + packaging + otherExpenses - discountAmount);
    const updated = await prisma.purchase.update({
      where: { id: req.params.id },
      data: {
        vendorId: effectiveVendorId,
        billDate: body.billDate ? new Date(body.billDate) : undefined,
        billNumber: body.billNumber,
        class: effectiveClass,
        landedCostMethod: body.landedCostMethod,
        notes: body.notes,
        freight,
        packaging,
        otherExpenses,
        discountAmount,
        subtotal,
        taxAmount,
        totalAmount,
      },
    } as any);
    return res.json({ data: updated });
  } catch (err) { next(err); }
});

// Finalise purchase (transaction: stock, barcodes, vendor payable, journal)
purchaseRoutes.post('/:id/finalise', requirePermission('purchases.approve'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const purchase = await prisma.purchase.findUnique({ where: { id: req.params.id } });
    if (!purchase) throw new AppError('Purchase not found.', 404, 'NOT_FOUND');
    if ((purchase as any).status !== 'DRAFT') throw new AppError('Purchase is not in DRAFT status.', 400, 'NOT_DRAFT');

    const items = await prisma.purchaseItem.findMany({ where: { purchaseId: req.params.id } });

    // Generate doc number
    const docSeries = await prisma.documentSeries.findFirst({ where: { type: 'PURCHASE_BILL', storeId: (purchase as any).storeId } } as any);
    const docNumber = docSeries ? `${(docSeries as any).prefix}${(docSeries as any).currentNumber}` : `PUR-${Date.now()}`;
    if (docSeries) {
      await prisma.documentSeries.update({ where: { id: (docSeries as any).id }, data: { currentNumber: (docSeries as any).currentNumber + 1 } } as any);
    }

    // 1. Move stock (resolve default rack location if item has none)
    let defaultLocId: string | undefined;
    const defLoc = await prisma.location.findFirst({ where: { storeId: (purchase as any).storeId, type: 'RACK' } } as any)
      || await prisma.location.findFirst({ where: { storeId: (purchase as any).storeId } } as any);
    if (defLoc) defaultLocId = (defLoc as any).id;

    for (const item of items as any[]) {
      if (item.quantity > 0) {
        await adjustStock({
          storeId: (purchase as any).storeId, variantId: item.variantId,
          locationId: item.rackLocationId || defaultLocId, delta: item.quantity,
          type: 'PURCHASE', referenceType: 'Purchase', referenceId: (purchase as any).id,
          actorId: req.user!.id,
        });
      }
    }

    // 2. Vendor payable (update balance)
    const total = Number((purchase as any).totalAmount);
    const vendor = await prisma.vendor.findUnique({ where: { id: (purchase as any).vendorId } });
    if (vendor) {
      const newBalance = Number((vendor as any).balance ?? (vendor as any).outstandingBalance ?? 0) + total;
      await prisma.vendor.update({ where: { id: (purchase as any).vendorId }, data: { balance: newBalance } } as any);
    }

    // 3. Post journal
    const updatedPurchase = await prisma.purchase.update({
      where: { id: req.params.id },
      data: { status: 'FINALISED', documentNumber: docNumber, finalisedAt: new Date(), finalisedBy: req.user!.id },
    } as any);
    await postPurchaseJournal(updatedPurchase, (purchase as any).storeId);

    // 4. Ensure every purchased variant has a unique persistent barcode (reuse if present) and queue labels
    const db = getPGlite();
    const generatedVariants: { variantId: string; sku: string; barcode: string; quantity: number }[] = [];
    for (const item of items as any[]) {
      if (item.quantity > 0) {
        const vRow = (await db.query(`SELECT id, sku, barcode FROM "product_variants" WHERE id = $1 LIMIT 1`, [item.variantId])).rows[0] as any;
        let barcode = String(vRow?.barcode || '').trim();
        if (!barcode) {
          barcode = await generateUniqueBarcode(db);
          await db.query(`UPDATE "product_variants" SET barcode = $1 WHERE id = $2`, [barcode, item.variantId]);
        }
        generatedVariants.push({ variantId: item.variantId, sku: vRow?.sku || '', barcode, quantity: item.quantity });
        await prisma.barcodeLabel.create({
          data: { variantId: item.variantId, storeId: (purchase as any).storeId, quantity: item.quantity, status: 'PENDING', referenceType: 'Purchase', referenceId: (purchase as any).id },
        });
      }
    }

    await prisma.auditLog.create({ data: { entity: 'Purchase', entityId: req.params.id, action: 'FINALISE', actorId: req.user!.id, afterState: { documentNumber: docNumber, total } } });
    return res.json({ data: { ...updatedPurchase, variants: generatedVariants, message: 'Purchase finalised successfully.' } });
  } catch (err) { next(err); }
});

// Purchase return
purchaseRoutes.post('/:id/return', requirePermission('purchases.create'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const original = await prisma.purchase.findUnique({ where: { id: req.params.id } });
    if (!original) throw new AppError('Purchase not found.', 404, 'NOT_FOUND');
    if ((original as any).status !== 'FINALISED') throw new AppError('Can only return FINALISED purchases.', 400, 'NOT_FINALISED');

    const { items, reason } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      throw new AppError('At least one return item is required', 400, 'VALIDATION_ERROR');
    }

    // Pre-validate all return lines and available stock BEFORE creating any return rows
    const preparedReturnLines: { variantId: string; qty: number; origItem: any; targetLocationId: string | null }[] = [];
    for (const ri of items) {
      const qty = Number(ri.quantity || 0);
      if (!Number.isInteger(qty) || qty <= 0) {
        throw new AppError('Return quantity must be a positive integer', 400, 'VALIDATION_ERROR');
      }
      const origItem = await prisma.purchaseItem.findFirst({ where: { purchaseId: req.params.id, variantId: ri.variantId } } as any);
      if (!origItem) {
        throw new AppError(`Variant ${ri.variantId} was not in original purchase`, 400, 'INVALID_VARIANT');
      }
      if (qty > Number((origItem as any).quantity)) {
        throw new AppError(`Return quantity (${qty}) exceeds purchased quantity (${(origItem as any).quantity})`, 400, 'VALIDATION_ERROR');
      }
      const origMovement = await prisma.stockMovement.findFirst({ where: { referenceType: 'Purchase', referenceId: req.params.id, variantId: ri.variantId } } as any);
      const targetLocationId = ri.locationId || (origItem as any).rackLocationId || (origMovement as any)?.locationId || null;
      const bal = await prisma.stockBalance.findFirst({ where: { storeId: (original as any).storeId, variantId: ri.variantId, locationId: targetLocationId } } as any);
      const avail = Number((bal as any)?.quantity || 0);
      if (avail < qty) {
        throw new AppError(`Insufficient stock (${avail}) at location to return ${qty} unit(s)`, 400, 'INSUFFICIENT_STOCK');
      }
      preparedReturnLines.push({ variantId: ri.variantId, qty, origItem, targetLocationId });
    }

    // Create return purchase
    const returnPurchase = await prisma.purchase.create({
      data: { storeId: (original as any).storeId, vendorId: (original as any).vendorId, billDate: new Date(), class: (original as any).class, status: 'RETURNED', notes: `Return of ${(original as any).documentNumber || (original as any).billNumber || req.params.id}. Reason: ${reason || 'Purchase return'}`, totalAmount: 0 },
    });

    let returnTotal = 0;
    for (const line of preparedReturnLines) {
      const lineTotal = line.qty * Number((line.origItem as any).costPrice);
      returnTotal += lineTotal;
      await prisma.purchaseItem.create({ data: { purchaseId: (returnPurchase as any).id, variantId: line.variantId, quantity: line.qty, costPrice: (line.origItem as any).costPrice, mrp: (line.origItem as any).mrp, sellingPrice: (line.origItem as any).sellingPrice } } as any);
      // Reverse stock at the original inward location
      await adjustStock({ storeId: (original as any).storeId, variantId: line.variantId, locationId: line.targetLocationId || undefined, delta: -line.qty, type: 'RETURN_OUT', referenceType: 'PurchaseReturn', referenceId: (returnPurchase as any).id, actorId: req.user!.id });
    }
    // Update totals and vendor balance
    await prisma.purchase.update({ where: { id: (returnPurchase as any).id }, data: { totalAmount: returnTotal } } as any);
    const vendor = await prisma.vendor.findUnique({ where: { id: (original as any).vendorId } });
    if (vendor) {
      const curBal = Number((vendor as any).balance ?? (vendor as any).outstandingBalance ?? 0);
      await prisma.vendor.update({ where: { id: (original as any).vendorId }, data: { balance: Math.max(0, curBal - returnTotal) } } as any);
    }

    await prisma.auditLog.create({ data: { entity: 'Purchase', entityId: (returnPurchase as any).id, action: 'RETURN', actorId: req.user!.id, afterState: { originalId: req.params.id, total: returnTotal } } });
    const finalReturn = await prisma.purchase.findUnique({ where: { id: (returnPurchase as any).id } });
    return res.status(201).json({ data: finalReturn });
  } catch (err) { next(err); }
});

// Stock balance check
purchaseRoutes.get('/stock/check', requirePermission('inventory.view'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const storeId = req.user!.storeId;
    const balances = await prisma.stockBalance.findMany({ where: { storeId } });
    // Consistency check: sum of movements should equal balance
    const issues = [];
    for (const bal of balances as any[]) {
      const movements = await prisma.stockMovement.findMany({ where: { storeId, variantId: bal.variantId, locationId: bal.locationId || null } } as any);
      const sumMvt = (movements as any[]).reduce((s, m) => s + Number(m.quantity), 0);
      if (Math.abs(sumMvt - bal.quantity) > 0.001) {
        issues.push({ variantId: bal.variantId, balance: bal.quantity, sumMovements: sumMvt });
      }
    }
    return res.json({ data: { consistent: issues.length === 0, issues } });
  } catch (err) { next(err); }
});

// Class A / Class B Purchase Classification Register
purchaseRoutes.get('/classification/list', requirePermission('purchases.view'), async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const db = getPGlite();
    const r = await db.query(
      `SELECT p.id, p.document_number, p.bill_number, p.bill_date, p.class, p.tax_amount, p.total_amount, p.status, v.name as vendor_name
       FROM "purchases" p
       LEFT JOIN "vendors" v ON v.id = p.vendor_id
       ORDER BY p.bill_date DESC, p.created_at DESC LIMIT 300`
    );
    return res.json({ data: r.rows });
  } catch (err) { next(err); }
});

purchaseRoutes.post('/:id/reclassify', requirePermission('purchases.approve'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { purchaseClass, reason } = req.body as { purchaseClass: string; reason?: string };
    const nextClass = String(purchaseClass || '').toUpperCase();
    if (!['CLASS_A', 'CLASS_B'].includes(nextClass)) {
      throw new AppError("purchaseClass must be 'CLASS_A' or 'CLASS_B'", 400, 'VALIDATION_ERROR');
    }
    if (!reason?.trim()) {
      throw new AppError('Reason is required for Class A/B reclassification', 400, 'VALIDATION_ERROR');
    }
    const existing = await prisma.purchase.findUnique({ where: { id: req.params.id } }) as any;
    if (!existing) throw new AppError('Purchase not found', 404, 'NOT_FOUND');

    const updated = await withTransaction(async (tx) => {
      await tx.query(`UPDATE "purchases" SET class = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`, [
        nextClass,
        req.params.id,
      ]);
      await tx.query(
        `UPDATE "gst_transactions" SET purchase_class = $1 WHERE reference_id = $2 AND reference_type = 'PURCHASE'`,
        [nextClass, req.params.id]
      );
      await tx.query(
        `INSERT INTO "audit_logs" ("id","entity","entity_id","action","user_id","before_state","after_state","created_at")
         VALUES ($1,'Purchase',$2,'RECLASSIFY',$3,$4::jsonb,$5::jsonb,CURRENT_TIMESTAMP)`,
        [
          randomUUID(),
          req.params.id,
          req.user!.id,
          JSON.stringify({ class: existing.class }),
          JSON.stringify({ class: nextClass, reason: reason.trim() }),
        ]
      );
      const r = await tx.query(`SELECT * FROM "purchases" WHERE id = $1`, [req.params.id]);
      return r.rows[0];
    });
    return res.json({ data: updated });
  } catch (err) { next(err); }
});

