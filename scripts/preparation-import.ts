import { z } from "zod";
import type pg from "pg";
import {
  known,
  sourceSchema,
  type Source,
  type Field,
} from "../src/lib/preparation";

const count = z.number().int().nonnegative();
export const sources = z.partialRecord(
  z.enum(["protocol", "fop", "tov"]),
  z.object({
    rows: z.array(sourceSchema),
    stats: z.object({
      scanned: count,
      cached: count,
      parsed: count,
      warnings: count,
      failures: count,
    }),
  }),
);

function retainPrevious(row: Source, old: Source) {
  const prior = new Map(old.files.map((f) => [f.path, f]));
  for (const file of row.files) {
    const last = prior.get(file.path);
    if (!last) continue;
    for (const field of Object.keys(file.dates) as Field[]) {
      const value = last.previous?.[field] ?? last.dates[field];
      if (value && known(value) && !known(file.dates[field]!)) {
        file.previous ??= {};
        file.previous[field] = value;
      }
    }
  }
}

export async function syncSources(
  db: pg.Client,
  data: z.infer<typeof sources>,
  minimum: number,
) {
  const reports = [];
  for (const [archive, { rows, stats }] of Object.entries(data)) {
    const existing = await db.query<{ meta: Source; active: boolean }>(
      "SELECT meta,active FROM preparation_sources WHERE archive=$1",
      [archive],
    );
    const old = new Map(existing.rows.map((x) => [x.meta.id, x]));
    const ids = new Set(rows.map((r) => r.id));
    if (
      rows.some((r) => r.archive !== archive || r.year < minimum) ||
      ids.size !== rows.length
    )
      throw Error("Invalid preparation source");
    if (
      !rows.length &&
      (archive !== "protocol" || existing.rows.some((x) => x.active))
    )
      throw Error(archive + " index is empty");
    const years = new Map<number, { active: number; missing: number }>();
    for (const { active, meta } of existing.rows) {
      if (!active || meta.year < minimum) continue;
      const counts = years.get(meta.year) ?? { active: 0, missing: 0 };
      counts.active++;
      if (!ids.has(meta.id)) counts.missing++;
      years.set(meta.year, counts);
    }
    for (const [year, c] of years)
      if (c.missing * 2 > c.active && process.env.ALLOW_ARCHIVE_SHRINK !== "1")
        throw Error("Possible incomplete archive " + archive + " " + year);
    let added = 0;
    for (const row of rows) {
      const last = old.get(row.id);
      if (last) retainPrevious(row, last.meta);
      else added++;
    }
    const changed = await db.query(
      `INSERT INTO preparation_sources(id,archive,meta)
 SELECT x->>'id',$1,x FROM jsonb_array_elements($2::jsonb) x
 ON CONFLICT(id) DO UPDATE SET active=true,meta=excluded.meta
 WHERE NOT preparation_sources.active OR preparation_sources.meta<>excluded.meta`,
      [archive, JSON.stringify(rows)],
    );
    const inactive = await db.query(
      "UPDATE preparation_sources SET active=false WHERE active AND archive=$1 AND NOT(id=ANY($2::text[]))",
      [archive, [...ids]],
    );
    const writes = changed.rowCount ?? 0;
    reports.push(
      `${archive} — sources: ${rows.length}, scanned: ${stats.scanned}, parsed: ${stats.parsed}, cached: ${stats.cached}, added: ${added}, updated: ${writes - added}, unchanged: ${rows.length - writes}, inactive: ${inactive.rowCount}, warnings: ${stats.warnings}, failures: ${stats.failures}`,
    );
  }
  return reports;
}
