import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<PGlite>;
  dbLocalMigrated?: Promise<void>;
  dbPostgresMigrated?: Promise<void>;
  dbMigrationStamp?: string;
};

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    await ensurePostgresMigrated();
    return (await cache.dbPool.query(text, params)).rows as T[];
  }
  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (published && !building) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    cache.dbLocalMigrated = undefined;
    throw error;
  });
  const db = await cache.dbLocal;
  // Next.js keeps this connection across reloads. Apply pending migrations
  // on the already-open database, not only when the file is first created.
  const stamp = (await migrationFiles()).join(",");
  if (cache.dbMigrationStamp !== stamp) {
    cache.dbLocalMigrated = undefined;
    cache.dbMigrationStamp = stamp;
  }
  cache.dbLocalMigrated ??= migrateLocal(db).catch((error: unknown) => {
    cache.dbLocalMigrated = undefined;
    throw error;
  });
  await cache.dbLocalMigrated;
  return (await db.query<T>(text, params)).rows;
}

async function migrationFiles(): Promise<string[]> {
  return (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
}

async function migrateLocal(db: PGlite): Promise<void> {
  await db.exec("create table if not exists schema_migrations (name text primary key)");
  const done = new Set(
    (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
  );
  for (const file of (await migrationFiles()).filter((name) => !done.has(name))) {
    const migration = await readFile(`migrations/${file}`, "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(migration);
      await tx.query("insert into schema_migrations (name) values ($1)", [file]);
    });
  }
  await db.exec("alter table parent_sessions add column if not exists left_at timestamptz");
}

async function ensurePostgresMigrated(): Promise<void> {
  cache.dbPostgresMigrated ??= migratePostgres().catch((error: unknown) => {
    cache.dbPostgresMigrated = undefined;
    throw error;
  });
  await cache.dbPostgresMigrated;
}

async function migratePostgres(): Promise<void> {
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED?.trim() || databaseUrl,
  });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock(7272741)");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set((await client.query("select name from schema_migrations")).rows.map((row) => row.name));
    for (const file of (await migrationFiles()).filter((name) => !done.has(name))) {
      await client.query("begin");
      try {
        await client.query(await readFile(`migrations/${file}`, "utf8"));
        await client.query("insert into schema_migrations (name) values ($1)", [file]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
    await client.query("alter table parent_sessions add column if not exists left_at timestamptz");
  } finally {
    await client.query("select pg_advisory_unlock(7272741)").catch(() => undefined);
    await client.end();
  }
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite(process.env.NODE_ENV === "production" ? undefined : ".pglite");
  try {
    await migrateLocal(db);
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
