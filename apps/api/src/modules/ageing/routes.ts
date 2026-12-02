import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { randomUUID } from 'crypto';
import { getPGlite, resolveStoreId } from '../../lib/db.js';

export const ageingRoutes = Router();
ageingRoutes.use(requireAuth);

ageingRoutes.get('/rules', requirePermission('inventory.view'), async (req, res, next) => {
  try {
    const rules = await prisma.ageingRule.findMany({ orderBy: { thresholdDays: 'asc' } });
    for (const r of rules as any[]) {
      if (r.categoryId) {
        r.category = await prisma.category.findUnique({ where: { id: r.categoryId } });
      }
    }
    res.json({ data: rules });
  } catch (err) { next(err); }
});

ageingRoutes.post('/rules', requirePermission('inventory.create'), async (req, res, next) => {
  try {
    const { categoryId, thresholdDays, discountPct, label } = req.body as {
      categoryId?: string | null; thresholdDays: number; discountPct?: number; label?: string;
    };
    const days = Number(thresholdDays);
    const pct = Number(discountPct ?? 0);
    if (!Number.isInteger(days) || days < 1) {
      throw new AppError('thresholdDays must be a positive integer (>= 1)', 400, 'VALIDATION_ERROR');
    }
    if (!Number.isFinite(pct) || pct < 0 || pct > 90) {
      throw new AppError('discountPct must be between 0 and 90', 400, 'VALIDATION_ERROR');
    }
    const cleanCatId = categoryId && categoryId.trim() ? categoryId.trim() : null;
    if (cleanCatId) {
      const cat = await prisma.category.findUnique({ where: { id: cleanCatId } });
      if (!cat) throw new AppError('Category not found', 400, 'INVALID_CATEGORY');
    }

    const pglite = getPGlite();
    const existingRes = cleanCatId
      ? await pglite.query(`SELECT id FROM "ageing_rules" WHERE "category_id" = $1 AND "threshold_days" = $2 LIMIT 1`, [cleanCatId, days])
      : await pglite.query(`SELECT id FROM "ageing_rules" WHERE "category_id" IS NULL AND "threshold_days" = $1 LIMIT 1`, [days]);
    if (existingRes.rows.length > 0) {
      throw new AppError(`An ageing rule for ${days} days already exists for this scope`, 409, 'DUPLICATE_RULE');
    }

    const rule = await prisma.ageingRule.create({
      data: {
        id: randomUUID(),
        categoryId: cleanCatId,
        thresholdDays: days,
        discountPct: pct,
        label: label?.trim() || `${days}+ days (${pct}% off)`,
        isActive: true,
      },
    });
    res.status(201).json({ data: rule });
  } catch (err) { next(err); }
});

ageingRoutes.put('/rules/:id', requirePermission('inventory.edit'), async (req, res, next) => {
  try {
    const existing = await prisma.ageingRule.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new AppError('Ageing rule not found', 404, 'NOT_FOUND');

    const { categoryId, thresholdDays, discountPct, label, isActive } = req.body as {
      categoryId?: string | null; thresholdDays?: number; discountPct?: number; label?: string; isActive?: boolean;
    };

    const data: Record<string, any> = {};
    if (thresholdDays !== undefined) {
      const days = Number(thresholdDays);
      if (!Number.isInteger(days) || days < 1) {
        throw new AppError('thresholdDays must be a positive integer (>= 1)', 400, 'VALIDATION_ERROR');
      }
      data.thresholdDays = days;
    }
    if (discountPct !== undefined) {
      const pct = Number(discountPct);
      if (!Number.isFinite(pct) || pct < 0 || pct > 90) {
        throw new AppError('discountPct must be between 0 and 90', 400, 'VALIDATION_ERROR');
      }
      data.discountPct = pct;
    }
    if (label !== undefined) data.label = label.trim();
    if (isActive !== undefined) data.isActive = Boolean(isActive);
    if (categoryId !== undefined) {
      const cleanCatId = categoryId && categoryId.trim() ? categoryId.trim() : null;
      if (cleanCatId) {
        const cat = await prisma.category.findUnique({ where: { id: cleanCatId } });
        if (!cat) throw new AppError('Category not found', 400, 'INVALID_CATEGORY');
      }
      data.categoryId = cleanCatId;
    }

    const rule = await prisma.ageingRule.update({ where: { id: req.params.id }, data } as any);
    res.json({ data: rule });
  } catch (err) { next(err); }
});

ageingRoutes.post('/rules/:id/deactivate', requirePermission('inventory.edit'), async (req, res, next) => {
  try {
    const rule = await prisma.ageingRule.update({ where: { id: req.params.id }, data: { isActive: false } } as any);
    res.json({ data: rule });
  } catch (err) { next(err); }
});

ageingRoutes.post('/rules/:id/activate', requirePermission('inventory.edit'), async (req, res, next) => {
  try {
    const rule = await prisma.ageingRule.update({ where: { id: req.params.id }, data: { isActive: true } } as any);
    res.json({ data: rule });
  } catch (err) { next(err); }
});

async function queryAgeingStock() {
  const pglite = getPGlite();
  const result = await pglite.query(`
    SELECT
      c.name as category_name,
      c.id as category_id,
      pv.id as variant_id,
      pv.sku,
      pv.cost_price,
      pv.mrp,
      pv.selling_price,
      a.name as article_name,
      l.id as location_id,
      l.name as location_name,
      sb.quantity,
      GREATEST(0, COALESCE(FLOOR(EXTRACT(EPOCH FROM (NOW() - COALESCE(MIN(sm.created_at), sb.updated_at))) / 86400)::integer, 0)) as age_days
    FROM "stock_balances" sb
    JOIN "product_variants" pv ON pv.id = sb.variant_id
    JOIN "articles" a ON a.id = pv.article_id
    JOIN "categories" c ON c.id = a.category_id
    LEFT JOIN "locations" l ON l.id = sb.location_id
    LEFT JOIN "stock_movements" sm ON sm.variant_id = pv.id AND sm.type IN ('PURCHASE', 'ADJUSTMENT', 'TRANSFER_IN', 'OPENING')
    WHERE sb.quantity > 0
    GROUP BY c.name, c.id, pv.id, pv.sku, pv.cost_price, pv.mrp, pv.selling_price, a.name, l.id, l.name, sb.quantity, sb.updated_at
    ORDER BY age_days DESC, c.name ASC
  `);
  return result.rows as any[];
}

// GET /heatmap — computed ageing heatmap grouped by category and age bucket + per-variant items
ageingRoutes.get('/heatmap', requirePermission('inventory.view'), async (_req, res, next) => {
  try {
    const rows = await queryAgeingStock();
    const buckets = ['0-30', '31-60', '61-90', '91-120', '120+'];
    const heatmap: Record<string, Record<string, number>> = {};

    const items = rows.map((row) => {
      const ageDays = Number(row.age_days || 0);
      const bucket = ageDays <= 30 ? '0-30' : ageDays <= 60 ? '31-60' : ageDays <= 90 ? '61-90' : ageDays <= 120 ? '91-120' : '120+';
      const cat = row.category_name || 'Uncategorized';
      if (!heatmap[cat]) heatmap[cat] = {};
      heatmap[cat][bucket] = (heatmap[cat][bucket] || 0) + Number(row.quantity);
      return {
        variantId: row.variant_id,
        sku: row.sku,
        articleName: row.article_name,
        categoryId: row.category_id,
        categoryName: cat,
        locationId: row.location_id,
        locationName: row.location_name || 'Main Store',
        quantity: Number(row.quantity),
        costPrice: Number(row.cost_price || 0),
        mrp: Number(row.mrp || 0),
        sellingPrice: Number(row.selling_price || 0),
        ageDays,
        bucket,
      };
    });

    const data = Object.entries(heatmap).map(([category, bucketData]) => ({
      category,
      ...Object.fromEntries(buckets.map((b) => [b, bucketData[b] || 0])),
    }));

    res.json({ data, buckets, items });
  } catch (err) { next(err); }
});

// POST /compute-recommendations — run ageing recommendation logic against active rules
ageingRoutes.post('/compute-recommendations', requirePermission('inventory.create'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const rules = await prisma.ageingRule.findMany({ where: { isActive: true }, orderBy: { thresholdDays: 'desc' } });

    // Clear old pending recommendations so recalculation never duplicates
    await pglite.query(`DELETE FROM "clearance_recommendations" WHERE status = 'PENDING'`);

    if (!rules.length) {
      return res.json({ data: { computed: 0, message: 'No active ageing rules defined — create or activate rules first' } });
    }

    const rows = await queryAgeingStock();
    const storeId = await resolveStoreId(req.user?.storeId);

    let computed = 0;
    const seen = new Set<string>();
    for (const row of rows) {
      const key = `${row.variant_id}::${row.location_id || 'null'}`;
      if (seen.has(key)) continue;

      const ageDays = Number(row.age_days || 0);
      // Prefer category-specific rule first, then global rule, highest matching threshold first
      const matchingRule =
        (rules as any[]).find((r) => r.categoryId === row.category_id && r.thresholdDays <= ageDays) ||
        (rules as any[]).find((r) => !r.categoryId && r.thresholdDays <= ageDays);

      if (matchingRule) {
        seen.add(key);
        const pct = Number(matchingRule.discountPct || 0);
        await pglite.query(
          `INSERT INTO "clearance_recommendations" ("id","store_id","variant_id","location_id","age_days","current_qty","suggested_discount_pct","rationale","status","computed_at") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'PENDING',CURRENT_TIMESTAMP)`,
          [
            randomUUID(),
            storeId,
            row.variant_id,
            row.location_id || null,
            ageDays,
            Number(row.quantity),
            pct,
            `${ageDays} days old (${matchingRule.label || `>= ${matchingRule.thresholdDays}d`}) — suggest ${pct}% clearance`,
          ]
        );
        computed++;
      }
    }

    res.json({ data: { computed } });
  } catch (err) { next(err); }
});

ageingRoutes.get('/recommendations', requirePermission('inventory.view'), async (_req, res, next) => {
  try {
    const recs = await prisma.clearanceRecommendation.findMany({ orderBy: { ageDays: 'desc' } });
    if ((recs as any[]).length > 0) {
      for (const r of recs as any[]) {
        if (r.variantId) {
          r.variant = await prisma.productVariant.findUnique({ where: { id: r.variantId }, include: { size: true, colour: true, article: true } });
        }
        if (r.locationId) {
          r.location = await prisma.location.findUnique({ where: { id: r.locationId } });
        }
      }
      return res.json({ data: recs });
    }

    // Fallback: compute live recommendations from real stock ageing + 30d sales velocity
    const pglite = getPGlite();
    const [rows, rules, velRes] = await Promise.all([
      queryAgeingStock(),
      prisma.ageingRule.findMany({ where: { isActive: true }, orderBy: { thresholdDays: 'desc' } }),
      pglite.query(
        `SELECT si.variant_id, COALESCE(SUM(si.quantity), 0)::int as sold_30d
           FROM sale_items si
           JOIN sales s ON s.id = si.sale_id
          WHERE s.status NOT IN ('VOID','VOIDED','CANCELLED')
            AND s.created_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'
          GROUP BY si.variant_id`
      ).catch(() => ({ rows: [] })),
    ]);

    const velMap = new Map<string, number>();
    for (const v of velRes.rows as any[]) velMap.set(v.variant_id, Number(v.sold_30d || 0));

    const liveRecs: any[] = [];
    for (const row of rows) {
      const qty = Number(row.quantity || 0);
      if (qty <= 0) continue;
      const ageDays = Number(row.age_days || 0);
      const sold30d = velMap.get(row.variant_id) || 0;
      const rule =
        (rules as any[]).find((r) => r.categoryId === row.category_id && r.thresholdDays <= ageDays) ||
        (rules as any[]).find((r) => !r.categoryId && r.thresholdDays <= ageDays);

      let actionType = 'RETAIN';
      let suggestedDiscountPct = 0;
      let rationale = `${qty} pair(s), ${ageDays}d old, ${sold30d} sold in 30d — healthy velocity`;

      if (rule) {
        actionType = 'CLEARANCE_DISCOUNT';
        suggestedDiscountPct = Number(rule.discountPct || 20);
        rationale = `${ageDays} days old (matches rule "${rule.label || `${rule.thresholdDays}+d`}") with ${qty} pairs on hand — recommend ${suggestedDiscountPct}% clearance`;
      } else if (ageDays >= 60 && sold30d === 0) {
        actionType = 'BUNDLE_OR_TRANSFER';
        suggestedDiscountPct = 15;
        rationale = `Slow-moving: ${ageDays} days old with 0 sales in last 30 days (${qty} pairs) — bundle or transfer to high-traffic shelf`;
      } else if (sold30d === 0 && qty >= 5) {
        actionType = 'REVIEW_REPLENISHMENT';
        rationale = `No sales in last 30 days with ${qty} pairs stocked — review pricing or display placement`;
      }

      liveRecs.push({
        id: `live-${row.variant_id}-${row.location_id || 'main'}`,
        variantId: row.variant_id,
        locationId: row.location_id,
        ageDays,
        currentQty: qty,
        sold30d,
        actionType,
        suggestedDiscountPct,
        rationale,
        status: 'LIVE',
        variant: {
          id: row.variant_id,
          sku: row.sku,
          article: { name: row.article_name },
        },
        location: {
          id: row.location_id,
          name: row.location_name || 'Main Store',
        },
      });
    }

    return res.json({ data: liveRecs });
  } catch (err) { next(err); }
});

ageingRoutes.post('/recommendations/:id/accept', requirePermission('inventory.edit'), async (req, res, next) => {
  try {
    const rec = await prisma.clearanceRecommendation.findUnique({ where: { id: req.params.id } });
    if (!rec) throw new AppError('Recommendation not found', 404, 'NOT_FOUND');
    if ((rec as any).status !== 'PENDING') throw new AppError('Recommendation already processed', 400, 'INVALID_STATE');

    await prisma.clearanceMovement.create({
      data: {
        id: randomUUID(),
        recommendationId: rec.id,
        variantId: (rec as any).variantId,
        locationId: (rec as any).locationId,
        quantity: (rec as any).currentQty,
        discountPct: (rec as any).suggestedDiscountPct || 0,
        createdBy: req.user!.id,
      },
    });

    await prisma.clearanceRecommendation.update({ where: { id: req.params.id }, data: { status: 'ACCEPTED' } });
    res.json({ data: { accepted: true } });
  } catch (err) { next(err); }
});
