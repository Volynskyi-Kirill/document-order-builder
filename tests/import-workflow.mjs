import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import pg from "pg";
import { randomUUID } from "node:crypto";
const url = process.env.TEST_DATABASE_URL;
if (!url) throw Error("Provide TEST_DATABASE_URL for a disposable database");
const schema = "index_test_" + randomUUID().replaceAll("-", "");
const testUrl = new URL(url);
testUrl.searchParams.set("options", "-c search_path=" + schema);
const db = new pg.Client({ connectionString: url });
await db.connect();
const dir = await mkdtemp(join(tmpdir(), "bureau-scan-"));
try {
  await db.query("CREATE SCHEMA " + schema);
  await db.query("SET search_path TO " + schema);
  const env = { ...process.env, DIRECT_DATABASE_URL: testUrl.href };
  const run = (args) =>
    execFileSync(process.execPath, args, { env, encoding: "utf8" });
  run(["scripts/migrate.mjs"]);
  const root = join(dir, "archive"),
    folder = join(root, "2025", "24 Тест 7 212-214"),
    out = join(dir, "index.json");
  await mkdir(folder, { recursive: true });
  const scan = () =>
    execFileSync(process.env.PYTHON || "python3", [
      "scripts/index_folders.py",
      root,
      "--out",
      out,
    ]);
  const load = (...args) =>
    run(["--import", "tsx", "scripts/import.ts", out, ...args]);
  scan();
  load("--dry-run");
  assert.equal((await db.query("SELECT FROM source_entries")).rowCount, 0);
  load();
  const id = randomUUID();
  await db.query("INSERT INTO customers VALUES($1,'Тест')", [id]);
  await db.query(
    "UPDATE source_entries SET aliases=ARRAY['Псевдоним'],customer_id=$1",
    [id],
  );
  assert.match(load(), /insertedOrUpdated: 0/);
  await rm(folder, { recursive: true });
  scan();
  load();
  const {
    rows: [r],
  } = await db.query("SELECT * FROM source_entries");
  assert.equal(r.active, false);
  assert.equal(r.customer_id, id);
  assert.deepEqual(r.aliases, ["Псевдоним"]);
  console.log(
    "Passed metadata scan, dry run, repeated import, preserved associations and missing folder handling.",
  );
} finally {
  await db.query("DROP SCHEMA " + schema + " CASCADE");
  await db.end();
  await rm(dir, { recursive: true, force: true });
}
