import pg from "pg";
import { readdir, readFile } from "node:fs/promises";
const db = new pg.Client({
  connectionString:
    process.env.DIRECT_DATABASE_URL ||
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.DATABASE_URL,
});
await db.connect();
try {
  await db.query("BEGIN");
  await db.query("SELECT pg_advisory_xact_lock(803918)");
  await db.query(
    "CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)",
  );
  for (const name of (await readdir("migrations"))
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    if (
      (await db.query("SELECT 1 FROM migrations WHERE name=$1", [name]))
        .rowCount
    )
      continue;
    await db.query(await readFile("migrations/" + name, "utf8"));
    await db.query("INSERT INTO migrations VALUES ($1)", [name]);
  }
  await db.query("COMMIT");
} finally {
  await db.end();
}
