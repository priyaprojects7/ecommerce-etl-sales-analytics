import "server-only";
import { neon } from "@neondatabase/serverless";

let cachedSql: ReturnType<typeof neon> | null = null;

export function getDb() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured. Add the Neon connection string to the server environment.");
  if (!cachedSql) cachedSql = neon(connectionString);
  return cachedSql;
}

export async function checkDbConnection() {
  const sql = getDb();
  const rows = await sql`select now() as database_time`;
  return { connected: true, databaseTime: rows[0]?.database_time ?? null };
}
