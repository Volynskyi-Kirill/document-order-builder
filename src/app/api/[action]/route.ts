import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db, identity, login, logout, draftSecret } from "@/lib/server";
import type { Choice } from "@/lib/client";
import {
  bodySchema,
  protocolRange,
  type Body,
  type Role,
  type RecordView,
} from "@/lib/order";
import { compareNumbers } from "@/lib/source-list";
import { listSources, savePreparation } from "@/lib/preparation-server";
import { preparationSchema, ready } from "@/lib/preparation";
import type { OrderBody } from "@/lib/order";
import { statuses } from "@/config/catalog";
type Ctx = { params: Promise<{ action: string }> };
const naturalOrder = new Intl.Collator("ru", { numeric: true });
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
type SourceMeta = {
  year?: number | string | null;
  objectNumber?: string | null;
  first?: number | string | null;
  last?: number | string | null;
};
function extractSourceMeta(meta: SourceMeta) {
  const number =
    typeof meta.objectNumber === "string" && meta.objectNumber.trim()
      ? meta.objectNumber.trim()
      : undefined;
  const rawYear =
    meta.year !== null && meta.year !== undefined
      ? String(meta.year).trim()
      : "";
  const folderYear = /^[0-9]{4}$/.test(rawYear) ? rawYear : undefined;
  const protocols = protocolRange(meta.first, meta.last) ?? undefined;
  return { number, folderYear, protocols };
}
async function hydrateBodies(all: OrderBody[]) {
  const bodies = all.filter((b): b is Body => "emails" in b);
  const sources = new Set<string>();
  const needsMeta = (entry: {
    source: string | null;
    number?: string | null;
    folderYear?: string | null;
    protocols?: string | null;
  }) =>
    !!entry.source &&
    (entry.number === undefined ||
      entry.folderYear === undefined ||
      entry.protocols === undefined);
  for (const body of bodies) {
    if (needsMeta(body.customer) && body.customer.source)
      sources.add(body.customer.source);
    for (const obj of body.objects) {
      if (needsMeta(obj) && obj.source) sources.add(obj.source);
    }
  }
  if (!sources.size) return;
  const { rows } = await db.query<{ id: string; meta: SourceMeta }>(
    "SELECT id, meta FROM source_entries WHERE id = ANY($1::text[])",
    [[...sources]],
  );
  const byId = new Map(
    rows.map((row) => [row.id, extractSourceMeta(row.meta)]),
  );
  const apply = (entry: {
    source: string | null;
    number?: string | null;
    folderYear?: string | null;
    protocols?: string | null;
  }) => {
    if (!entry.source) return;
    const found = byId.get(entry.source);
    if (!found) return;
    if (entry.number === undefined && found.number) entry.number = found.number;
    if (entry.folderYear === undefined && found.folderYear)
      entry.folderYear = found.folderYear;
    if (entry.protocols === undefined && found.protocols)
      entry.protocols = found.protocols;
  };
  for (const body of bodies) {
    apply(body.customer);
    for (const obj of body.objects) apply(obj);
  }
}
function present(row: RecordView<OrderBody>, role: Role) {
  if (role === "requester") delete row.internal_note;
  return row;
}
async function searchCustomers(q: URLSearchParams, yearsOnly: boolean) {
  const term = (q.get("q") ?? "").trim().slice(0, 400);
  const year = q.get("year") || "";
  let stage: "session" | "query" = "session";
  try {
    if (!(await identity())) return json({}, 401);
    stage = "query";
    if (yearsOnly) {
      const { rows } = await db.query<{ year: string }>(
        `SELECT DISTINCT meta->>'year' AS year
         FROM source_entries
         WHERE active AND meta->>'year' ~ '^[0-9]{4}$'
         ORDER BY year DESC`,
      );
      const years = rows.map(({ year }) => year);
      const configured = process.env.DEFAULT_FOLDER_YEAR?.trim() ?? "";
      return json({
        years,
        defaultYear: years.includes(configured) ? configured : (years[0] ?? ""),
      });
    }
    const { rows } = await db.query<
      Choice & { first?: string | null; last?: string | null }
    >(
      `WITH choices AS (
        SELECT s.id AS source, c.id, COALESCE(c.name, s.meta->>'displayName') AS name,
               s.meta->>'displayName' AS object, s.meta->>'original' AS original,
               s.meta->>'year' AS year, s.meta->>'objectNumber' AS num,
               s.meta->>'first' AS first, s.meta->>'last' AS last, s.aliases
        FROM source_entries s
        LEFT JOIN customers c ON c.id = s.customer_id
        WHERE s.active
        UNION ALL
        SELECT NULL, c.id, c.name, c.name, NULL, '', '', NULL, NULL, ARRAY[]::text[]
        FROM customers c
        WHERE NOT EXISTS (SELECT FROM source_entries s WHERE s.customer_id = c.id)
      )
      SELECT * FROM choices
      WHERE ($2 = '' OR year = $2)
        AND ($1 = '' OR num = $1 OR strpos(
          lower(concat_ws(' ', name, object, original, array_to_string(aliases, ' '))),
          lower($1)
        ) > 0)`,
      [term, year],
    );
    const result: Choice[] = rows.map(({ first, last, ...choice }) => ({
      ...choice,
      protocols: protocolRange(first, last),
    }));
    result.sort(
      (a, b) =>
        naturalOrder.compare(b.year, a.year) ||
        compareNumbers(a.num, b.num) ||
        naturalOrder.compare(a.object, b.object) ||
        (a.source ?? a.id ?? "").localeCompare(b.source ?? b.id ?? ""),
    );
    return json(result);
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : null;
    console.error("Customer search failed", {
      operation: yearsOnly ? "years" : "results",
      stage,
      code:
        typeof code === "string" && /^[A-Z0-9_]{3,48}$/.test(code)
          ? code
          : "unknown",
    });
    return json({}, 503);
  }
}
export async function GET(req: NextRequest, ctx: Ctx) {
  const { action } = await ctx.params,
    q = req.nextUrl.searchParams;
  if (action === "search" || action === "search-years")
    return searchCustomers(q, action === "search-years");
  const role = await identity();
  if (!role) return json({}, 401);
  if (action === "session") return json({ role, key: draftSecret(role) });
  if (action === "sources") return json(await listSources());
  if (action === "source") {
    const { rows } = await db.query(
      "SELECT meta FROM preparation_sources WHERE active AND id=$1",
      [q.get("id")],
    );
    return rows.length ? json(rows[0].meta) : json({}, 404);
  }
  if (action === "orders") {
    const offset = Math.max(0, Number(q.get("offset")) || 0);
    const { rows } = await db.query<RecordView<OrderBody>>(
      "SELECT * FROM orders WHERE $2='' OR coalesce(body->>'kind','delivery')=$2 ORDER BY number DESC LIMIT 25 OFFSET $1",
      [offset, q.get("type") || ""],
    );
    await hydrateBodies(rows.map((r) => r.body));
    return json(rows.map((r) => present(r, role)));
  }
  if (action === "order" && z.uuid().safeParse(q.get("id")).success) {
    const {
      rows: [row],
    } = await db.query<RecordView<OrderBody>>(
      "SELECT * FROM orders WHERE id=$1",
      [q.get("id")],
    );
    if (!row) return json({}, 404);
    row.revisions = (
      await db.query<{ version: number; body: OrderBody; changed: string }>(
        "SELECT version,body,changed FROM revisions WHERE order_id=$1 ORDER BY version DESC",
        [row.id],
      )
    ).rows;
    await hydrateBodies([row.body, ...row.revisions.map((rev) => rev.body)]);
    return json(present(row, role));
  }
  return json({}, 404);
}
const work = z.object({
  id: z.uuid(),
  version: z.number().int(),
  status: z.enum(Object.keys(statuses) as [keyof typeof statuses]),
  completed: z.array(z.uuid()).max(9000),
  internal_note: z.string().max(6000),
});

async function deleteOrder(id: string) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    // Take the same row lock as edits before removing any revisions.
    const order = await client.query(
      "SELECT id FROM orders WHERE id=$1 FOR UPDATE",
      [id],
    );
    if (order.rowCount) {
      await client.query("DELETE FROM revisions WHERE order_id=$1", [id]);
      await client.query("DELETE FROM orders WHERE id=$1", [id]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const origin = req.headers.get("origin");
  const expected =
    process.env.APP_ORIGIN ||
    req.nextUrl.protocol + "//" + req.headers.get("host");
  if (!origin || origin !== expected) return json({}, 403);
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return json({}, 415);
  const { action } = await ctx.params;
  try {
    const input = await req.json();
    if (action === "login") {
      const p = z
        .object({
          role: z.enum(["requester", "executor"]),
          password: z.string().max(500),
        })
        .parse(input);
      return json({}, (await login(p.role, p.password)) ? 200 : 401);
    }
    const role = await identity();
    if (!role) return json({}, 401);
    if (action === "logout") {
      await logout();
      return json({});
    }
    if (action === "delete-order") {
      if (role !== "requester" && role !== "executor") return json({}, 403);
      const { id } = z.object({ id: z.uuid() }).parse(input);
      await deleteOrder(id);
      return json({});
    }
    if (action === "work") {
      if (role !== "executor") return json({}, 403);
      const p = work.parse(input);
      const {
        rows: [current],
      } = await db.query<{ body: OrderBody }>(
        "SELECT body FROM orders WHERE id=$1 AND version=$2",
        [p.id, p.version],
      );
      if (!current) return json({}, 409);
      if ("entries" in current.body) {
        const items = current.body.entries.flatMap((e) => e.items);
        const allowed = new Set(items.filter(ready).map((i) => i.id));
        if (
          new Set(p.completed).size !== p.completed.length ||
          p.completed.some((id) => !allowed.has(id)) ||
          (["READY", "SENT"].includes(p.status) &&
            allowed.size !== items.length)
        )
          return json({}, 409);
        const result = await db.query(
          "UPDATE orders SET status=$1,completed=$2,internal_note=$3,version=version+1 WHERE id=$4 AND version=$5 AND body=$6::jsonb",
          [
            p.status,
            p.completed,
            p.internal_note,
            p.id,
            p.version,
            current.body,
          ],
        );
        return json({}, result.rowCount ? 200 : 409);
      }
      const result = await db.query(
        `UPDATE orders SET status=$1,completed=$2,internal_note=$3,version=version+1 WHERE id=$4 AND version=$5 AND $2::uuid[] <@ ARRAY(SELECT (i->>'id')::uuid FROM jsonb_array_elements(body->'emails') e,jsonb_array_elements(e->'items') i) RETURNING id`,
        [p.status, p.completed, p.internal_note, p.id, p.version],
      );
      return json({}, result.rowCount ? 200 : 409);
    }
    if (action !== "save") return json({}, 404);
    if (role !== "requester") return json({}, 403);
    if (input?.body?.kind === "preparation") {
      const { body, version, removed } = z
        .object({
          body: preparationSchema,
          removed: z
            .array(z.string().regex(/^[a-f0-9]{64}$/))
            .max(100)
            .default([]),
          version: z.number().int().positive().nullable(),
        })
        .parse(input);
      return json({}, await savePreparation(body, version, removed));
    }
    const { body, version } = z
      .object({
        body: bodySchema,
        version: z.number().int().positive().nullable(),
      })
      .parse(input);
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      if (version !== null) {
        const unchanged = await client.query(
          "SELECT 1 FROM orders WHERE id=$1 AND version=$2 AND body=$3::jsonb FOR UPDATE",
          [body.id, version, body],
        );
        if (unchanged.rowCount) {
          await client.query("COMMIT");
          return json({ id: body.id });
        }
      }
      const customer = body.customer;
      if (customer.source) {
        const {
          rows: [entry],
        } = await client.query(
          "SELECT customer_id FROM source_entries WHERE id=$1 FOR UPDATE",
          [customer.source],
        );
        if (!entry) throw new Error("Unknown source");
        if (entry.customer_id) customer.id = entry.customer_id;
      }
      await client.query(
        "INSERT INTO customers VALUES($1,$2) ON CONFLICT DO NOTHING",
        [customer.id, customer.name],
      );
      if (customer.source)
        await client.query(
          "UPDATE source_entries SET customer_id=$1 WHERE id=$2 AND customer_id IS NULL",
          [customer.id, customer.source],
        );
      let success = false;
      if (version === null) {
        const result = await client.query(
          "INSERT INTO orders(id,body) VALUES($1,$2) ON CONFLICT DO NOTHING",
          [body.id, body],
        );
        success =
          !!result.rowCount ||
          !!(
            await client.query(
              "SELECT FROM orders WHERE id=$1 AND body=$2::jsonb",
              [body.id, body],
            )
          ).rowCount;
      } else {
        const {
          rows: [old],
        } = await client.query(
          "SELECT body,completed FROM orders WHERE id=$1 AND version=$2 FOR UPDATE",
          [body.id, version],
        );
        if (old && !old.body.kind) {
          await client.query(
            "INSERT INTO revisions(order_id,version,body) VALUES($1,$2,$3)",
            [body.id, version, old.body],
          );
          const unchanged = new Set<string>();
          const previous = old.body as Body;
          for (const e of body.emails) {
            const prior = previous.emails.find((x) => x.id === e.id);
            for (const i of e.items) {
              const p = prior?.items.find((x) => x.id === i.id);
              if (
                p &&
                Object.keys(i).every(
                  (k) => i[k as keyof typeof i] === p[k as keyof typeof i],
                ) &&
                previous.customer.id === customer.id
              )
                unchanged.add(i.id);
            }
          }
          await client.query(
            "UPDATE orders SET body=$1,completed=$2,status='CLARIFY',version=version+1 WHERE id=$3",
            [
              body,
              old.completed.filter((id: string) => unchanged.has(id)),
              body.id,
            ],
          );
          success = true;
        }
      }
      await client.query(success ? "COMMIT" : "ROLLBACK");
      return json({ id: body.id }, success ? 200 : 409);
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  } catch (e) {
    if (e instanceof z.ZodError || e instanceof SyntaxError)
      return json({}, 400);
    console.error(
      "Order service failure",
      e instanceof Error ? e.name : "unknown",
    );
    return json({}, 503);
  }
}
