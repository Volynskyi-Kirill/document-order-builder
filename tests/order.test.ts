import { test } from "node:test";
import assert from "node:assert/strict";
import {
  blank,
  select,
  bodySchema,
  summary,
  newEmail,
  initialSelection,
  protocolRange,
  objectTitle,
  objectMeta,
  objectLabel,
} from "../src/lib/order";
import { availableDocIds, catalog, presets } from "../src/config/catalog";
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
test("Retired accounting variants remain valid in saved orders", () => {
  const b = blank();
  b.customer.name = "Тест";
  const retired = ["ACCOUNTING_EXCEL_STAMPED", "ACCOUNTING_PDF_UNSIGNED"] as const;
  assert.deepEqual(
    availableDocIds.filter((id) => catalog[id].group === "account"),
    ["ACCOUNTING_EXCEL_UNSIGNED", "ACCOUNTING_PDF_STAMPED"],
  );
  assert.deepEqual(select([], [...retired], 2025, null), []);
  b.emails[0].items = retired.map((type) => ({
    id: crypto.randomUUID(),
    type,
    custom: "",
    year: 2025,
    objectId: null,
    note: "",
  }));
  for (const { ids } of presets) {
    assert.ok(ids.every((id) => availableDocIds.includes(id)));
    assert.deepEqual(
      select(b.emails[0].items, ids, 2025, null).slice(0, retired.length),
      b.emails[0].items,
    );
  }
  assert.ok(bodySchema.safeParse(b).success);
  assert.match(summary(b), /Рахунок \+ акт · Excel · С печатью/);
  assert.match(summary(b), /Рахунок \+ акт · PDF · Без печати/);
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

test("Centralized object formatter preserves original number, folder year, and protocol range", () => {
  assert.equal(protocolRange(212, 214), "212–214");
  assert.equal(protocolRange(215, 215), "215");
  assert.equal(protocolRange(215, null), "215");
  assert.equal(protocolRange(null, 215), null);

  const indexed = {
    name: "Интерагросервис",
    number: "9",
    folderYear: "2025",
    protocols: "212–214",
  };
  assert.equal(objectTitle(indexed), "№ 9 — Интерагросервис");
  assert.equal(objectMeta(indexed), "Папка 2025 · Прот. 212–214");
  assert.equal(
    objectLabel(indexed),
    "№ 9 — Интерагросервис (Папка 2025 · Прот. 212–214)",
  );

  const manual = { name: "Ручной объект" };
  assert.equal(objectTitle(manual), "Ручной объект");
  assert.equal(objectMeta(manual), "");
  assert.equal(objectLabel(manual), "Ручной объект");

  const partial = { name: "Без протоколов", number: "4", folderYear: "2024" };
  assert.equal(objectTitle(partial), "№ 4 — Без протоколов");
  assert.equal(objectMeta(partial), "Папка 2024");
  assert.equal(objectLabel(partial), "№ 4 — Без протоколов (Папка 2024)");

  const b = blank();
  const source = "a".repeat(64);
  const objId = crypto.randomUUID();
  b.customer = {
    id: crypto.randomUUID(),
    source,
    ...indexed,
  };
  b.objects.push({ id: objId, source, ...indexed });
  b.emails[0].items = select([], ["PROTOCOLS_WORD"], 2026, objId);
  assert.ok(bodySchema.safeParse(b).success);
  const text = summary(b);
  assert.match(text, /^№ 9 — Интерагросервис \(Папка 2025 · Прот\. 212–214\)/);
  assert.match(text, /\n2026\n• .* — № 9 — Интерагросервис \(Папка 2025 · Прот\. 212–214\)/);
});
