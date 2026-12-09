import { test } from "node:test";
import assert from "node:assert/strict";
import {
  blank,
  select,
  bodySchema,
  summary,
  newEmail,
  initialSelection,
} from "../src/lib/order";
import { catalog, presets } from "../src/config/catalog";
test("Presets, variants and toggles respect the active object and year", () => {
  const b = blank();
  b.customer.name = "Тест";
  const e = b.emails[0],
    ids = presets[0].ids;
  e.items = select(e.items, ids, 2026, null);
  assert.equal(e.items.length, 4);
  e.items = select(e.items, ids, 2026, null);
  e.items = select(e.items, ["ACCOUNTING_EXCEL_UNSIGNED"], 2025, null);
  assert.equal(e.items.length, 5);
  e.items = select(e.items, ["ACCOUNTING_PDF_STAMPED"], 2025, null);
  e.items = select(e.items, ["ACCOUNTING_EXCEL_UNSIGNED"], 2025, null, true);
  assert.equal(e.items.length, 5);
  assert.equal(e.items.filter((i) => i.year === 2026).length, 4);
  assert.ok(bodySchema.safeParse(b).success);
});
test("Two objects and shared attachments, custom items and independent emails", () => {
  const b = blank();
  b.customer.name = "Тест";
  const e = b.emails[0];
  for (const name of ["А", "Б"]) {
    const object = { id: crypto.randomUUID(), source: null, name };
    b.objects.push(object);
    e.items = select(e.items, presets[1].ids, 2026, object.id);
  }
  e.items = select(e.items, presets[2].ids, 2026, null);
  assert.equal(e.items.length, 6);
  const other = newEmail();
  other.items.push({
    id: crypto.randomUUID(),
    year: 2024,
    objectId: null,
    type: null,
    custom: "Бирки",
    note: "Отдельно",
  });
  b.emails.push(other);
  assert.ok(bodySchema.safeParse(b).success);
  assert.match(summary(b), /Бирки \(Отдельно\)/);
  e.items.push({ ...e.items[0], id: crypto.randomUUID() });
  assert.equal(bodySchema.safeParse(b).success, false);
});
test("Stored documents resolve current catalog labels when summarized", () => {
  const b = blank();
  b.emails[0].items = select([], presets[1].ids, 2026, null);
  const doc: { name: string } = catalog.PROTOCOLS_WORD,
    original = doc.name;
  try {
    doc.name = "Новое название";
    assert.match(summary(b), /Новое название/);
  } finally {
    doc.name = original;
  }
});

test("Editing opens at a saved measurement scope and accepts the same document in another email", () => {
  const body = blank();
  body.customer.name = "Тест";
  const obj = crypto.randomUUID();
  body.objects.push({ id: obj, name: "Цех", source: null });
  const types = presets[1].ids;
  body.emails[0].items = select([], types, 2026, null);
  const measurement = newEmail(),
    copy = newEmail();
  measurement.items = select([], types, 2023, obj);
  copy.items = select([], types, 2023, obj);
  body.emails.push(measurement, copy);
  assert.deepEqual(initialSelection(body, 2026), { email: 1, obj, year: 2023 });
  assert.ok(bodySchema.safeParse(body).success);
  measurement.items.push({ ...measurement.items[0], id: crypto.randomUUID() });
  assert.equal(bodySchema.safeParse(body).success, false);
});
