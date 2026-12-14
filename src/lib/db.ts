import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * Database access.
 *
 * DATABASE_URL=postgres://user:pass@host:5432/famora  -> real PostgreSQL (production)
 * DATABASE_URL=pglite:./.data/db                       -> built-in local database (testing, no install needed)
 */

type Row = Record<string, unknown>;
interface Driver {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
}

async function createDriver(): Promise<Driver> {
  const url = process.env.DATABASE_URL || "pglite:./.data/db";

  if (url.startsWith("pglite:")) {
    const { PGlite } = await import("@electric-sql/pglite");
    const dir = url.slice("pglite:".length) || "./.data/db";
    fs.mkdirSync(path.dirname(path.resolve(/*turbopackIgnore: true*/ dir)), { recursive: true });
    const lite = new PGlite(dir);
    return {
      async query<T>(sql: string, params: unknown[] = []) {
        const res = await lite.query(sql, params);
        return res.rows as T[];
      },
      async exec(sql: string) {
        await lite.exec(sql);
      },
    };
  }

  const { Pool } = await import("pg");
  const pool = new Pool({
    connectionString: url,
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
  });
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      const res = await pool.query(sql, params);
      return res.rows as T[];
    },
    async exec(sql: string) {
      await pool.query(sql);
    },
  };
}

const globalForDb = globalThis as unknown as { famoraDb?: Promise<Driver> };

async function init(): Promise<Driver> {
  const driver = await createDriver();
  const schema = fs.readFileSync(path.join(process.cwd(), "db", "schema.sql"), "utf8");
  await driver.exec(schema);
  return driver;
}

function getDriver(): Promise<Driver> {
  if (!globalForDb.famoraDb) globalForDb.famoraDb = init();
  return globalForDb.famoraDb;
}

export async function query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = await getDriver();
  return db.query<T>(sql, params);
}

export async function queryOne<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}
