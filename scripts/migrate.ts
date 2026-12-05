// Applies Drizzle migrations using the schema-owner connection.
// Usage: npm run db:migrate            (DATABASE_URL_ADMIN)
//        npm run db:migrate -- --test  (TEST_DATABASE_URL_ADMIN)
import "dotenv/config";
import { readMigrationFiles } from "drizzle-orm/migrator";
import postgres from "postgres";
import { normalizeDatabaseUrl } from "../src/server/deployment/database-url";

/**
 * Applies the pending migrations with Drizzle's bookkeeping (one row per file in drizzle.__drizzle_migrations: its hash
 * and journal timestamp), but one transaction per file. Drizzle's own migrator runs every pending file in a single
 * transaction: on an empty database (tests, a clinic computer, a new Neon branch) that is every file since 0000, and the
 * locks taken by all those tables, triggers and policies at once exceed PostgreSQL's default lock table ("out of shared
 * memory"). Each file stays atomic, and a run that stops resumes at the first file not applied.
 */
export async function runMigrations(url: string) {
  const client = postgres(normalizeDatabaseUrl(url), {
    max: 1,
    prepare: false,
    connect_timeout: 30,
    onnotice: () => {},
    connection: { application_name: "cabinet-dentaire-migrate" },
  });
  try {
    const migrations = readMigrationFiles({ migrationsFolder: "./drizzle" });
    await client.unsafe("CREATE SCHEMA IF NOT EXISTS drizzle");
    await client.unsafe("CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)");
    const [last] = await client.unsafe<{ created_at: string }[]>("select created_at from drizzle.__drizzle_migrations order by created_at desc limit 1");
    const appliedUntil = last ? Number(last.created_at) : null;
    for (const migration of migrations) {
      if (appliedUntil !== null && appliedUntil >= migration.folderMillis) continue;
      await client.begin(async (tx) => {
        for (const statement of migration.sql) await tx.unsafe(statement);
        await tx.unsafe('insert into drizzle.__drizzle_migrations ("hash", "created_at") values ($1, $2)', [migration.hash, migration.folderMillis]);
      });
    }
  } finally {
    await client.end();
  }
}

// Runs when executed directly (tsx in dev, bundled migrate.mjs in the Docker image).
if (/migrate\.(ts|mjs)$/.test(process.argv[1] ?? "")) {
  const useTest = process.argv.includes("--test");
  const url = useTest ? process.env.TEST_DATABASE_URL_ADMIN : process.env.DATABASE_URL_ADMIN;
  if (!url) throw new Error("Admin database URL is not set");
  runMigrations(url)
    .then(() => console.log(`Migrations applied (${useTest ? "test" : "main"} database).`))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
