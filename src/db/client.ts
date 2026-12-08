// One database handle for the app. With DATABASE_URL set (Vercel, Neon), it is a Neon pool.
// Without it (a laptop, tests), it is PGlite in memory, migrated and loaded with demo data, so the
// app runs with nothing set up. Production refuses to start without DATABASE_URL.

import * as schema from "./schema";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import path from "node:path";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Kept on globalThis: Next bundles pages and API routes separately, and the demo database must be
// one database for both, not one per bundle.
const g = globalThis as unknown as { __mygcoflaDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!g.__mygcoflaDb) g.__mygcoflaDb = open();
  return g.__mygcoflaDb;
}

async function open(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-serverless");
    const { attachDatabasePool } = await import("@vercel/functions");
    // A small pool, kept between requests on Fluid compute. attachDatabasePool lets Vercel close idle
    // connections before the instance suspends, so none are left hanging open on Neon.
    const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000 });
    attachDatabasePool(pool);
    return drizzle(pool, { schema }) as unknown as Db;
  }
  if (process.env.VERCEL_ENV === "production") throw new Error("DATABASE_URL is not set for production.");
  const db = await memoryDb();
  const { seedDemo } = await import("./seed");
  await seedDemo(db);
  return db;
}

// A fresh in-memory database with every migration applied. Tests call this directly.
export async function memoryDb(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return db as unknown as Db;
}
