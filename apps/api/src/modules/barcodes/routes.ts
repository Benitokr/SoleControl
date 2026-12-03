import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import bwipjs from 'bwip-js';
import PDFDocument from 'pdfkit';
import { authenticate, AuthRequest } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';

export const barcodeRoutes = Router();
barcodeRoutes.use(authenticate);

// List barcode labels queue
barcodeRoutes.get('/queue', requirePermission('barcodes.view'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { status, storeId } = req.query as any;
    const where: any = {};
    if (storeId) where.storeId = storeId;
    if (status) where.status = status;
    const labels = await prisma.barcodeLabel.findMany({ where, orderBy: { createdAt: 'desc' } });
    // Enrich with variant data
    for (const lbl of labels as any[]) {
      const variant = await prisma.productVariant.findUnique({ where: { id: lbl.variantId }, include: { size: true, colour: true, article: true } });
      lbl.variant = variant;
    }
    return res.json({ data: labels });
  } catch (err) { next(err); }
});

// Enqueue barcode labels
barcodeRoutes.post('/queue', requirePermission('barcodes.create'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const body = z.object({
      variantId: z.string().optional(),
      variantSku: z.string().optional(),
      copies: z.number().int().min(1).max(500).optional().default(1),
    }).parse(req.body);

    let variant = body.variantId
      ? await prisma.productVariant.findUnique({ where: { id: body.variantId } })
      : null;
    if (!variant && body.variantSku) {
      variant = await prisma.productVariant.findFirst({ where: { sku: body.variantSku } } as any);
    }

    if (!variant) {
      throw new AppError('Valid variantId or variantSku is required', 400, 'VALIDATION_ERROR');
    }

    const storeId = req.user!.storeId || (await prisma.store.findFirst({ where: { isActive: true } }))?.id;
    const created = await prisma.barcodeLabel.create({
      data: {
        storeId,
        variantId: (variant as any).id,
        quantity: body.copies,
        status: 'PENDING',
        referenceType: 'ManualQueue',
      },
    } as any);
    return res.status(201).json({ data: created });
  } catch (err) { next(err); }
});

// Mark labels as printed
barcodeRoutes.post('/queue/mark-printed', requirePermission('barcodes.edit'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { ids } = z.object({ ids: z.array(z.string()) }).parse(req.body);
    for (const id of ids) {
      await prisma.barcodeLabel.update({ where: { id }, data: { status: 'PRINTED' } } as any);
    }
    return res.json({ data: { updated: ids.length } });
  } catch (err) { next(err); }
});

// Search by barcode
barcodeRoutes.get('/scan/:barcode', requirePermission('barcodes.view'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const variant = await prisma.productVariant.findFirst({ where: { barcode: req.params.barcode }, include: { size: true, colour: true, article: true } } as any);
    if (!variant) throw new AppError('Barcode not found.', 404, 'NOT_FOUND');
    // Check stock
    const stock = await prisma.stockBalance.findMany({ where: { variantId: (variant as any).id, storeId: req.user!.storeId } } as any);
    const totalQty = (stock as any[]).reduce((s, b) => s + b.quantity, 0);
    return res.json({ data: { variant, stockQty: totalQty, stockBalances: stock } });
  } catch (err) { next(err); }
});

// Label templates
barcodeRoutes.get('/templates', requirePermission('barcodes.view'), async (_req, res, next) => {
  try {
    return res.json({ data: await prisma.labelTemplate.findMany({}) });
  } catch (err) { next(err); }
});

const TemplateSchema = z.object({
  name: z.string().min(1), widthMm: z.number().default(50), heightMm: z.number().default(25),
  fields: z.array(z.object({ key: z.string(), label: z.string(), visible: z.boolean().default(true), x: z.number().default(0), y: z.number().default(0), fontSize: z.number().default(10) })).default([]),
  isDefault: z.boolean().default(false),
});

barcodeRoutes.post('/templates', requirePermission('barcodes.create'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const body = TemplateSchema.parse(req.body);
    if (body.isDefault) {
      await prisma.labelTemplate.updateMany({ where: { isDefault: true }, data: { isDefault: false } } as any);
    }
    const template = await prisma.labelTemplate.create({ data: { name: body.name, widthMm: body.widthMm, heightMm: body.heightMm, fields: body.fields, isDefault: body.isDefault } });
    return res.status(201).json({ data: template });
  } catch (err) { next(err); }
});

barcodeRoutes.put('/templates/:id', requirePermission('barcodes.edit'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const body = TemplateSchema.partial().parse(req.body);
    if (body.isDefault) {
      await prisma.labelTemplate.updateMany({ where: { isDefault: true }, data: { isDefault: false } } as any);
    }
    const template = await prisma.labelTemplate.update({ where: { id: req.params.id }, data: body } as any);
    return res.json({ data: template });
  } catch (err) { next(err); }
});

// Generate print PDF preview (list of barcodes as JSON for frontend to render)
barcodeRoutes.post('/print', requirePermission('barcodes.create'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { labelIds, templateId } = z.object({ labelIds: z.array(z.string()), templateId: z.string().optional() }).parse(req.body);
    const template = templateId
      ? await prisma.labelTemplate.findUnique({ where: { id: templateId } })
      : await prisma.labelTemplate.findFirst({ where: { isDefault: true } } as any);

    const labels = [];
    for (const id of labelIds) {
      const lbl = await prisma.barcodeLabel.findUnique({ where: { id } });
      if (!lbl) continue;
      const variant = await prisma.productVariant.findUnique({ where: { id: (lbl as any).variantId }, include: { size: true, colour: true, article: true } });
      labels.push({ label: lbl, variant, quantity: (lbl as any).quantity });
    }

    // Mark as printed
    await Promise.all(labelIds.map(id => prisma.barcodeLabel.update({ where: { id }, data: { status: 'PRINTED' } } as any)));

    return res.json({ data: { template, labels, printJobId: `PJ-${Date.now()}` } });
  } catch (err) { next(err); }
});

// Generate downloadable Barcode Labels PDF (with real CODE128 barcodes + readable numbers)
barcodeRoutes.post('/print/pdf', requirePermission('barcodes.view'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const body = z.object({
      labelIds: z.array(z.string()).optional(),
      items: z.array(z.object({
        variantId: z.string().optional(),
        sku: z.string().optional(),
        barcode: z.string().optional(),
        articleName: z.string().optional(),
        sizeLabel: z.string().optional(),
        mrp: z.number().optional(),
        copies: z.number().int().min(1).max(200).optional().default(1),
      })).optional(),
    }).parse(req.body ?? {});

    type ResolvedLabel = {
      articleName: string;
      sku: string;
      barcode: string;
      sizeLabel: string;
      mrp: number;
    };

    const expanded: ResolvedLabel[] = [];

    if (body.labelIds && body.labelIds.length > 0) {
      for (const id of body.labelIds) {
        const lbl = await prisma.barcodeLabel.findUnique({ where: { id } }) as any;
        if (!lbl) continue;
        const variant = await prisma.productVariant.findUnique({
          where: { id: lbl.variantId },
          include: { size: true, colour: true, article: true },
        }) as any;
        if (!variant) continue;
        const qty = Math.min(Number(lbl.quantity || 1), 200);
        for (let i = 0; i < qty && expanded.length < 200; i++) {
          expanded.push({
            articleName: variant.article?.name || 'Footwear',
            sku: variant.sku || '',
            barcode: variant.barcode || variant.sku || '',
            sizeLabel: variant.size?.name || 'UK 8',
            mrp: Number(variant.mrp ?? variant.sellingPrice ?? 0),
          });
        }
      }
    } else if (body.items && body.items.length > 0) {
      for (const item of body.items) {
        let variant: any = null;
        if (item.variantId) {
          variant = await prisma.productVariant.findUnique({
            where: { id: item.variantId },
            include: { size: true, colour: true, article: true },
          });
        } else if (item.sku) {
          variant = await prisma.productVariant.findFirst({
            where: { sku: item.sku },
            include: { size: true, colour: true, article: true },
          } as any);
        }
        const resolved: ResolvedLabel = variant
          ? {
              articleName: variant.article?.name || item.articleName || 'Footwear',
              sku: variant.sku || item.sku || '',
              barcode: variant.barcode || variant.sku || item.barcode || '',
              sizeLabel: variant.size?.name || item.sizeLabel || 'UK 8',
              mrp: Number(variant.mrp ?? variant.sellingPrice ?? item.mrp ?? 0),
            }
          : {
              articleName: item.articleName || 'Footwear',
              sku: item.sku || '',
              barcode: item.barcode || item.sku || '',
              sizeLabel: item.sizeLabel || 'UK 8',
              mrp: Number(item.mrp ?? 0),
            };
        if (!resolved.barcode) continue;
        const qty = Math.min(Number(item.copies || 1), 200);
        for (let i = 0; i < qty && expanded.length < 200; i++) {
          expanded.push(resolved);
        }
      }
    }

    if (expanded.length === 0) {
      throw new AppError('No printable barcode labels provided', 400, 'VALIDATION_ERROR');
    }

    // Cache rendered CODE128 PNG buffers per barcode string
    const barcodePngCache = new Map<string, Buffer>();
    for (const lbl of expanded) {
      if (!barcodePngCache.has(lbl.barcode)) {
        const png = await bwipjs.toBuffer({
          bcid: 'code128',
          text: lbl.barcode,
          scale: 3,
          height: 11,
          includetext: true,
          textxalign: 'center',
          textsize: 9,
          backgroundcolor: 'FFFFFF',
          paddingwidth: 4,
          paddingheight: 2,
        });
        barcodePngCache.set(lbl.barcode, png);
      }
    }

    const doc = new PDFDocument({ size: 'A4', margin: 36, autoFirstPage: true });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const pdfDone = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });

    const cols = 2;
    const rowsPerPage = 5;
    const perPage = cols * rowsPerPage;
    const startX = 36;
    const startY = 44;
    const cardW = 250;
    const cardH = 136;
    const gapX = 23;
    const gapY = 14;

    const drawFooter = () => {
      doc.font('Helvetica').fontSize(8).fillColor('#64748B')
        .text('Powered by Forty V  •  SoleControl Barcode Labels', 36, 788, { align: 'center', width: 523 });
    };

    expanded.forEach((lbl, idx) => {
      if (idx > 0 && idx % perPage === 0) {
        drawFooter();
        doc.addPage();
      }
      const posInPage = idx % perPage;
      const col = posInPage % cols;
      const row = Math.floor(posInPage / cols);
      const x = startX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);

      doc.save();
      doc.roundedRect(x, y, cardW, cardH, 6).lineWidth(0.75).strokeColor('#CBD5E1').stroke();

      // Header: Article name + Size
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#0F172A')
        .text(lbl.articleName, x + 10, y + 10, { width: cardW - 76, height: 14, ellipsis: true });
      doc.roundedRect(x + cardW - 60, y + 8, 50, 16, 3).fillColor('#F1F5F9').fill();
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A')
        .text(lbl.sizeLabel, x + cardW - 60, y + 12, { width: 50, align: 'center' });

      // CODE128 Barcode PNG (bars + readable number)
      const png = barcodePngCache.get(lbl.barcode);
      if (png) {
        doc.image(png, x + 16, y + 32, { fit: [cardW - 32, 68], align: 'center', valign: 'center' });
      } else {
        doc.font('Courier').fontSize(10).fillColor('#0F172A')
          .text(lbl.barcode, x + 10, y + 60, { width: cardW - 20, align: 'center' });
      }

      // Footer: SKU + MRP
      doc.moveTo(x + 10, y + 106).lineTo(x + cardW - 10, y + 106).lineWidth(0.5).strokeColor('#E2E8F0').stroke();
      doc.font('Courier').fontSize(8).fillColor('#475569')
        .text(lbl.sku, x + 10, y + 114, { width: 120, height: 12, ellipsis: true });
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F172A')
        .text(`MRP Rs. ${lbl.mrp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, x + 120, y + 113, { width: cardW - 130, align: 'right' });
      doc.restore();
    });

    drawFooter();
    doc.end();

    const pdfBuffer = await pdfDone;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="barcode-labels.pdf"');
    res.setHeader('Content-Length', String(pdfBuffer.length));
    return res.send(pdfBuffer);
  } catch (err) { next(err); }
});

