import { sources, syncSources } from "./preparation-import";
import pg from "pg";
import { execFileSync } from "node:child_process";
import { constants, lstatSync } from "node:fs";
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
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
const args = process.argv.slice(2);
const scan = args.includes("--scan-archive");
const dry = args.includes("--dry-run");
const file =
  args.find((a) => !a.startsWith("--")) ??
  (scan ? "private/customer-index.json" : undefined);
if (!file) throw Error("Provide the JSON snapshot path");
const output = resolve(file);
const readers = resolve("private/readers");
const parserEnv = {
  NODE_ENV: process.env.NODE_ENV,
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  LANG: process.env.LANG,
  MIN_ARCHIVE_YEAR: process.env.MIN_ARCHIVE_YEAR,
  ARCHIVE_PATH: process.env.ARCHIVE_PATH,
  ACCOUNTING_FOP_PATH: process.env.ACCOUNTING_FOP_PATH,
  ACCOUNTING_TOV_PATH: process.env.ACCOUNTING_TOV_PATH,
  ANTIWORDHOME: process.env.ANTIWORDHOME,
  PYTHONPATH: [readers, process.env.PYTHONPATH].filter(Boolean).join(":"),
  ...(lstatSync(join(readers, "usr/bin/antiword"), { throwIfNoEntry: false })
    ? {
        PATH: join(readers, "usr/bin") + ":" + process.env.PATH,
        ANTIWORDHOME: join(readers, "usr/share/antiword"),
      }
    : {}),
};

let archive: string | undefined;
if (scan) {
  const path = process.env.ARCHIVE_PATH;
  if (!path?.trim()) throw Error("Set ARCHIVE_PATH in .env.local");
  archive = resolve(path);
  if (!(await stat(archive).catch(() => undefined))?.isDirectory()) {
    throw Error(`ARCHIVE_PATH is not an accessible directory: ${archive}`);
  }
  await access(archive, constants.R_OK | constants.X_OK);
  if (!dry && lstatSync(output, { throwIfNoEntry: false })?.isDirectory()) {
    throw Error(`The index output path is a directory: ${output}`);
  }
}

const connectionString =
  process.env.DIRECT_DATABASE_URL ||
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.DATABASE_URL;
const url = URL.parse(connectionString ?? "");
if (
  !url ||
  !["postgresql:", "postgres:"].includes(url.protocol) ||
  !url.pathname.startsWith("/") ||
  url.pathname === "/" ||
  !(url.hostname || url.searchParams.get("host"))
) {
  throw Error(
    "Set a PostgreSQL connection URL with a host and database name in .env.local (DIRECT_DATABASE_URL, DATABASE_URL_UNPOOLED, or DATABASE_URL)",
  );
}
const db = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000 });
await db.connect();
let staging: string | undefined;
try {
  await db.query("SELECT pg_advisory_lock(803919)");
  // Scan inside the import lock so concurrent runs cannot apply scans out of order.
  const json = archive
    ? execFileSync(
        process.env.PYTHON || "python3",
        [
          "-X",
          "utf8",
          "scripts/scan.py",
          output,
          ...(args.includes("--full") ? ["--full"] : []),
        ],
        {
          env: parserEnv,
          encoding: "utf8",
          maxBuffer: Infinity,
          stdio: ["ignore", "pipe", "inherit"],
        },
      )
    : await readFile(output, "utf8");
  const data = z
    .object({
      version: z.literal(1),
      entries: z.array(entry),
      sources: sources.optional(),
      minYear: z.number().int().min(1000).max(9999).optional(),
    })
    .parse(JSON.parse(json));
  // Only a freshly generated scan can authorize retiring excluded years.
  const minimum = scan ? data.minYear : 0;
  if (minimum === undefined || data.entries.some((r) => r.year < minimum))
    throw Error("Invalid archive year scope");
  if (!data.entries.length)
    throw Error("Archive index is empty. Check the archive path and mount.");

  await db.query("BEGIN");
  await db.query(
    "LOCK TABLE source_entries,preparation_sources IN SHARE ROW EXCLUSIVE MODE",
  );
  await db.query(
    "CREATE TEMP TABLE incoming (id text PRIMARY KEY, meta jsonb NOT NULL) ON COMMIT DROP",
  );
  await db.query(
    "INSERT INTO incoming SELECT x->>'id',x FROM jsonb_array_elements($1::jsonb) x",
    [JSON.stringify(data.entries)],
  );
  if (process.env.ALLOW_ARCHIVE_SHRINK !== "1") {
    const { rows } = await db.query<{
      year: string;
      missing: number;
      active: number;
    }>(
      `SELECT source_entries.meta->>'year' AS year,
              count(*) FILTER (WHERE incoming.id IS NULL)::int AS missing,
              count(*)::int AS active
       FROM source_entries LEFT JOIN incoming USING (id)
       WHERE source_entries.active AND (source_entries.meta->>'year')::int >= $1
       GROUP BY 1
       HAVING count(*) FILTER (WHERE incoming.id IS NULL) * 2 > count(*)
       ORDER BY 1`,
      [minimum],
    );
    if (rows.length) {
      const losses = rows.map(
        ({ year, missing, active }) => `${year}: ${missing}/${active} missing`,
      );
      throw Error(
        `Possible incomplete archive (${losses.join(", ")}). Check the mount and archive. For intentional removals, rerun with ALLOW_ARCHIVE_SHRINK=1.`,
      );
    }
  }
  const {
    rows: [{ added }],
  } = await db.query<{ added: number }>(
    "SELECT count(*)::int AS added FROM incoming LEFT JOIN source_entries USING (id) WHERE source_entries.id IS NULL",
  );
  const reports =
    scan && data.sources ? await syncSources(db, data.sources, minimum) : [];
  if (scan && !dry) {
    await mkdir(dirname(output), { recursive: true });
    staging = join(
      await mkdtemp(join(dirname(output), ".customer-index-")),
      "snapshot.json",
    );
    await writeFile(staging, json + "\n", { mode: 0o600 });
  }
  const updated = await db.query(
    "INSERT INTO source_entries(id,meta) SELECT id,meta FROM incoming ON CONFLICT(id) DO UPDATE SET active=true, meta=excluded.meta WHERE NOT source_entries.active OR source_entries.meta<>excluded.meta",
  );
  const missing = await db.query(
    "UPDATE source_entries SET active=false WHERE active AND NOT EXISTS(SELECT FROM incoming WHERE incoming.id=source_entries.id)",
  );
  await db.query(dry ? "ROLLBACK" : "COMMIT");
  if (staging) await rename(staging, output);
  for (const report of reports) console.log(report);
  const scanned = data.entries.length;
  const changed = updated.rowCount ?? 0;
  const warnings = data.entries.reduce(
    (total, row) => total + row.warnings.length,
    0,
  );
  console.log(
    `${dry ? "Dry run" : "Index synchronized"} — scanned: ${scanned}, added: ${added}, updated: ${changed - added}, unchanged: ${scanned - changed}, inactive: ${missing.rowCount}, warnings: ${warnings}`,
  );
} finally {
  await db.end();
  if (staging) await rm(dirname(staging), { recursive: true, force: true });
}
