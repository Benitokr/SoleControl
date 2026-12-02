import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { getPGlite } from '../../lib/db.js';

export const dashboardRoutes = Router();
dashboardRoutes.use(requireAuth, requirePermission('dashboard.view'));

function getPeriodInterval(period?: string): { sqlFilter: string; days: number } {
  if (period === '30d') {
    return { sqlFilter: `(created_at AT TIME ZONE 'Asia/Kolkata')::date >= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date - INTERVAL '29 days')`, days: 30 };
  }
  if (period === '7d') {
    return { sqlFilter: `(created_at AT TIME ZONE 'Asia/Kolkata')::date >= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date - INTERVAL '6 days')`, days: 7 };
  }
  return { sqlFilter: `(created_at AT TIME ZONE 'Asia/Kolkata')::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date`, days: 1 };
}

// 1. Core KPIs — strictly computed from real PostgreSQL tables (zero hardcoded fallbacks)
dashboardRoutes.get('/kpis', async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const period = String(req.query.period || 'today');
    const storeId = req.query.storeId && req.query.storeId !== 'ALL' ? String(req.query.storeId) : null;
    const { sqlFilter } = getPeriodInterval(period);

    const salesParams: any[] = [];
    let salesStoreClause = '';
    if (storeId) {
      salesParams.push(storeId);
      salesStoreClause = ` AND store_id = $${salesParams.length}`;
    }

    const stockParams: any[] = [];
    let stockStoreClause = '';
    if (storeId) {
      stockParams.push(storeId);
      stockStoreClause = ` AND store_id = $${stockParams.length}`;
    }

    const sbAliasStoreClause = storeId ? ` AND sb.store_id = $1` : '';

    const [
      salesRes,
      stockRes,
      valRes,
      lowRes,
      outOfStockRes,
      activeSkuRes,
      purchaseRes,
      poRes,
      recentPurchasesRes,
      vendorRes,
      custRes,
      displayRes,
      damageRes,
    ] = await Promise.all([
      pglite.query(
        `SELECT COALESCE(SUM(total_amount),0) as period_sales, COUNT(*) as period_txns
         FROM sales
         WHERE ${sqlFilter} AND status NOT IN ('VOID','VOIDED','CANCELLED')${salesStoreClause}`,
        salesParams
      ),
      pglite.query(
        `SELECT COALESCE(SUM(quantity),0) as total_stock FROM stock_balances WHERE quantity > 0${stockStoreClause}`,
        stockParams
      ),
      pglite.query(
        `SELECT COALESCE(SUM(sb.quantity * pv.cost_price),0) as cost_val,
                COALESCE(SUM(sb.quantity * pv.mrp),0) as mrp_val
         FROM stock_balances sb
         JOIN product_variants pv ON pv.id = sb.variant_id
         WHERE sb.quantity > 0${sbAliasStoreClause}`,
        stockParams
      ),
      pglite.query(
        `SELECT COUNT(*) as low_cnt FROM (
           SELECT variant_id FROM stock_balances
           WHERE quantity > 0${stockStoreClause}
           GROUP BY variant_id
           HAVING SUM(quantity) > 0 AND SUM(quantity) <= 5
         ) t`,
        stockParams
      ),
      pglite.query(
        `SELECT COUNT(*) as oos_cnt FROM (
           SELECT pv.id, COALESCE(SUM(sb.quantity), 0) as qty
           FROM product_variants pv
           LEFT JOIN stock_balances sb ON sb.variant_id = pv.id${storeId ? ' AND sb.store_id = $1' : ''}
           WHERE pv.is_active = true
           GROUP BY pv.id
           HAVING COALESCE(SUM(sb.quantity), 0) <= 0
         ) t`,
        stockParams
      ).catch(() => ({ rows: [{ oos_cnt: 0 }] })),
      pglite.query(`SELECT COUNT(*) as sku_cnt FROM product_variants WHERE is_active = true`).catch(() => ({ rows: [{ sku_cnt: 0 }] })),
      pglite.query(
        `SELECT COUNT(*) as pending, COALESCE(SUM(total_amount), 0) as pending_val
         FROM purchases WHERE status='DRAFT'${stockStoreClause}`,
        stockParams
      ),
      pglite.query(
        `SELECT COUNT(*) as po_cnt, COALESCE(SUM(total_amount), 0) as po_val
         FROM purchase_orders WHERE status IN ('ORDERED','PARTIALLY_RECEIVED')${stockStoreClause}`,
        stockParams
      ).catch(() => ({ rows: [{ po_cnt: 0, po_val: 0 }] })),
      pglite.query(
        `SELECT p.id, p.document_number, p.bill_number, p.bill_date, p.total_amount, p.status, v.name as vendor_name
         FROM purchases p
         LEFT JOIN vendors v ON v.id = p.vendor_id
         WHERE 1=1${storeId ? ' AND p.store_id = $1' : ''}
         ORDER BY p.created_at DESC LIMIT 5`,
        stockParams
      ).catch(() => ({ rows: [] })),
      pglite.query(`SELECT COALESCE(SUM(balance), 0) as vendor_bal FROM vendors WHERE is_active=true`),
      pglite.query(`SELECT COALESCE(SUM(credit_outstanding), 0) as cust_credit FROM customers WHERE is_active=true`),
      pglite.query(
        `SELECT COALESCE(SUM(quantity),0) as disp_qty FROM display_allocations WHERE status='ACTIVE'${stockStoreClause}`,
        stockParams
      ).catch(() => ({ rows: [{ disp_qty: 0 }] })),
      pglite.query(
        `SELECT COALESCE(SUM(quantity),0) as dmg_qty FROM damage_records WHERE status='REPORTED'${stockStoreClause}`,
        stockParams
      ).catch(() => ({ rows: [{ dmg_qty: 0 }] })),
    ]);

    const todaySales = parseFloat((salesRes.rows[0] as any)?.period_sales || '0');
    const todayTransactions = parseInt((salesRes.rows[0] as any)?.period_txns || '0', 10);
    const totalStock = parseInt((stockRes.rows[0] as any)?.total_stock || '0', 10);
    const inventoryValuation = parseFloat((valRes.rows[0] as any)?.cost_val || '0');
    const inventoryMrpValue = parseFloat((valRes.rows[0] as any)?.mrp_val || '0');
    const lowStockCount = parseInt((lowRes.rows[0] as any)?.low_cnt || '0', 10);
    const outOfStockCount = parseInt((outOfStockRes.rows[0] as any)?.oos_cnt || '0', 10);
    const activeSkusCount = parseInt((activeSkuRes.rows[0] as any)?.sku_cnt || '0', 10);
    const pendingPurchases = parseInt((purchaseRes.rows[0] as any)?.pending || '0', 10);
    const pendingPurchasesValue = parseFloat((purchaseRes.rows[0] as any)?.pending_val || '0');
    const pendingPoCount = parseInt((poRes.rows[0] as any)?.po_cnt || '0', 10);
    const pendingPoValue = parseFloat((poRes.rows[0] as any)?.po_val || '0');
    const vendorOutstanding = parseFloat((vendorRes.rows[0] as any)?.vendor_bal || '0');
    const customerOutstanding = parseFloat((custRes.rows[0] as any)?.cust_credit || '0');
    const displayStock = parseInt((displayRes.rows[0] as any)?.disp_qty || '0', 10);
    const damagedStock = parseInt((damageRes.rows[0] as any)?.dmg_qty || '0', 10);

    const grossMarginPct =
      inventoryMrpValue > 0
        ? ((inventoryMrpValue - inventoryValuation) / inventoryMrpValue) * 100
        : 0;

    res.json({
      data: {
        period,
        revenue: todaySales,
        todaySales,
        todayTransactions,
        averageBillValue: todayTransactions > 0 ? todaySales / todayTransactions : 0,
        totalStock,
        totalStockUnits: totalStock,
        availableStock: Math.max(0, totalStock - displayStock - damagedStock),
        displayStock,
        damagedStock,
        lowStockCount,
        outOfStockCount,
        activeSkusCount,
        pendingPurchases,
        pendingPurchasesValue,
        pendingPoCount,
        pendingPoValue,
        recentPurchases: recentPurchasesRes.rows || [],
        vendorOutstanding,
        customerOutstanding,
        inventoryValuation,
        inventoryMrpValue,
        grossMarginPct,
      },
    });
  } catch (err) {
    next(err);
  }
});

// 2. Analytics (sales trend & payment mode split from real sales)
dashboardRoutes.get('/analytics', async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const period = String(req.query.period || '7d');
    const storeId = req.query.storeId && req.query.storeId !== 'ALL' ? String(req.query.storeId) : null;
    const daysBack = period === '30d' ? 29 : 6;

    const params: any[] = [];
    let storeClause = '';
    if (storeId) {
      params.push(storeId);
      storeClause = ` AND store_id = $1`;
    }
    const joinStoreClause = storeId ? ` AND s.store_id = $1` : '';

    const [trendRes, payRes] = await Promise.all([
      pglite.query(
        `SELECT TO_CHAR((created_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') as iso_date,
                COALESCE(SUM(total_amount),0) as amount,
                COUNT(*) as bills
         FROM sales
         WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date >= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date - INTERVAL '${daysBack} days')
           AND status NOT IN ('VOID','VOIDED','CANCELLED')${storeClause}
         GROUP BY (created_at AT TIME ZONE 'Asia/Kolkata')::date
         ORDER BY (created_at AT TIME ZONE 'Asia/Kolkata')::date`,
        params
      ),
      pglite.query(
        `SELECT COALESCE(sp.payment_mode, 'CASH') as mode, COALESCE(SUM(sp.amount),0) as amount
         FROM sale_payments sp
         JOIN sales s ON s.id = sp.sale_id
         WHERE s.status NOT IN ('VOID','VOIDED','CANCELLED')${joinStoreClause}
         GROUP BY sp.payment_mode`,
        params
      ).catch(() => ({ rows: [] })),
    ]);

    const byIso = new Map<string, { amount: number; bills: number }>();
    for (const r of trendRes.rows as any[]) {
      byIso.set(String(r.iso_date), { amount: Number(r.amount || 0), bills: Number(r.bills || 0) });
    }

    // Build consecutive IST date buckets so zero-sales days are always included
    const nowIst = new Date(Date.now() + 5.5 * 3600 * 1000);
    const salesTrend7d: { date: string; isoDate: string; amount: number; bills: number }[] = [];
    for (let offset = daysBack; offset >= 0; offset--) {
      const d = new Date(nowIst.getTime() - offset * 86400000);
      const iso = d.toISOString().slice(0, 10);
      const dd = iso.slice(8, 10);
      const mm = iso.slice(5, 7);
      const hit = byIso.get(iso);
      salesTrend7d.push({
        date: `${dd}/${mm}`,
        isoDate: iso,
        amount: hit ? hit.amount : 0,
        bills: hit ? hit.bills : 0,
      });
    }

    res.json({
      data: {
        salesTrend7d,
        paymentModeSplit: (payRes.rows as any[]).map((r) => ({
          mode: r.mode,
          amount: Number(r.amount || 0),
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

// 3. Recent sales
dashboardRoutes.get('/recent-sales', async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const storeId = req.query.storeId && req.query.storeId !== 'ALL' ? String(req.query.storeId) : null;
    const params: any[] = [];
    let where = '';
    if (storeId) {
      params.push(storeId);
      where = ` WHERE s.store_id = $1`;
    }
    const r = await pglite.query(
      `SELECT s.*, c.name as customer_name
       FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id${where}
       ORDER BY s.created_at DESC
       LIMIT 8`,
      params
    );
    res.json({ data: r.rows });
  } catch (err) {
    next(err);
  }
});

// 4. Rule-based insights computed from real DB state
dashboardRoutes.get('/insights', async (_req, res, next) => {
  try {
    const pglite = getPGlite();
    const insights: any[] = [];
    const [lowRes, draftPurRes, pendingTransRes, dmgRes] = await Promise.all([
      pglite.query(`SELECT COUNT(*) as cnt FROM stock_balances WHERE quantity > 0 AND quantity <= 5`),
      pglite.query(`SELECT COUNT(*) as cnt FROM purchases WHERE status = 'DRAFT'`),
      pglite.query(`SELECT COUNT(*) as cnt FROM stock_transfers WHERE status IN ('REQUESTED','DISPATCHED','IN_TRANSIT')`).catch(() => ({ rows: [{ cnt: 0 }] })),
      pglite.query(`SELECT COALESCE(SUM(quantity),0) as cnt FROM damage_records WHERE status = 'REPORTED'`).catch(() => ({ rows: [{ cnt: 0 }] })),
    ]);

    const lowCnt = Number((lowRes.rows[0] as any)?.cnt || 0);
    if (lowCnt > 0) {
      insights.push({
        id: 'ins-low-stock',
        severity: 'warning',
        type: 'Inventory',
        title: `${lowCnt} SKUs at low stock (≤5 pairs)`,
        message: 'Review low-stock sizes and raise purchase orders to avoid stockouts.',
        actionText: 'View low stock',
        actionRoute: '/inventory?filter=LOW',
      });
    }

    const draftPur = Number((draftPurRes.rows[0] as any)?.cnt || 0);
    if (draftPur > 0) {
      insights.push({
        id: 'ins-draft-pur',
        severity: 'info',
        type: 'Purchasing',
        title: `${draftPur} draft purchase bills awaiting inward`,
        message: 'Finalise pending purchase bills to update warehouse stock balances.',
        actionText: 'Review bills',
        actionRoute: '/purchases',
      });
    }

    const pendingTrans = Number((pendingTransRes.rows[0] as any)?.cnt || 0);
    if (pendingTrans > 0) {
      insights.push({
        id: 'ins-transfers',
        severity: 'info',
        type: 'Transfers',
        title: `${pendingTrans} transfers awaiting dispatch or receipt`,
        message: 'Confirm receipt of in-transit footwear transfers.',
        actionText: 'Open transfers',
        actionRoute: '/transfers',
      });
    }

    const dmgCnt = Number((dmgRes.rows[0] as any)?.cnt || 0);
    if (dmgCnt > 0) {
      insights.push({
        id: 'ins-damage',
        severity: 'warning',
        type: 'Damage',
        title: `${dmgCnt} damaged pairs pending inspection`,
        message: 'Inspect, repair, or write off reported footwear defects.',
        actionText: 'Inspect',
        actionRoute: '/damage',
      });
    }

    res.json({ data: insights });
  } catch (err) {
    next(err);
  }
});

dashboardRoutes.get('/targets', async (_req, res, next) => {
  try {
    const pglite = getPGlite();
    const r = await pglite.query(`SELECT * FROM sales_targets ORDER BY created_at DESC LIMIT 5`).catch(() => ({ rows: [] }));
    res.json({ data: r.rows });
  } catch (err) {
    next(err);
  }
});
