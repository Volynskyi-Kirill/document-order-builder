import pg from "pg";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { z } from "zod";
const n = z.number().int().nonnegative().nullable();
const entry = z
  .object({
    id: z.string(),
    year: z.number().int(),
    original: z.string().min(1),
    displayName: z.string().min(1),
    objectNumber: z.string().nullable(),
    first: n,
    last: n,
    count: n,
    path: z.string(),
    warnings: z.array(z.string()),
    annotation: z.string().nullable(),
  })
  .refine(
    (r) =>
      r.path === r.year + "/" + r.original &&
      r.id === createHash("sha256").update(r.path).digest("hex") &&
      !/[\\/]/.test(r.original),
  );
const file = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (!file) throw Error("Provide the JSON snapshot path");
const data = z
  .object({ version: z.literal(1), entries: z.array(entry) })
  .parse(JSON.parse(await readFile(file, "utf8")));
const db = new pg.Client({
  connectionString:
    process.env.DIRECT_DATABASE_URL ||
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.DATABASE_URL,
});
await db.connect();
try {
  await db.query("BEGIN");
  await db.query("LOCK TABLE source_entries IN SHARE ROW EXCLUSIVE MODE");
  await db.query(
    "CREATE TEMP TABLE incoming (id text PRIMARY KEY, meta jsonb NOT NULL) ON COMMIT DROP",
  );
  await db.query(
    "INSERT INTO incoming SELECT x->>'id',x FROM jsonb_array_elements($1::jsonb) x",
    [JSON.stringify(data.entries)],
  );
  const updated = await db.query(
    "INSERT INTO source_entries(id,meta) SELECT id,meta FROM incoming ON CONFLICT(id) DO UPDATE SET active=true, meta=excluded.meta WHERE NOT source_entries.active OR source_entries.meta<>excluded.meta",
  );
  const missing = await db.query(
    "UPDATE source_entries SET active=false WHERE active AND NOT EXISTS(SELECT FROM incoming WHERE incoming.id=source_entries.id)",
  );
  const dry = process.argv.includes("--dry-run");
  await db.query(dry ? "ROLLBACK" : "COMMIT");
  console.log({
    dryRun: dry,
    insertedOrUpdated: updated.rowCount,
    markedInactive: missing.rowCount,
  });
} finally {
  await db.end();
}
