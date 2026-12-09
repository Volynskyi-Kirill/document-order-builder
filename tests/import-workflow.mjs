import { execFileSync } from "node:child_process";
import {
  copyFile,
  mkdtemp,
  mkdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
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
  execFileSync(process.execPath, ["scripts/migrate.mjs"], {
    env: { ...process.env, DIRECT_DATABASE_URL: testUrl.href },
  });
  const project = join(dir, "project");
  const root = join(dir, "Архив заказчиков");
  const folder = join(root, "2025", "24 Тест 7 212-214");
  const out = join(project, "private", "customer-index.json");
  await mkdir(folder, { recursive: true });
  await mkdir(join(root, "2025", "25 Тест 215"));
  await mkdir(join(root, "2024", "Без номера"), { recursive: true });
  await mkdir(project);
  for (const file of ["Makefile", "package.json"]) {
    await copyFile(file, join(project, file));
  }
  for (const directory of ["scripts", "node_modules"]) {
    await symlink(join(process.cwd(), directory), join(project, directory));
  }
  await writeFile(
    join(project, ".env.local"),
    `ARCHIVE_PATH="${root}"\nDIRECT_DATABASE_URL="${testUrl.href}"\n`,
  );
  const env = { ...process.env };
  for (const key of [
    "ARCHIVE_PATH",
    "DIRECT_DATABASE_URL",
    "DATABASE_URL_UNPOOLED",
    "DATABASE_URL",
    "ALLOW_ARCHIVE_SHRINK",
  ]) {
    delete env[key];
  }
  const make = (target, overrides) =>
    execFileSync("make", [target], {
      cwd: project,
      env: { ...env, ...overrides },
      encoding: "utf8",
      stdio: "pipe",
    });
  const fails = (target, message, overrides) =>
    assert.throws(
      () => make(target, overrides),
      (error) => {
        assert.match(error.stderr, message);
        return true;
      },
    );

  assert.match(make("help"), /make index-dry/);
  fails("index", /ARCHIVE_PATH/, { ARCHIVE_PATH: join(dir, "missing") });
  fails("index-dry", /PostgreSQL connection URL/, {
    DIRECT_DATABASE_URL: "invalid",
  });
  assert.match(
    make("index-dry"),
    /scanned: 3, added: 3, updated: 0, unchanged: 0, inactive: 0, warnings: 2/,
  );
  assert.equal((await db.query("SELECT FROM source_entries")).rowCount, 0);
  await assert.rejects(readFile(out), { code: "ENOENT" });
  assert.match(make("index"), /scanned: 3, added: 3/);
  const snapshot = await readFile(out, "utf8");
  assert.match(snapshot, /24 Тест 7 212-214/);
  const customerId = randomUUID();
  const orderId = randomUUID();
  await db.query("INSERT INTO customers VALUES($1,'Тест')", [customerId]);
  await db.query("INSERT INTO orders(id, body) VALUES($1, $2)", [
    orderId,
    { customerId },
  ]);
  await db.query(
    "UPDATE source_entries SET aliases=ARRAY['Псевдоним'],customer_id=$1 WHERE meta->>'original'=$2",
    [customerId, "24 Тест 7 212-214"],
  );

  assert.match(
    make("index"),
    /added: 0, updated: 0, unchanged: 3, inactive: 0/,
  );
  await db.query(
    'UPDATE source_entries SET meta = meta || \'{"displayName":"old"}\'',
  );
  fails("index", /Command failed/, { PYTHON: "false" });
  assert.equal(await readFile(out, "utf8"), snapshot);
  assert.equal(
    (
      await db.query(
        "SELECT FROM source_entries WHERE meta->>'displayName'='old'",
      )
    ).rowCount,
    3,
  );
  assert.match(
    make("index-dry"),
    /added: 0, updated: 3, unchanged: 0, inactive: 0/,
  );
  assert.equal(
    (
      await db.query(
        "SELECT FROM source_entries WHERE meta->>'displayName'='old'",
      )
    ).rowCount,
    3,
  );
  assert.match(
    make("index"),
    /added: 0, updated: 3, unchanged: 0, inactive: 0/,
  );

  const empty = join(dir, "Пустой архив");
  await mkdir(empty);
  fails("index", /index is empty/, {
    ARCHIVE_PATH: empty,
    ALLOW_ARCHIVE_SHRINK: "1",
  });
  await rm(join(root, "2024"), { recursive: true });
  fails("index", /Possible incomplete archive.*2024: 1\/1 missing/);
  assert.equal(await readFile(out, "utf8"), snapshot);
  assert.equal(
    (await db.query("SELECT FROM source_entries WHERE active")).rowCount,
    3,
  );
  await mkdir(join(root, "2024", "Без номера"), { recursive: true });
  await rm(folder, { recursive: true });
  assert.match(
    make("index-dry"),
    /added: 0, updated: 0, unchanged: 2, inactive: 1/,
  );
  assert.equal(
    (await db.query("SELECT FROM source_entries WHERE active")).rowCount,
    3,
  );
  assert.equal(await readFile(out, "utf8"), snapshot);
  assert.match(
    make("index"),
    /added: 0, updated: 0, unchanged: 2, inactive: 1/,
  );
  const {
    rows: [r],
  } = await db.query("SELECT * FROM source_entries WHERE customer_id=$1", [
    customerId,
  ]);
  assert.equal(r.active, false);
  assert.deepEqual(r.aliases, ["Псевдоним"]);
  const order = await db.query("SELECT body FROM orders WHERE id=$1", [
    orderId,
  ]);
  assert.deepEqual(order.rows[0].body, { customerId });
  await mkdir(folder);
  assert.match(
    make("index"),
    /added: 0, updated: 1, unchanged: 2, inactive: 0/,
  );
  console.log(
    "Passed Makefile indexing, dry-run rollback, stale snapshot protection, archive guards, idempotency, aliases, associations, and order preservation.",
  );
} finally {
  await db.query("DROP SCHEMA " + schema + " CASCADE");
  await db.end();
  await rm(dir, { recursive: true, force: true });
}
