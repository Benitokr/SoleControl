import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { prisma } from '../../lib/prisma.js';
import { getPGlite } from '../../lib/db.js';
import { AppError } from '../../middleware/errorHandler.js';
import { randomUUID } from 'crypto';

export const capitalRoutes = Router();
capitalRoutes.use(requireAuth);

capitalRoutes.get('/', requirePermission('capital.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const resEntries = await pglite.query(`SELECT * FROM capital_entries ORDER BY created_at DESC`);
    res.json({ data: resEntries.rows });
  } catch (err) { next(err); }
});

capitalRoutes.post('/', requirePermission('capital.create'), async (req, res, next) => {
  try {
    const { storeId, type, amount, description, narration, reference } = req.body;
    const amt = Number(amount);
    if (!type || !Number.isFinite(amt) || amt <= 0) {
      throw new AppError('type and a positive amount are required', 400, 'VALIDATION_ERROR');
    }
    const pglite = getPGlite();
    const resolvedStore = storeId || (await pglite.query(`SELECT id FROM stores LIMIT 1`)).rows[0] as any;
    const stId = typeof resolvedStore === 'string' ? resolvedStore : resolvedStore?.id;
    const id = randomUUID();
    const desc = (description || narration || '').trim() || null;
    await pglite.query(
      `INSERT INTO capital_entries (id, store_id, type, amount, description, reference, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [id, stId, type, amt, desc, reference || null]
    );
    res.status(201).json({ data: { id, storeId: stId, type, amount: amt, description: desc, reference, status: 'PENDING' } });
  } catch (err) { next(err); }
});

capitalRoutes.post('/:id/approve', requirePermission('capital.approve'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const entryRes = await pglite.query(`SELECT * FROM capital_entries WHERE id=$1`, [req.params.id]);
    const entry = entryRes.rows[0] as any;
    if (!entry) throw new AppError('Capital entry not found', 404, 'NOT_FOUND');
    if (entry.status === 'APPROVED') throw new AppError('Already approved', 400, 'ALREADY_APPROVED');

    const isCapIn = entry.type === 'CAPITAL' || entry.type === 'CAPITAL_IN' || entry.type === 'CONTRIBUTION';
    const drCode = isCapIn ? '1000' : '3100'; // Cash or Drawings
    const crCode = isCapIn ? '3000' : '1000'; // Capital or Cash
    const [drAccRes, crAccRes] = await Promise.all([
      pglite.query(`SELECT id, code, name FROM accounts WHERE code=$1 LIMIT 1`, [drCode]),
      pglite.query(`SELECT id, code, name FROM accounts WHERE code=$1 LIMIT 1`, [crCode]),
    ]);
    const drAcc = drAccRes.rows[0] as any;
    const crAcc = crAccRes.rows[0] as any;
    if (drAcc?.id && crAcc?.id) {
      const jeId = randomUUID();
      const amt = Number(entry.amount);
      const desc = entry.description || `Capital entry: ${entry.type}`;
      await pglite.query(
        `INSERT INTO journal_entries (id,store_id,reference,reference_type,reference_id,type,status,description,total_debit,total_credit,notes,posted_by,posted_at,created_by,created_at,updated_at)
         VALUES ($1,$2,$3,'CAPITAL',$4,'CAPITAL','POSTED',$5,$6,$6,$5,$7,CURRENT_TIMESTAMP,$7,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`,
        [jeId, entry.store_id, `CAP-${entry.id.slice(0, 8)}`, entry.id, desc, amt, req.user!.id]
      );
      await pglite.query(
        `INSERT INTO journal_lines (id,journal_entry_id,entry_id,account_id,account_code,account_name,type,debit,credit,amount,description) VALUES ($1,$2,$2,$3,$4,$5,'DEBIT',$6,0,$6,$7)`,
        [randomUUID(), jeId, drAcc.id, drAcc.code, drAcc.name, amt, `${entry.type} Debit`]
      );
      await pglite.query(
        `INSERT INTO journal_lines (id,journal_entry_id,entry_id,account_id,account_code,account_name,type,debit,credit,amount,description) VALUES ($1,$2,$2,$3,$4,$5,'CREDIT',0,$6,$6,$7)`,
        [randomUUID(), jeId, crAcc.id, crAcc.code, crAcc.name, amt, `${entry.type} Credit`]
      );
    }
    await pglite.query(`UPDATE capital_entries SET status='APPROVED', approved_by=$1, updated_at=CURRENT_TIMESTAMP WHERE id=$2`, [req.user!.id, req.params.id]);
    res.json({ data: { ...entry, status: 'APPROVED', approved_by: req.user!.id } });
  } catch (err) { next(err); }
});

capitalRoutes.get('/withdrawals', requirePermission('capital.view'), async (req, res, next) => {
  try {
    const pglite = getPGlite();
    const resWithdrawals = await pglite.query(`SELECT * FROM withdrawals ORDER BY created_at DESC`);
    res.json({ data: resWithdrawals.rows });
  } catch (err) { next(err); }
});

capitalRoutes.post('/withdrawals', requirePermission('capital.create'), async (req, res, next) => {
  try {
    const { storeId, amount, description, reference, drawnBy } = req.body;
    if (!amount) throw new AppError('amount is required', 400, 'VALIDATION_ERROR');
    const pglite = getPGlite();
    const resolvedStore = storeId || (await pglite.query(`SELECT id FROM stores LIMIT 1`)).rows[0] as any;
    const stId = typeof resolvedStore === 'string' ? resolvedStore : resolvedStore?.id;
    const id = randomUUID();
    await pglite.query(
      `INSERT INTO withdrawals (id, store_id, amount, description, drawn_by, reference, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [id, stId, Number(amount), description || null, drawnBy || null, reference || null]
    );
    res.status(201).json({ data: { id, storeId: stId, amount: Number(amount), description, status: 'PENDING' } });
  } catch (err) { next(err); }
});

