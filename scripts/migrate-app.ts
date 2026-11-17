import "dotenv/config";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";

const applicationMigration = /^00(10|11|12|13|15|17|19|20|21|22|23|24)_.+\.sql$/;
const dryRun = process.argv.includes("--dry-run");

async function main() {
  const migrationDirectory = path.resolve(process.cwd(), "drizzle");
  const names = (await readdir(migrationDirectory)).filter(name => applicationMigration.test(name)).sort();
  const files = await Promise.all(names.map(async name => {
    const contents = await readFile(path.join(migrationDirectory, name), "utf8");
    return { name, contents, checksum: createHash("sha256").update(contents).digest("hex") };
  }));

  if (dryRun) {
    for (const file of files) console.log(`${file.name}  ${file.checksum}`);
    console.log("Dry run only; no database connection or changes were made.");
    return;
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");

  const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000, application_name: "cold-fever-schema-migrator" });
  try {
    const baseline = await pool.query(`SELECT
      to_regclass('public.users') AS users,
      to_regclass('public.products') AS products,
      to_regclass('public.orders') AS orders,
      to_regclass('public.dark_stores') AS dark_stores,
      to_regclass('public.store_inventory') AS store_inventory`);
    if (Object.values(baseline.rows[0]).some(value => value === null)) {
      throw new Error("Baseline schema is missing. On a new database, apply the Drizzle baseline migrations before application migrations.");
    }

    await pool.query(`CREATE TABLE IF NOT EXISTS public.cold_fever_app_migrations (
      filename text PRIMARY KEY,
      checksum char(64) NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT NOW()
    )`);

    for (const file of files) {
      const existing = await pool.query("SELECT checksum FROM public.cold_fever_app_migrations WHERE filename=$1", [file.name]);
      if (existing.rowCount) {
        if (existing.rows[0].checksum.trim() !== file.checksum) throw new Error(`Applied migration ${file.name} has changed; restore its original SQL before deploying.`);
        console.log(`Already applied: ${file.name}`);
        continue;
      }
      console.log(`Applying ${file.name}`);
      await pool.query(file.contents);
      await pool.query("INSERT INTO public.cold_fever_app_migrations (filename, checksum) VALUES ($1,$2)", [file.name, file.checksum]);
    }
  } finally {
    await pool.end();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Application migration failed");
  process.exitCode = 1;
});
