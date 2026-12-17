import { z } from "zod";
import {
  catalog,
  docIds,
  docLabel,
  recipients,
  statuses,
  type DocId,
} from "../config/catalog";
import { t } from "../config/text";
const name = z.string().trim().min(1).max(400);
const source = z
  .string()
  .regex(/^[a-f0-9]{64}$/)
  .nullable();
const optionalMeta = (max: number) =>
  z.string().trim().min(1).max(max).nullable().optional();
const objectMetadata = {
  number: optionalMeta(40),
  folderYear: z
    .string()
    .regex(/^[0-9]{4}$/)
    .nullable()
    .optional(),
  protocols: optionalMeta(80),
};
const object = z.object({ id: z.uuid(), name, source, ...objectMetadata });
export const itemSchema = z
  .object({
    id: z.uuid(),
    type: z.enum(docIds).nullable(),
    custom: z.string().trim().max(400),
    year: z.number().int().min(1900).max(2199),
    objectId: z.uuid().nullable(),
    note: z.string().max(2000),
  })
  .refine((i) => (i.type ? !i.custom : !!i.custom));
export const bodySchema = z
  .object({
    id: z.uuid(),
    customer: z.object({ id: z.uuid(), name, source, ...objectMetadata }),
    objects: z.array(object).max(100),
    emails: z
      .array(
        z.object({
          id: z.uuid(),
          recipient: z.enum(
            Object.keys(recipients) as [keyof typeof recipients],
          ),
          to: z.string().trim().max(400),
          items: z.array(itemSchema).min(1).max(300),
        }),
      )
      .min(1)
      .max(30),
    instructions: z.string().max(6000),
  })
  .superRefine((b, ctx) => {
    const ids = new Set<string>(),
      objects = new Set(b.objects.map((o) => o.id));
    const invalid = () => ctx.addIssue({ code: "custom", message: t.invalid });
    for (const entity of [
      ...b.objects,
      ...b.emails,
      ...b.emails.flatMap((e) => e.items),
    ]) {
      if (ids.has(entity.id)) invalid();
      ids.add(entity.id);
    }
    for (const e of b.emails) {
      if (e.recipient === "other" && !e.to) invalid();
      const keys = new Set<string>();
      for (const i of e.items) {
        const key = JSON.stringify([
          i.type ?? i.custom.trim().toLowerCase(),
          i.year,
          i.objectId,
        ]);
        if (keys.has(key) || (i.objectId && !objects.has(i.objectId)))
          invalid();
        keys.add(key);
      }
    }
  });
export type Body = z.infer<typeof bodySchema>;
export type Item = z.infer<typeof itemSchema>;
export type Email = Body["emails"][number];
export type DocumentSelection = {
  email: number;
  obj: string | null;
  year: number;
};
export type Role = "requester" | "executor";
export type OrderBody = Body | import("./preparation").Preparation;
export type RecordView<B extends OrderBody = Body> = {
  body: B;
  id: string;
  number: string;
  created: string;
  version: number;
  status: keyof typeof statuses;
  completed: string[];
  internal_note?: string;
  revisions?: { version: number; body: B; changed: string }[];
};
export function newEmail(): Email {
  return { id: crypto.randomUUID(), recipient: "father", to: "", items: [] };
}
export function blank(): Body {
  return {
    id: crypto.randomUUID(),
    customer: { id: crypto.randomUUID(), name: "", source: null },
    objects: [],
    emails: [newEmail()],
    instructions: "",
  };
}
export function selectionYear(
  items: Item[],
  obj: string | null,
  preferred: number,
) {
  const available = items
    .filter((item) => item.objectId === obj)
    .map((item) => item.year);
  return available.length && !available.includes(preferred)
    ? Math.max(...available)
    : preferred;
}

export function initialSelection(
  body: Body,
  currentYear: number,
): DocumentSelection {
  const measurementEmail = body.emails.findIndex((entry) =>
    entry.items.some((item) => item.objectId),
  );
  const email =
    measurementEmail >= 0
      ? measurementEmail
      : Math.max(
          0,
          body.emails.findIndex((entry) => entry.items.length),
        );
  const items = body.emails[email].items;
  const obj = items.find((item) => item.objectId)?.objectId ?? null;
  return { email, obj, year: selectionYear(items, obj, currentYear) };
}

export function catalogItemIndex(
  items: Item[],
  type: DocId,
  year: number,
  objectId: string | null,
) {
  return items.findIndex(
    (item) =>
      item.type === type && item.year === year && item.objectId === objectId,
  );
}

export function select(
  items: Item[],
  ids: DocId[],
  year: number,
  objectId: string | null,
  toggle = false,
) {
  const next = [...items];
  for (const type of ids) {
    const at = catalogItemIndex(next, type, year, objectId);
    if (at < 0 && catalog[type].available)
      next.push({
        id: crypto.randomUUID(),
        type,
        custom: "",
        year,
        objectId,
        note: "",
      });
    else if (at >= 0 && toggle) next.splice(at, 1);
  }
  return next;
}
export type ObjectRef = {
  name: string;
  number?: string | null;
  folderYear?: string | null;
  protocols?: string | null;
};
export function protocolRange(
  first?: number | string | null,
  last?: number | string | null,
): string | null {
  const start =
    typeof first === "number"
      ? Number.isInteger(first)
        ? String(first)
        : null
      : typeof first === "string" && /^\d+$/.test(first.trim())
        ? first.trim()
        : null;
  if (!start) return null;
  const end =
    typeof last === "number"
      ? Number.isInteger(last)
        ? String(last)
        : null
      : typeof last === "string" && /^\d+$/.test(last.trim())
        ? last.trim()
        : null;
  return end && end !== start ? `${start}–${end}` : start;
}
export function objectTitle(ref: ObjectRef): string {
  const num = ref.number?.trim();
  return num ? `${t.number} ${num} — ${ref.name}` : ref.name;
}
export function objectMeta(ref: ObjectRef): string {
  const parts: string[] = [];
  const folderYear = ref.folderYear?.trim();
  const protocols = ref.protocols?.trim();
  if (folderYear) parts.push(`${t.folder} ${folderYear}`);
  if (protocols) parts.push(`${t.protocolsShort} ${protocols}`);
  return parts.join(" · ");
}
export function objectLabel(ref: ObjectRef): string {
  if (!ref.name) return "";
  const title = objectTitle(ref);
  const meta = objectMeta(ref);
  return meta ? `${title} (${meta})` : title;
}
export function label(i: Item) {
  return i.type ? docLabel(i.type) : i.custom;
}
export function recipient(e: Email) {
  return e.recipient === "other" ? e.to : recipients[e.recipient];
}
export function years(e: Email) {
  return [...new Set(e.items.map((i) => i.year))].sort((a, b) => b - a);
}
export function summary(b: Body) {
  return [
    objectLabel(b.customer),
    ...b.emails.map((e, n) =>
      [
        t.email + " " + (n + 1) + " · " + recipient(e),
        ...years(e).map((y) =>
          [
            y,
            ...e.items
              .filter((i) => i.year === y)
              .map((i) => {
                const obj = i.objectId
                  ? b.objects.find((o) => o.id === i.objectId)
                  : undefined;
                return (
                  "• " +
                  label(i) +
                  (obj ? " — " + objectLabel(obj) : "") +
                  (i.note ? " (" + i.note + ")" : "")
                );
              }),
          ].join("\n"),
        ),
      ].join("\n"),
    ),
    b.instructions,
  ]
    .filter(Boolean)
    .join("\n\n");
}
