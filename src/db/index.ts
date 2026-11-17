import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

function integerSetting(name: string, fallback: number) {
  const value = Number(process.env[name] ?? fallback);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: integerSetting("DB_POOL_MAX", 10),
  connectionTimeoutMillis: integerSetting("DB_CONNECT_TIMEOUT_MS", 5000),
  idleTimeoutMillis: integerSetting("DB_IDLE_TIMEOUT_MS", 30000),
  application_name: "cold-fever-otc-api",
});

pool.on("error", (error: Error) => {
  console.error("Unexpected PostgreSQL pool error:", error.message);
});

export const db = drizzle(pool, { schema });

export { pool };
