/**
 * One Postgres connection, whatever runs it: a Postgres server through node-postgres when given a
 * `postgres://` URL (the local PostgreSQL while building, Supabase in production), else PGlite, the
 * Postgres engine running inside Node, keeping its data in a folder, or in memory for ":memory:"
 * (the tests). The SQL is the same either way.
 */
import { mkdirSync } from "node:fs";
import type { Pool, PoolClient } from "pg";

export type Row = Record<string, unknown>;

export interface Db {
  readonly kind: "postgres" | "pglite";
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Several statements, no parameters. */
  exec(sql: string): Promise<void>;
  /** Runs fn in one transaction; queries made through its argument are part of it. */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export const isPostgresUrl = (target: string) => /^postgres(ql)?:\/\//i.test(target);

/** poolMax: connections to a Postgres server at most (default 5); the public site takes 1 per server instance. */
export async function openDb(target: string, opts: { poolMax?: number } = {}): Promise<Db> {
  if (isPostgresUrl(target)) {
    const { default: pg } = await import("pg");
    const pool = new pg.Pool({ connectionString: target, max: opts.poolMax ?? 5 });
    const on = (c: Pool | PoolClient): Omit<Db, "tx" | "close"> => ({
      kind: "postgres",
      query: async <T>(sql: string, params?: unknown[]) => (await c.query(sql, params)).rows as T[],
      exec: async (sql: string) => void (await c.query(sql)),
    });
    const db: Db = {
      ...on(pool),
      tx: async (fn) => {
        const client = await pool.connect();
        try {
          await client.query("begin");
          const inner: Db = { ...on(client), tx: (f) => f(inner), close: async () => {} };
          const v = await fn(inner);
          await client.query("commit");
          return v;
        } catch (e) {
          await client.query("rollback");
          throw e;
        } finally {
          client.release();
        }
      },
      close: () => pool.end(),
    };
    return db;
  }
  const { PGlite } = await import("@electric-sql/pglite");
  if (target !== ":memory:") mkdirSync(target, { recursive: true });
  const lite = await PGlite.create(target === ":memory:" ? undefined : target);
  type Q = { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>; exec: (sql: string) => Promise<unknown> };
  const on = (c: Q): Omit<Db, "tx" | "close"> => ({
    kind: "pglite",
    query: async <T>(sql: string, params?: unknown[]) => (await c.query(sql, params)).rows as T[],
    exec: async (sql: string) => void (await c.exec(sql)),
  });
  const db: Db = {
    ...on(lite),
    tx: (fn) =>
      lite.transaction(async (t) => {
        const inner: Db = { ...on(t), tx: (f) => f(inner), close: async () => {} };
        return fn(inner);
      }),
    close: () => lite.close(),
  };
  return db;
}
