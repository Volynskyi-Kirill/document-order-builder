import { z } from "zod";
import { prep as p } from "../config/text";
export const fields = ["measurement", "invoice", "act", "contract"] as const;
export type Field = (typeof fields)[number];
const field = z.enum(fields);
const year = z.number().int().min(1).max(9999);
export const dateSchema = z.union([
  z.object({ kind: z.literal("FULL"), value: z.iso.date() }),
  z.object({ kind: z.literal("YEAR_ONLY"), year }),
  z.object({
    kind: z.enum(["BLANK", "MISSING", "ERROR", "AMBIGUOUS", "UNSUPPORTED"]),
  }),
]);
export type Value = z.infer<typeof dateSchema>;
const dates = z.partialRecord(field, dateSchema);
const file = z.object({
  path: z.string(),
  extracted: z.iso.datetime({ offset: true }),
  fp: z.array(z.number()),
  dates,
  numbers: z.partialRecord(field, z.string()),
  customer: z.string().optional(),
  total: z.string().optional(),
  error: z.boolean().optional(),
  previous: dates.optional(),
  evidence: z.array(
    z.object({
      field,
      location: z.string(),
      raw: z.string(),
      number: z.string().optional(),
      date: dateSchema,
    }),
  ),
});
export const sourceSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{64}$/),
  archive: z.enum(["protocol", "fop", "tov"]),
  path: z.string(),
  name: z.string(),
  number: z.string().nullable(),
  year,
  dates,
  files: z.array(file).min(1),
});
export type Source = z.infer<typeof sourceSchema>;
export type Listing = Omit<Source, "files"> & {
  customer_id: string | null;
  aliases: string[];
  customer: string | null;
  extracted: string;
  stale: boolean;
};
const requirement = z.object({
  id: z.uuid(),
  field,
  value: dateSchema,
  intent: z.enum(["preserve", "replace", "blank", "unresolved"]),
  confirmed: z.boolean(),
  suggested: z.boolean(),
});
export type Requirement = z.infer<typeof requirement>;
export type Entry = { source: Source; items: Requirement[] };
export const applicable = (s: Source): readonly Field[] =>
  s.archive === "protocol" ? ["measurement"] : fields.slice(1);
export function known(v: Value) {
  return ["FULL", "YEAR_ONLY", "BLANK"].includes(v.kind);
}
export function equal(a: Value, b: Value) {
  return (
    a.kind === b.kind &&
    (a.kind !== "FULL" || (b.kind === "FULL" && a.value === b.value)) &&
    (a.kind !== "YEAR_ONLY" || (b.kind === "YEAR_ONLY" && a.year === b.year))
  );
}
export function ready(r: Requirement) {
  return (
    known(r.value) &&
    r.intent !== "unresolved" &&
    (r.field !== "measurement" || (r.confirmed && r.value.kind === "FULL"))
  );
}
const archiveYear = z
  .string()
  .regex(/^(?:[0-9]{4})?$/)
  .optional();
const selectorSchema = z.object({
  tab: z.enum(["protocol", "accounting"]),
  protocolYear: archiveYear,
  accountingYear: archiveYear,
  entity: z.enum(["", "fop", "tov"]),
});
export type Selector = z.infer<typeof selectorSchema>;
export const preferenceSchema = z.object({
  selector: selectorSchema,
  year: year.min(1900).max(2199),
});
export const preparationSchema = z
  .object({
    kind: z.literal("preparation"),
    selector: selectorSchema.optional(),
    id: z.uuid(),
    year: year.min(1900).max(2199),
    instructions: z.string().max(6000),
    entries: z
      .array(z.object({ source: sourceSchema, items: z.array(requirement) }))
      .min(1)
      .max(100),
  })
  .refine((b) => {
    const ids = new Set<string>();
    for (const { source, items } of b.entries) {
      if (ids.has(source.id) || items.length !== applicable(source).length)
        return false;
      ids.add(source.id);
      for (const f of applicable(source)) {
        const r = items.find((i) => i.field === f),
          v = source.dates[f];
        if (!r || !v || ids.has(r.id)) return false;
        ids.add(r.id);
        if (
          r.confirmed &&
          (f !== "measurement" ||
            r.value.kind !== "FULL" ||
            r.intent === "unresolved")
        )
          return false;
        if (r.intent === "unresolved" && known(r.value)) return false;
        if (r.intent === "preserve" && (!known(v) || !equal(r.value, v)))
          return false;
        if (r.intent === "blank" && (r.value.kind !== "BLANK" || f !== "act"))
          return false;
        if (
          r.intent === "replace" &&
          !(
            r.value.kind === "FULL" ||
            (f === "act" && r.value.kind === "YEAR_ONLY")
          )
        )
          return false;
      }
    }
    return true;
  });
export type Preparation = z.infer<typeof preparationSchema>;
// Legacy order snapshots have no selector. Infer a useful starting view without
// changing the order or dropping entries outside the inferred filters.
export function inferSelector(entries: Entry[]): Selector | undefined {
  const last = entries.at(-1)?.source;
  if (!last) return;
  const books = entries.filter((e) => e.source.archive !== "protocol");
  const protocols = entries.filter((e) => e.source.archive === "protocol");
  const commonYear = (list: Entry[]) =>
    !list.length
      ? undefined
      : list.every((e) => e.source.year === list[0].source.year)
        ? String(list[0].source.year)
        : "";
  const entity = books[0]?.source.archive;
  return {
    tab: last.archive === "protocol" ? "protocol" : "accounting",
    protocolYear: commonYear(protocols),
    accountingYear: commonYear(books),
    entity:
      entity &&
      entity !== "protocol" &&
      books.every((e) => e.source.archive === entity)
        ? entity
        : "",
  };
}

export function restoreEntries(
  initial: Entry[],
  draft: Entry[],
  removed: string[],
) {
  const byId = new Map(draft.map((e) => [e.source.id, e]));
  const originals = new Set(initial.map((e) => e.source.id));
  return [
    ...initial
      .filter((e) => !removed.includes(e.source.id))
      .map((e) => byId.get(e.source.id) ?? e),
    ...draft.filter((e) => !originals.has(e.source.id)),
  ];
}

export function today(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export const full = (value: string): Value => ({ kind: "FULL", value });
export function format(v: Value, weekday = true): string {
  if (v.kind === "YEAR_ONLY") return "____ " + v.year;
  if (v.kind !== "FULL") return p[v.kind];
  return (
    v.value.split("-").reverse().join(".") +
    (weekday
      ? ", " +
        new Date(v.value + "T00:00Z").toLocaleDateString("ru-RU", {
          weekday: "short",
          timeZone: "UTC",
        })
      : "")
  );
}
export function relatedDates(
  entries: Entry[],
  selected: Entry[],
  field: Field,
): [string, string][] {
  const dates: [string, string][] = [];
  if (field === "act") {
    const invoices = selected.map(
      (e) => e.items.find((i) => i.field === "invoice")?.value,
    );
    const first = invoices[0];
    if (first?.kind === "FULL" && invoices.every((v) => v && equal(first, v)))
      dates.push([first.value, p.fromInvoice]);
  }
  if (field === "invoice" || field === "act") {
    for (const { items, source } of entries) {
      const m = items.find((i) => i.field === "measurement");
      if (m?.value.kind === "FULL")
        dates.push([
          m.value.value,
          p.fromMeasurement +
            " · " +
            source.path +
            (!m.confirmed ? " · " + p.proposal : ""),
        ]);
    }
  }
  return dates;
}
export function suggestions(
  original: Value | undefined,
  target: number,
  related: [string, string][] = [],
  now = today(),
) {
  const options = new Map<string, string>();
  function add(date: string, label: string) {
    options.set(date, [options.get(date), label].filter(Boolean).join(" · "));
  }
  add(now, p.today);
  if (original?.kind === "FULL") {
    let date = target + original.value.slice(4);
    const leap = !z.iso.date().safeParse(date).success;
    if (leap) date = target + "-02-28";
    add(date, leap ? p.leap : p.same);
    const day = new Date(date + "T00:00Z"),
      w = day.getUTCDay();
    if (w === 6 || w === 0) {
      day.setUTCDate(day.getUTCDate() + (w === 6 ? 2 : 1));
      add(day.toISOString().slice(0, 10), p.monday);
    }
    add(original.value, p.preserve);
  }
  for (const [date, label] of related) add(date, label);
  return [...options];
}
export function choose(
  r: Requirement,
  original: Value,
  value: Value,
  suggested = false,
): Requirement {
  const intent = !known(value)
    ? "unresolved"
    : equal(value, original)
      ? "preserve"
      : value.kind === "BLANK"
        ? "blank"
        : "replace";
  return { ...r, value, intent, confirmed: false, suggested };
}
export function newEntry(source: Source, target: number, now = today()): Entry {
  return {
    source,
    items: applicable(source).map((field) => {
      const v = source.dates[field]!;
      const value =
        field === "contract"
          ? v
          : field === "act" && v.kind !== "FULL"
            ? v.kind === "YEAR_ONLY"
              ? { kind: "YEAR_ONLY" as const, year: target }
              : v
            : full(now);
      return choose(
        {
          id: crypto.randomUUID(),
          field,
          value,
          intent: "unresolved",
          confirmed: false,
          suggested: true,
        },
        v,
        value,
        field !== "contract",
      );
    }),
  };
}
export function changeYear(body: Preparation, target: number): Preparation {
  return {
    ...body,
    year: target,
    entries: body.entries.map((e) => ({
      ...e,
      items: e.items.map((r) =>
        r.field === "act" && r.suggested && r.value.kind === "YEAR_ONLY"
          ? choose(
              r,
              e.source.dates.act!,
              { kind: "YEAR_ONLY", year: target },
              true,
            )
          : r,
      ),
    })),
  };
}
export function apply(
  entries: Entry[],
  ids: string[],
  field: Field,
  value: Value | "restore",
  confirmed = false,
) {
  return entries.map((e) =>
    !ids.includes(e.source.id)
      ? e
      : {
          ...e,
          items: e.items.map((r) => {
            if (r.field !== field) return r;
            const v = e.source.dates[field]!;
            const next = choose(r, v, value === "restore" ? v : value);
            return {
              ...next,
              confirmed:
                field === "measurement" &&
                confirmed &&
                next.value.kind === "FULL",
            };
          }),
        },
  );
}
export const sourceLabel = (s: Pick<Source, "archive" | "path">) =>
  p[s.archive] + " · " + s.path;
export function numberFor(s: Source, f: Field) {
  return s.files.length === 1 ? s.files[0].numbers[f] : undefined;
}
export function line(e: Entry, r: Requirement) {
  const n = numberFor(e.source, r.field);
  return (
    p[r.field] +
    (n ? " №" + n : "") +
    " · " +
    format(e.source.dates[r.field]!, false) +
    " → " +
    (r.intent === "unresolved" ? p.blocked : format(r.value, false)) +
    " · " +
    p[r.intent] +
    (r.field === "contract" ? " · " + (n ? p.keepNumber : p.checkNumber) : "") +
    (r.field === "measurement" && r.value.kind === "FULL"
      ? " · " + (r.confirmed ? p.confirmed : p.proposal)
      : "")
  );
}
export function prepSummary(b: Preparation) {
  return [
    p.preparation + " · " + b.year,
    ...b.entries.map((e) =>
      [sourceLabel(e.source), ...e.items.map((r) => line(e, r))].join("\n"),
    ),
    b.instructions,
  ]
    .filter(Boolean)
    .join("\n\n");
}
