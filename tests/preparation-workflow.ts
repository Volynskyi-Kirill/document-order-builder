import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";
import { draftKey, seal } from "../src/lib/client";
import { prep as p, t } from "../src/config/text";
import {
  newEntry,
  type Listing,
  type Preparation,
  type Source,
} from "../src/lib/preparation";
import type { RecordView } from "../src/lib/order";

const baseURL = process.env.TEST_URL;
if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname))
  throw Error("Use a local disposable test instance");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function login(role: "requester" | "executor") {
  const page = await browser.newPage({
    baseURL,
    viewport: { width: 320, height: 820 },
    hasTouch: true,
    isMobile: true,
  });
  page.setDefaultTimeout(7500);
  page.on("pageerror", (err) => console.error(err.message));
  await page.goto("/");
  assert.equal((await page.request.get("/api/sources")).status(), 401);
  await button(page, t[role]).click();
  await page
    .getByLabel(t.password)
    .fill(process.env["TEST_" + role.toUpperCase() + "_PASSWORD"]!);
  await button(page, t.login).click();
  await button(page, t.orders).waitFor();
  return page;
}
async function widths(page: Page) {
  for (const width of [320, 360, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          Array.from(
            document.querySelectorAll("button,label,h1,h2,.compare"),
          ).every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
      "overflow at " + width,
    );
  }
  await page.setViewportSize({ width: 320, height: 820 });
}
try {
  const phone = await login("requester"),
    pc = await login("executor");
  const rows: Listing[] = await (
    await phone.request.get("/api/sources")
  ).json();
  const protocol = rows.find((r) => r.dates.measurement?.kind === "FULL")!;
  const books = rows
    .filter(
      (r) =>
        r.archive === "tov" &&
        r.dates.contract?.kind === "FULL" &&
        r.dates.act?.kind === "YEAR_ONLY",
    )
    .sort((a, b) => b.year - a.year)
    .slice(0, 7);
  assert.ok(
    protocol && books.length === 7,
    "Import test archive with one protocol and seven TOV workbooks",
  );
  await phone.getByRole("navigation").getByText(p.preparation).click();
  for (const sources of [[protocol], books]) {
    const mode = sources[0] === protocol ? p.protocol : p.accounting;
    await button(phone, mode).click();
    await phone.locator(".source-result").first().waitFor();
    assert.ok(
      await phone.evaluate(() => document.activeElement?.tagName !== "INPUT"),
    );
    await widths(phone);
    await phone.getByLabel(t.yearFilter).selectOption("");
    for (const s of sources) {
      await phone.getByPlaceholder(p.find).fill(s.path);
      const row = phone.locator('[data-source="' + s.id + '"]');
      await row.click();
      await phone
        .getByText(
          t.selected + " · " + (sources === books ? sources.indexOf(s) + 2 : 1),
          { exact: true },
        )
        .first()
        .waitFor();
    }
    await button(phone, mode).click();
  }
  const field = (f: string) =>
    phone.locator("section.panel [data-field=" + f + "]").first();
  await field("measurement").locator("input[type=date]").fill("2026-02-28");
  await field("invoice")
    .getByText(p.fromMeasurement, { exact: false })
    .first()
    .click();
  assert.equal(
    await field("invoice").locator("input").inputValue(),
    "2026-02-28",
  );
  await field("act").getByText(p.BLANK, { exact: true }).first().click();
  await field("act").getByText(p.FULL, { exact: true }).click();
  await field("act").getByText(p.fromInvoice, { exact: false }).first().click();
  assert.equal(await field("act").locator("input").inputValue(), "2026-02-28");
  const bulk = phone.locator("details.panel");
  await bulk.locator("summary").click();
  await bulk.getByText(p.selectAll).click();
  await bulk.locator("input[type=date]").fill("2026-12-23");
  await bulk.getByText(p.apply, { exact: false }).click();
  await bulk.getByLabel(p.field).selectOption("act");
  await bulk.getByText(p.selectAll).click();
  await bulk.getByRole("button", { name: p.YEAR_ONLY }).click();
  await bulk.getByText(p.apply, { exact: false }).click();
  await bulk.getByLabel(p.field).selectOption("contract");
  await bulk.getByText(p.group).first().click();
  await bulk.locator("input[type=date]").fill("2026-03-19");
  await bulk.getByText(p.apply, { exact: false }).click();
  assert.equal(
    await field("contract").locator("input").inputValue(),
    "2026-03-19",
  );
  await bulk.getByText(p.selectAll).click();
  await bulk.getByRole("button", { name: new RegExp(p.preserve) }).click();
  await bulk.getByText(p.apply, { exact: false }).click();
  await widths(phone);
  await button(phone, p.compact).click();
  await widths(phone);
  await phone.getByPlaceholder(p.note).fill("Synthetic check");
  await phone.waitForTimeout(200);
  assert.ok(
    await phone.evaluate(
      () =>
        !localStorage.getItem("bureau-preparation-new")?.includes("Synthetic"),
    ),
  );
  await phone.reload();
  await field("invoice").waitFor();
  assert.equal(
    await field("invoice").locator("input").inputValue(),
    "2026-12-23",
  );
  await phone.context().setOffline(true);
  await button(phone, t.submit).click();
  await button(phone, t.submit).waitFor();
  assert.ok(phone.url().endsWith("#prepare"));
  await phone.context().setOffline(false);
  await button(phone, t.submit).click();
  await button(phone, t.edit).waitFor();
  const id = phone.url().split("/").at(-1);
  const get = async (): Promise<RecordView<Preparation>> =>
    (await phone.request.get("/api/order?id=" + id)).json();
  const order = await get();
  assert.equal(order.body.entries.length, 8);
  assert.equal(order.status, "CLARIFY");
  for (const e of order.body.entries.slice(1)) {
    assert.equal(e.items[1].value.kind, "YEAR_ONLY");
    assert.deepEqual(e.items[2].value, e.source.dates.contract);
  }
  const post = async (page: Page, action: string, data: unknown) =>
    (
      await page.request.post("/api/" + action, {
        headers: { origin: baseURL! },
        data,
      })
    ).status();
  const bookOnly = {
    ...order.body,
    id: crypto.randomUUID(),
    entries: [order.body.entries[1]],
  };
  const forged = structuredClone(bookOnly);
  forged.entries[0].source.path = "not the selected file";
  assert.equal(await post(phone, "save", { body: forged, version: null }), 412);
  for (let retry = 0; retry < 2; retry++)
    assert.equal(
      await post(phone, "save", { body: bookOnly, version: null }),
      200,
    );
  assert.equal(
    await post(pc, "work", {
      id: bookOnly.id,
      version: 1,
      completed: bookOnly.entries[0].items.map((i) => i.id),
      status: "READY",
      internal_note: "",
    }),
    200,
  );
  assert.equal(await post(phone, "delete-order", { id: bookOnly.id }), 200);
  const conflict = rows.find((r) => r.dates.measurement?.kind === "AMBIGUOUS");
  assert.ok(conflict);
  const snapshot: Source = await (
    await phone.request.get("/api/source?id=" + conflict.id)
  ).json();
  const protocols = {
    ...order.body,
    id: crypto.randomUUID(),
    entries: [order.body.entries[0], newEntry(snapshot, order.body.year)],
  };
  assert.equal(
    await post(phone, "save", { body: protocols, version: null }),
    200,
  );
  await pc.goto("/#order/" + protocols.id);
  await pc.locator(".pick").filter({ hasText: p.AMBIGUOUS }).first().waitFor();
  assert.equal(await pc.getByRole("checkbox").count(), 2);
  assert.equal(await post(phone, "delete-order", { id: protocols.id }), 200);
  const work = {
    id,
    version: order.version,
    completed: [],
    status: "READY",
    internal_note: "",
  };
  assert.equal(await post(phone, "work", work), 403);
  assert.equal(await post(pc, "work", work), 409);
  assert.equal(
    await post(pc, "work", {
      ...work,
      status: "WORKING",
      completed: [order.body.entries[0].items[0].id],
    }),
    409,
  );
  assert.equal(
    await post(pc, "save", { body: order.body, version: null }),
    403,
  );
  await pc.goto("/#order/" + id);
  await pc.reload();
  await pc.getByLabel(t.status).waitFor();
  const check = pc.getByRole("checkbox").nth(1);
  await check.click();
  await pc.getByText(t.saved).waitFor();
  assert.ok(await check.isChecked());
  assert.equal(
    await post(phone, "save", { body: order.body, version: order.version }),
    409,
  );
  await phone.reload();
  await button(phone, t.edit).click();
  await phone.getByLabel(p.confirm).check();
  await field("act").getByRole("button", { name: p.BLANK }).click();
  await button(phone, t.save).click();
  await button(phone, t.edit).waitFor();
  const updated = await get();
  assert.equal(updated.revisions?.length, 1);
  assert.deepEqual(updated.completed, [order.body.entries[1].items[0].id]);
  assert.equal(updated.body.entries[1].items[1].value.kind, "BLANK");
  await pc.reload();
  await pc.getByLabel(t.status).selectOption("READY");
  await pc.getByText(t.saved).waitFor();
  assert.equal((await get()).status, "READY");
  await widths(pc);
  await button(phone, t.orders).click();
  await phone.locator(".filters").getByText(p.preparation).click();
  await phone.locator(".orderrow").first().waitFor();
  await widths(phone);
  assert.equal(await post(pc, "delete-order", { id }), 200);
  // Configure a protocol before opening accounting. Keep testing the current
  // requirements separately from the text inside the revisions disclosure.
  assert.ok(rows.every((r) => r.year >= 2024));
  const sampleBooks = rows
    .filter((r) => r.archive === "tov" && r.year === 2025)
    .slice(0, 2);
  assert.equal(sampleBooks.length, 2);
  await phone.getByRole("navigation").getByText(p.preparation).click();
  const year = phone.getByLabel(t.yearFilter);
  const entity = phone.getByLabel(p.entity);
  const target = phone.getByLabel(p.target);
  const rowFor = (r: Listing) => phone.locator('[data-source="' + r.id + '"]');
  const card = (r: Listing) => phone.locator('section[id="' + r.id + '"]');
  const assertList = async () => {
    const result = await phone
      .locator(".source-result")
      .evaluateAll((nodes) =>
        nodes.map(
          (el) =>
            el
              .querySelector(".choice-number")
              ?.textContent?.replace(/[^0-9]/g, "") ?? null,
        ),
      );
    assert.ok(result.length > 1);
    assert.deepEqual(
      result,
      [...result].sort((a, b) =>
        a === null ? 1 : b === null ? -1 : Number(a) - Number(b),
      ),
    );
  };
  // The tabs and filters saved on the preceding request become local defaults.
  await phone.locator(".source-result").first().waitFor();
  assert.equal(
    await button(phone, p.accounting).getAttribute("aria-expanded"),
    "true",
  );
  assert.equal(await year.inputValue(), "");
  await target.selectOption("2025");
  await button(phone, p.protocol).click();
  await year.selectOption(String(protocol.year));
  await assertList();
  const toggleTwice = async (r: Listing) => {
    const row = rowFor(r);
    await row.click();
    await card(r).waitFor();
    assert.equal(await row.getAttribute("aria-pressed"), "true");
    assert.ok(await row.isEnabled());
    await row.click();
    await card(r).waitFor({ state: "detached" });
    assert.equal(await row.getAttribute("aria-pressed"), "false");
  };
  await toggleTwice(protocol);
  await rowFor(protocol).click();
  await field("measurement").locator("input[type=date]").fill("2025-12-05");
  await phone.getByLabel(p.confirm).check();
  await button(phone, p.accounting).click();
  await entity.selectOption("tov");
  await year.selectOption("2025");
  await assertList();
  await toggleTwice(sampleBooks[0]);
  for (const book of sampleBooks) {
    await rowFor(book).click();
    await card(book).waitFor();
  }
  await card(sampleBooks[1]).getByText(t.remove, { exact: true }).click();
  assert.equal(
    await rowFor(sampleBooks[1]).getAttribute("aria-pressed"),
    "false",
  );
  await rowFor(sampleBooks[1]).click();
  await card(sampleBooks[1]).waitFor();
  await field("invoice").locator("input").fill("2025-12-09");
  await entity.selectOption("fop");
  await year.selectOption("2024");
  for (let i = 0; i < 2; i++) {
    await button(phone, p.protocol).click();
    assert.equal(await year.inputValue(), String(protocol.year));
    assert.equal(await rowFor(protocol).getAttribute("aria-pressed"), "true");
    await button(phone, p.accounting).click();
    assert.equal(await entity.inputValue(), "fop");
    assert.equal(await year.inputValue(), "2024");
    assert.equal(
      await phone.locator(".source-controls b").innerText(),
      t.selected + " · 3",
    );
  }
  await entity.selectOption("tov");
  await year.selectOption("2025");
  await widths(phone);
  await button(phone, t.submit).click();
  await button(phone, t.edit).waitFor();
  const mixedId = phone.url().split("/").at(-1)!;
  const current = async (): Promise<RecordView<Preparation>> =>
    (await phone.request.get("/api/order?id=" + mixedId)).json();
  const mixed = await current();
  const measurement = mixed.body.entries[0].items[0];
  assert.equal(measurement.confirmed, true);
  assert.deepEqual(
    mixed.body.entries.map((e) => e.source.id),
    [protocol, ...sampleBooks].map((s) => s.id),
  );
  assert.equal(await phone.locator(".layout fieldset .pick").count(), 7);
  const completed = [measurement.id, mixed.body.entries[1].items[0].id];
  assert.equal(
    await post(pc, "work", {
      ...work,
      id: mixedId,
      version: mixed.version,
      status: "WORKING",
      completed,
    }),
    200,
  );
  const saved = await current();
  const partial = {
    body: { ...saved.body, entries: saved.body.entries.slice(1) },
    version: saved.version,
  };
  assert.equal(await post(phone, "save", partial), 409);
  assert.deepEqual((await current()).revisions, []);
  await phone.reload();
  await button(phone, t.edit).click();
  await phone.locator(".source-result").first().waitFor();
  assert.equal(await entity.inputValue(), "tov");
  assert.equal(await target.inputValue(), "2025");
  assert.equal(await year.inputValue(), "2025");
  assert.ok(await phone.getByLabel(p.confirm).isChecked());
  await field("invoice").locator("input").fill("2025-12-10");
  await button(phone, t.save).click();
  await button(phone, t.edit).waitFor();
  const edited = await current();
  assert.deepEqual(edited.body.entries[0], mixed.body.entries[0]);
  assert.deepEqual(edited.body.entries[2], mixed.body.entries[2]);
  assert.deepEqual(edited.body.entries[1].items[0].value, {
    kind: "FULL",
    value: "2025-12-10",
  });
  assert.deepEqual(edited.completed, [measurement.id]);
  assert.equal(edited.revisions?.length, 1);
  assert.deepEqual(edited.revisions?.[0].body, mixed.body);
  assert.equal(await phone.locator(".layout fieldset .pick").count(), 7);
  // Simulate the legacy, incomplete same-version draft that used to lose a source.
  const key = await draftKey(
    (await (await phone.request.get("/api/session")).json()).key,
  );
  const raw = await seal(
    key,
    JSON.stringify({
      body: { ...edited.body, entries: edited.body.entries.slice(1) },
      version: edited.version,
    }),
  );
  await phone.evaluate(
    ([id, value]) => localStorage.setItem("bureau-preparation-" + id, value),
    [mixedId, raw],
  );
  await button(phone, t.edit).click();
  await card(protocol).waitFor();
  assert.ok(await phone.getByLabel(p.confirm).isChecked());
  await rowFor(sampleBooks[1]).click();
  await button(phone, t.save).click();
  await button(phone, t.edit).waitFor();
  assert.deepEqual(
    (await current()).body.entries,
    edited.body.entries.slice(0, 2),
  );
  assert.equal(await post(pc, "delete-order", { id: mixedId }), 200);
  await phone.getByRole("navigation").getByText(p.preparation).click();
  await phone.locator(".source-result").first().waitFor();
  assert.equal(await entity.inputValue(), "tov");
  assert.equal(await year.inputValue(), "2025");
  assert.equal(await target.inputValue(), "2025");
  console.log(
    "Passed preparation with 8 real sources, bulk, offline draft, both roles, revisions, locks, readiness and all widths",
  );
} finally {
  await browser.close();
}
