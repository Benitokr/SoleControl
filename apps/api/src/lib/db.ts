import { PrismaClient } from '@prisma/client';
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
import path from 'path';
import net from 'net';
import { logger } from './logger.js';
import pg from 'pg';

let dbMode: 'POSTGRES' | 'PGLITE' = 'POSTGRES';
let pgliteInstance: PGlite | null = null;
let prismaInstance: PrismaClient | null = null;
let pgPoolInstance: pg.Pool | null = null;

function getRootPrismaDir(): string {
  let current = process.cwd();
  for (let i = 0; i < 5; i++) {
    const candidate = path.resolve(current, 'prisma');
    if (fs.existsSync(candidate) && fs.existsSync(path.join(candidate, 'migrations'))) {
      return candidate;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(process.cwd(), '..', '..', 'prisma');
}

function checkPort(port: number, host: string, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let isResolved = false;

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      isResolved = true;
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      if (!isResolved) {
        isResolved = true;
        socket.destroy();
        resolve(false);
      }
    });
    socket.once('error', () => {
      if (!isResolved) {
        isResolved = true;
        socket.destroy();
        resolve(false);
      }
    });
    socket.connect(port, host);
  });
}

function buildPrismaUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes('-pooler') && !u.searchParams.has('pgbouncer')) {
      u.searchParams.set('pgbouncer', 'true');
    }
    if (!u.searchParams.has('connect_timeout')) {
      u.searchParams.set('connect_timeout', '15');
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

// Initialize Database connection
export async function initDatabase() {
  const databaseUrl = process.env.DATABASE_URL;

  // 1. Direct Cloud PostgreSQL connection (Neon, Supabase, RDS, etc.)
  if (databaseUrl && !databaseUrl.includes('localhost') && !databaseUrl.includes('127.0.0.1')) {
    const hostInfo = databaseUrl.split('@')[1]?.split('/')[0] || 'remote-host';
    const isServerless = Boolean(process.env.VERCEL);
    const pool = new pg.Pool({
      connectionString: databaseUrl,
      ssl: { rejectUnauthorized: false },
      max: isServerless ? 5 : 10,
      idleTimeoutMillis: isServerless ? 10000 : 30000,
      connectionTimeoutMillis: 15000,
    });

    let lastErr: any = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await pool.query('SELECT 1');
        lastErr = null;
        break;
      } catch (err: any) {
        lastErr = err;
        logger.warn(`Cloud PostgreSQL attempt ${attempt} failed [${hostInfo}]: ${err.message}`);
        if (attempt === 1) await new Promise((r) => setTimeout(r, 500));
      }
    }

    if (!lastErr) {
      logger.info(`Connected successfully to Cloud PostgreSQL [${hostInfo}]`);
      prismaInstance = new PrismaClient({
        datasources: { db: { url: buildPrismaUrl(databaseUrl) } }
      });
      pgPoolInstance = pool;
      dbMode = 'POSTGRES';
      return;
    }

    await pool.end().catch(() => {});
    logger.error(`Cloud PostgreSQL connection attempt failed: ${lastErr.message}`);
    if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
      throw new Error(`Production PostgreSQL unreachable: ${lastErr.message}`);
    }
  }

  if ((process.env.VERCEL || process.env.NODE_ENV === 'production') && !databaseUrl) {
    throw new Error('DATABASE_URL is required in production');
  }

  // 2. Local Docker PostgreSQL check
  const isPgOpen = process.env.FORCE_PGLITE ? false : await checkPort(5432, '127.0.0.1', 400);

  if (isPgOpen && databaseUrl) {
    try {
      const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 1000 });
      await client.connect();
      await client.query('SELECT 1');
      await client.end();

      logger.info('Connected to local PostgreSQL server at ' + databaseUrl);
      prismaInstance = new PrismaClient();
      pgPoolInstance = new pg.Pool({ connectionString: databaseUrl, max: 10 });
      dbMode = 'POSTGRES';
      return;
    } catch {}
  }

  logger.warn('External PostgreSQL server not reachable. Initializing embedded PostgreSQL (PGlite) with persistence...');
  const prismaRoot = getRootPrismaDir();
  const dbDir = path.join(prismaRoot, 'pglite-data');
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  const pidFile = path.join(dbDir, 'postmaster.pid');
  if (fs.existsSync(pidFile)) {
    try { fs.unlinkSync(pidFile); } catch {}
  }

    pgliteInstance = new PGlite(dbDir);
    await pgliteInstance.waitReady;
    dbMode = 'PGLITE';

    // Apply all migrations (idempotent — IF NOT EXISTS or catch already-exists)
    const migrationsBase = path.join(prismaRoot, 'migrations');
    if (fs.existsSync(migrationsBase)) {
      const folders = fs.readdirSync(migrationsBase).sort();
      for (const folder of folders) {
        const mPath = path.join(migrationsBase, folder, 'migration.sql');
        if (fs.existsSync(mPath)) {
          const sql = fs.readFileSync(mPath, 'utf8');
          const lines = sql.split('\n');
          const stmts: string[] = [];
          let cur: string[] = [];
          for (const line of lines) {
            const t = line.trim();
            if (t.startsWith('--') && cur.length === 0) continue;
            cur.push(line);
            if (t.endsWith(';')) { stmts.push(cur.join('\n').trim()); cur = []; }
          }
          for (const stmt of stmts) {
            try { await pgliteInstance.query(stmt); } catch (_e: any) { /* table/type already exists */ }
          }
        }
      }
    }

    logger.info(`Embedded PostgreSQL engine initialized with persistent data at ${dbDir}`);
  }

export function getDbMode() {
  return dbMode;
}

export function getPGlite(): any {
  if (dbMode === 'POSTGRES' && pgPoolInstance) {
    return {
      query: async (sql: string, params?: any[]) => {
        const res = await pgPoolInstance!.query(sql, params);
        return { rows: res.rows };
      }
    };
  }
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    throw new Error('PostgreSQL pool not initialized in production');
  }
  if (!pgliteInstance) {
    const prismaRoot = getRootPrismaDir();
    const dbDir = path.join(prismaRoot, 'pglite-data');
    pgliteInstance = new PGlite(dbDir);
  }
  return pgliteInstance;
}

export async function withTransaction<T>(fn: (tx: { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> }) => Promise<T>): Promise<T> {
  if (dbMode === 'POSTGRES' && pgPoolInstance) {
    const client = await pgPoolInstance.connect();
    try {
      await client.query('BEGIN');
      const result = await fn({
        query: async (sql: string, params?: any[]) => {
          const r = await client.query(sql, params);
          return { rows: r.rows };
        },
      });
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
  const db = getPGlite();
  await db.query('BEGIN');
  try {
    const result = await fn(db);
    await db.query('COMMIT');
    return result;
  } catch (err) {
    await db.query('ROLLBACK').catch(() => {});
    throw err;
  }
}

export function getPrisma(): PrismaClient {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient();
  }
  return prismaInstance;
}

export async function resolveStoreId(storeId?: string): Promise<string> {
  if (storeId && storeId !== 'default') return storeId;
  const db = getPGlite();
  const r = await db.query(`SELECT id FROM "stores" WHERE "is_active" = true ORDER BY "created_at" ASC LIMIT 1`);
  const id = (r.rows[0] as any)?.id;
  if (!id) throw new Error('No active store found in database');
  return id;
}

