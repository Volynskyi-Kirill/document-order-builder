import { compareNumbers, sourceName } from "../src/lib/source-list";
import test from "node:test";
import assert from "node:assert/strict";
import {
  apply,
  inferSelector,
  restoreEntries,
  changeYear,
  full,
  format,
  newEntry,
  preparationSchema,
  prepSummary,
  ready,
  suggestions,
  today,
  type Source,
  type Preparation,
} from "../src/lib/preparation";

function source(i: number): Source {
  const dates: Source["dates"] =
    i === 0
      ? { measurement: full("2025-12-05") }
      : {
          invoice: full("2025-10-01"),
          act: { kind: "YEAR_ONLY", year: 2025 },
          contract: full(i <= 5 ? "2025-05-06" : "2024-01-02"),
        };
  return {
    id: String(i).padStart(64, "0"),
    year: 2025,
    archive: i === 0 ? "protocol" : "fop",
    name: "sample",
    number: String(i),
    path: "2025/" + i,
    dates,
    files: [
      {
        dates,
        path: "sample",
        numbers: { contract: "12" },
        fp: [1, 1],
        evidence: [],
        extracted: new Date().toISOString(),
      },
    ],
  };
}
const fresh = (): Preparation => ({
  kind: "preparation",
  id: crypto.randomUUID(),
  year: 2026,
  instructions: "",
  entries: Array.from({ length: 8 }, (_, i) =>
    newEntry(source(i), 2026, "2026-01-01"),
  ),
});
test("calendar dates, deduplication, leap and weekend", () => {
  assert.deepEqual(
    suggestions(full("2025-12-05"), 2026, [], "2026-12-17").map((x) => x[0]),
    ["2026-12-17", "2026-12-05", "2026-12-07", "2025-12-05"],
  );
  assert.equal(
    suggestions(full("2024-02-29"), 2025, [], "2025-02-28").length,
    2,
  );
  assert.equal(
    suggestions(full("2025-12-07"), 2026, [], "2026-12-07").length,
    2,
  );
  assert.equal(format(full("2025-12-05")), "05.12.2025, пт");
  assert.equal(today(new Date(2026, 0, 1, 0, 1)), "2026-01-01");
});
test("independent selection and confirmation", () => {
  const b = fresh();
  const id = b.entries[0].source.id;
  assert.equal(ready(b.entries[0].items[0]), false);
  const a = apply(b.entries, [id], "measurement", full("2026-12-07"), true);
  assert.ok(ready(a[0].items[0]));
  assert.deepEqual(a.slice(1), b.entries.slice(1));
  assert.ok(!ready(apply(a, [id], "measurement", "restore")[0].items[0]));
  const after = changeYear(b, 2027);
  assert.deepEqual(after.entries[1].items[1].value, {
    kind: "YEAR_ONLY",
    year: 2027,
  });
  assert.deepEqual(after.entries[1].items[2], b.entries[1].items[2]);
  assert.match(prepSummary(b), /06.05.2025.*Сохранить номер договора/);
});
test("bulk subset, override, restore each, unknown originals, duplicate and invalid value rejection", () => {
  const b = fresh(),
    ids = b.entries.map((e) => e.source.id);
  const invoice = apply(b.entries, ids, "invoice", full("2026-02-04"));
  const acts = apply(invoice, ids, "act", { kind: "YEAR_ONLY", year: 2027 });
  assert.deepEqual(acts[0], b.entries[0]);
  for (const [i, e] of acts.entries()) {
    if (!i) continue;
    assert.deepEqual(e.items[0].value, full("2026-02-04"));
    assert.deepEqual(e.items[1].value, { kind: "YEAR_ONLY", year: 2027 });
    assert.deepEqual(e.items[2], b.entries[i].items[2]);
  }
  const subset = apply(acts, ids.slice(1, 6), "contract", full("2026-11-30"));
  assert.deepEqual(subset.slice(6), acts.slice(6));
  const one = apply(subset, [ids[3]], "contract", full("2026-10-20"));
  assert.deepEqual(one[3].items[2].value, full("2026-10-20"));
  assert.deepEqual(one[4].items[2].value, full("2026-11-30"));
  assert.deepEqual(apply(one, ids, "contract", "restore"), acts);
  assert.ok(preparationSchema.safeParse(b).success);
  assert.ok(
    !preparationSchema.safeParse({ ...b, entries: [...acts, acts[1]] }).success,
  );
  assert.ok(
    !preparationSchema.safeParse({
      ...b,
      entries: apply(acts, ids, "invoice", full("2026-02-29")),
    }).success,
  );
  one[3].source.dates.contract = { kind: "ERROR" };
  assert.ok(!ready(apply(one, ids, "contract", "restore")[3].items[2]));
});

test("partial legacy drafts cannot erase a source, explicit removal can", () => {
  const { entries } = fresh();
  const books = entries.slice(1);
  assert.deepEqual(restoreEntries(entries, books, []), entries);
  assert.deepEqual(
    restoreEntries(entries, books, [entries[0].source.id]),
    books,
  );
  assert.deepEqual(inferSelector(entries), {
    tab: "accounting",
    protocolYear: "2025",
    accountingYear: "2025",
    entity: "fop",
  });
});

test("archive year does not limit historical contract references", () => {
  const s = source(1);
  s.dates.contract = full("2015-03-07");
  const ref = newEntry(s, 2026).items[2];
  assert.deepEqual(ref.value, s.dates.contract);
  assert.equal(ref.intent, "preserve");
});

test("retain original numbers, gaps, duplicates and unnamed rows", () => {
  assert.deepEqual(["14", null, "7", "003", "7", "2"].sort(compareNumbers), [
    "2",
    "003",
    "7",
    "7",
    "14",
    null,
  ]);
  assert.equal(
    sourceName({ number: "003", name: "003 Номер.xls" }),
    "Номер.xls",
  );
  assert.equal(sourceName({ number: null, name: "Тест.xls" }), "Тест.xls");
});
