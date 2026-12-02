import { Router } from 'express';
import { requireAuth, AuthRequest } from '../../middleware/auth.js';
import { getPGlite } from '../../lib/db.js';

export const searchRoutes = Router();
searchRoutes.use(requireAuth);

searchRoutes.get('/', async (req: AuthRequest, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      return res.json({ data: [] });
    }
    const like = `%${q.toLowerCase()}%`;
    const perms = new Set<string>(req.user?.permissions || []);
    const isSuper = req.user?.roleCode === 'SUPER_ADMIN';
    const has = (p: string) => isSuper || perms.has(p);

    const pglite = getPGlite();
    const results: { type: string; id: string; title: string; subtitle: string; to: string }[] = [];

    if (has('inventory.view') || has('masters.view')) {
      const r = await pglite.query(
        `SELECT pv.id, pv.sku, pv.barcode, a.name as article_name, si.name as size_name, c.name as colour_name
           FROM product_variants pv
           JOIN articles a ON a.id = pv.article_id
           LEFT JOIN sizes si ON si.id = pv.size_id
           LEFT JOIN colours c ON c.id = pv.colour_id
          WHERE LOWER(pv.sku) LIKE $1 OR LOWER(COALESCE(pv.barcode,'')) LIKE $1 OR LOWER(a.name) LIKE $1
          LIMIT 6`,
        [like]
      );
      for (const row of r.rows as any[]) {
        results.push({
          type: 'Product / SKU',
          id: row.id,
          title: `${row.article_name} (${row.sku})`,
          subtitle: `Size ${row.size_name || '—'} · ${row.colour_name || '—'} · Barcode ${row.barcode || '—'}`,
          to: `/inventory?search=${encodeURIComponent(row.sku)}`,
        });
      }
    }

    if (has('sales.view')) {
      const r = await pglite.query(
        `SELECT s.id, s.document_number, s.total_amount, s.status, COALESCE(c.name, 'Walk-in Customer') as customer_name
           FROM sales s
           LEFT JOIN customers c ON c.id = s.customer_id
          WHERE LOWER(COALESCE(s.document_number,'')) LIKE $1 OR LOWER(COALESCE(c.name,'')) LIKE $1
          ORDER BY s.created_at DESC
          LIMIT 5`,
        [like]
      );
      for (const row of r.rows as any[]) {
        results.push({
          type: 'Invoice',
          id: row.id,
          title: row.document_number || String(row.id).slice(0, 10),
          subtitle: `${row.customer_name} · ₹${Number(row.total_amount || 0).toFixed(2)} · ${row.status}`,
          to: `/sales?search=${encodeURIComponent(row.document_number || '')}`,
        });
      }
    }

    if (has('customers.view')) {
      const r = await pglite.query(
        `SELECT id, name, phone, email FROM customers
          WHERE LOWER(name) LIKE $1 OR LOWER(COALESCE(phone,'')) LIKE $1 OR LOWER(COALESCE(email,'')) LIKE $1
          LIMIT 5`,
        [like]
      );
      for (const row of r.rows as any[]) {
        results.push({
          type: 'Customer',
          id: row.id,
          title: row.name,
          subtitle: [row.phone, row.email].filter(Boolean).join(' · ') || 'Customer record',
          to: `/customers?search=${encodeURIComponent(row.name)}`,
        });
      }
    }

    if (has('purchases.view')) {
      const r = await pglite.query(
        `SELECT p.id, p.document_number, p.bill_number, p.total_amount, v.name as vendor_name
           FROM purchases p
           LEFT JOIN vendors v ON v.id = p.vendor_id
          WHERE LOWER(COALESCE(p.document_number,'')) LIKE $1 OR LOWER(COALESCE(p.bill_number,'')) LIKE $1 OR LOWER(COALESCE(v.name,'')) LIKE $1
          ORDER BY p.created_at DESC
          LIMIT 5`,
        [like]
      );
      for (const row of r.rows as any[]) {
        results.push({
          type: 'Purchase',
          id: row.id,
          title: row.document_number || row.bill_number || String(row.id).slice(0, 10),
          subtitle: `${row.vendor_name || 'Vendor'} · ₹${Number(row.total_amount || 0).toFixed(2)}`,
          to: `/purchases?search=${encodeURIComponent(row.document_number || row.bill_number || '')}`,
        });
      }
    }

    if (has('vendors.view')) {
      const r = await pglite.query(
        `SELECT id, name, phone FROM vendors WHERE LOWER(name) LIKE $1 OR LOWER(COALESCE(phone,'')) LIKE $1 LIMIT 4`,
        [like]
      );
      for (const row of r.rows as any[]) {
        results.push({
          type: 'Vendor',
          id: row.id,
          title: row.name,
          subtitle: row.phone || 'Supplier',
          to: `/vendors?search=${encodeURIComponent(row.name)}`,
        });
      }
    }

    if (has('audit.view')) {
      const r = await pglite.query(
        `SELECT id, entity, entity_id, action FROM audit_logs
          WHERE LOWER(entity) LIKE $1 OR LOWER(action) LIKE $1 OR LOWER(entity_id) LIKE $1
          ORDER BY created_at DESC LIMIT 4`,
        [like]
      );
      for (const row of r.rows as any[]) {
        results.push({
          type: 'Audit',
          id: row.id,
          title: `${row.entity} · ${row.action}`,
          subtitle: `Ref: ${row.entity_id}`,
          to: `/audit?search=${encodeURIComponent(row.entity_id)}`,
        });
      }
    }

    return res.json({ data: results.slice(0, 20) });
  } catch (err) {
    next(err);
  }
});
