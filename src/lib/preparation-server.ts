import { isDeepStrictEqual } from "node:util";
import { db } from "./server";
import { ready, type Preparation, type Source } from "./preparation";

export async function listSources() {
  const { rows } =
    await db.query(`SELECT s.meta-'files' AS info,s.aliases || coalesce(d.aliases,'{}'::text[]) AS aliases,coalesce(s.customer_id,d.customer_id) AS customer_id,c.name AS customer,
 s.meta#>>'{files,0,extracted}' AS extracted,
 jsonb_path_exists(s.meta,'$.files[*].previous') AS stale,
 s.meta#>>'{files,0,customer}' AS detected, s.meta#>>'{files,0,numbers,invoice}' AS invoice, s.meta#>>'{files,0,numbers,act}' AS act
 FROM preparation_sources s
 LEFT JOIN source_entries d ON s.archive='protocol' AND d.active AND d.meta->>'path'=s.meta->>'path'
 LEFT JOIN customers c ON c.id=coalesce(s.customer_id,d.customer_id) WHERE s.active`);
  return rows.map(({ info, detected, aliases, invoice, act, ...rest }) => ({
    ...info,
    ...rest,
    aliases: [...aliases, detected, invoice, act].filter(Boolean),
  }));
}

export async function savePreparation(
  body: Preparation,
  version: number | null,
  removed: string[],
) {
  const client = await db.connect();
  let committed = false;
  try {
    await client.query("BEGIN");
    const {
      rows: [current],
    } = await client.query(
      "SELECT body,version,completed FROM orders WHERE id=$1 FOR UPDATE",
      [body.id],
    );
    if (current && current.body.kind !== "preparation") return 409;
    const old: Preparation | undefined = current?.body;
    if (
      current &&
      (version === null || current.version === version) &&
      isDeepStrictEqual(old, body)
    )
      return 200;
    if ((current?.version ?? null) !== version) return 409;
    // A partial draft or payload must never silently delete a saved source.
    const incoming = new Set(body.entries.map((e) => e.source.id));
    const missing = new Set(
      old?.entries
        .filter((e) => !incoming.has(e.source.id))
        .map((e) => e.source.id),
    );
    if (
      missing.size !== removed.length ||
      !removed.every((id) => missing.delete(id))
    )
      return 409;
    const added = body.entries.filter(
      (e) => !old?.entries.some((o) => o.source.id === e.source.id),
    );
    const { rows } = await client.query<{ meta: Source }>(
      "SELECT meta FROM preparation_sources WHERE active AND id=ANY($1::text[]) FOR SHARE",
      [added.map((e) => e.source.id)],
    );
    const retained: string[] = [];
    for (const e of body.entries) {
      const prior = old?.entries.find((o) => o.source.id === e.source.id);
      if (
        !isDeepStrictEqual(
          e.source,
          prior?.source ?? rows.find((r) => r.meta.id === e.source.id)?.meta,
        )
      )
        return 412;
      for (const item of e.items) {
        const before = prior?.items.find((i) => i.field === item.field);
        if (before && before.id !== item.id) return 400;
        if (
          before &&
          isDeepStrictEqual({ ...before, suggested: item.suggested }, item) &&
          current.completed.includes(item.id)
        )
          retained.push(item.id);
      }
    }
    if (old) {
      await client.query(
        "INSERT INTO revisions(order_id,version,body) VALUES($1,$2,$3)",
        [body.id, version, old],
      );
      await client.query(
        "UPDATE orders SET body=$1,completed=$2,status='CLARIFY',version=version+1 WHERE id=$3",
        [body, retained, body.id],
      );
    } else {
      const inserted = await client.query(
        "INSERT INTO orders(id,body,status) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [
          body.id,
          body,
          body.entries.every((e) => e.items.every(ready)) ? "NEW" : "CLARIFY",
        ],
      );
      if (!inserted.rowCount) return 409;
    }
    await client.query("COMMIT");
    committed = true;
    return 200;
  } finally {
    try {
      if (!committed) await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  }
}
