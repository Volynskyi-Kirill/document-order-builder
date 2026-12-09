import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";
import { t } from "../src/config/text";
import { presets, statuses } from "../src/config/catalog";
import type { Choice } from "../src/lib/client";
import type { RecordView } from "../src/lib/order";
const base = process.env.TEST_URL || "http://localhost:3417";
async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
  });
  try {
    const mobile = await browser.newContext({
      baseURL: base,
      viewport: { width: 390, height: 844 },
    });
    const desktop = await browser.newContext({
      baseURL: base,
      viewport: { width: 1440, height: 960 },
    });
    const phone = await mobile.newPage(),
      pc = await desktop.newPage();
    async function login(page: Page, role: "requester" | "executor") {
      await page.goto(base);
      await page.getByRole("button", { name: t[role], exact: true }).click();
      await page
        .getByLabel(t.password)
        .fill(process.env["TEST_" + role.toUpperCase() + "_PASSWORD"]!);
      await page.getByRole("button", { name: t.login, exact: true }).click();
    }
    assert.equal((await phone.request.get("/api/orders")).status(), 401);
    await login(phone, "requester");
    const customerSearch = phone.getByPlaceholder(t.find);
    await customerSearch.waitFor();
    const browse = await phone.request.get("/api/search?q=&year=");
    assert.equal(browse.status(), 200);
    const browseRows = (await browse.json()) as Choice[];
    assert.ok(Array.isArray(browseRows));
    const availableYears = await phone.request.get("/api/search-years");
    assert.equal(availableYears.status(), 200);
    const { years, defaultYear } = await availableYears.json();
    await customerSearch.click();
    const folderYear = phone.getByRole("combobox", {
      name: t.yearFilter,
      exact: true,
    });
    await folderYear
      .locator("option", { hasText: t.allYears })
      .waitFor({ state: "attached" });
    assert.equal(await folderYear.inputValue(), defaultYear);
    assert.deepEqual(
      await folderYear
        .locator("option")
        .evaluateAll((options) =>
          options.map((option) => (option as HTMLOptionElement).value),
        ),
      ["", ...years],
    );
    if (defaultYear) await folderYear.selectOption("");
    const indexedCount = browseRows.filter((choice) => choice.source).length;
    await phone
      .locator(".choices")
      .getByText(`${t.objectMatches}: ${indexedCount}`, { exact: true })
      .waitFor();
    await customerSearch.fill("Проверочный объект");
    assert.equal(await folderYear.inputValue(), "");
    await phone.getByRole("button", { name: new RegExp(t.manual) }).click();
    const choose = phone.getByRole("button", {
      name: presets[0].name,
      exact: true,
    });
    await choose.click();
    await choose.click();
    await phone.getByLabel(t.year, { exact: true }).selectOption("2025");
    await phone.locator(".doc").nth(2).click();
    await phone.locator(".doc").nth(4).click();
    await phone.reload();
    await phone.locator(".line").nth(5).waitFor();
    for (const width of [360, 390, 430, 768, 1440]) {
      await phone.setViewportSize({ width, height: 844 });
      assert.ok(
        await phone.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "overflow " + width,
      );
      assert.ok(
        await phone.evaluate(() =>
          Array.from(document.querySelectorAll("section,aside,main,div")).every(
            (el) =>
              el.scrollHeight <= el.clientHeight + 1 ||
              !["auto", "scroll"].includes(getComputedStyle(el).overflowY),
          ),
        ),
        "nested scroll " + width,
      );
    }
    await phone.setViewportSize({ width: 390, height: 844 });
    await mobile.setOffline(true);
    await phone.getByRole("button", { name: t.submit }).click();
    await phone.locator(".review").getByRole("alert").waitFor();
    assert.equal(new URL(phone.url()).hash, "");
    await mobile.setOffline(false);
    await phone.getByRole("button", { name: t.submit }).click();
    await phone.getByText(t.created, { exact: true }).waitFor();
    const id = new URL(phone.url()).hash.split("/")[1];
    assert.ok(id);
    const requestDelete = (page: Page, orderId: string, origin = base) =>
      page.request.post("/api/delete-order", {
        headers: { Origin: origin },
        data: { id: orderId },
      });
    assert.equal((await requestDelete(pc, id)).status(), 401);
    assert.equal(
      (await requestDelete(phone, id, "https://example.invalid")).status(),
      403,
    );
    assert.equal((await requestDelete(phone, "invalid")).status(), 400);
    const get = async (page: Page): Promise<RecordView> =>
      (await page.request.get("/api/order?id=" + id)).json();
    const row = await get(phone);
    assert.equal(row.body.emails[0].items.length, 6);
    assert.equal(
      (
        await phone.request.post("/api/work", {
          headers: { Origin: base },
          data: {},
        })
      ).status(),
      403,
    );
    assert.equal(
      (
        await phone.request.post("/api/save", {
          headers: { Origin: base },
          data: { body: row.body, version: null },
        })
      ).status(),
      200,
    );
    await login(pc, "executor");
    await pc
      .getByRole("button", { name: new RegExp("№ " + row.number + " ·") })
      .click();
    await pc.getByRole("checkbox").first().click();
    await pc.waitForFunction(
      () =>
        document.querySelector<HTMLInputElement>("input[type=checkbox]")
          ?.checked,
    );
    await pc.getByLabel(t.status, { exact: true }).selectOption("READY");
    await pc.getByText(t.saved, { exact: true }).waitFor();
    await pc.waitForFunction(
      () => document.querySelector("select")?.value === "READY",
    );
    await pc.getByLabel(t.internal).fill("Внутренняя запись");
    await pc.getByRole("button", { name: t.save }).click();
    await pc.waitForFunction(
      () => document.querySelector("textarea")?.disabled === false,
    );
    await phone.reload();
    await phone.getByText(statuses.READY, { exact: true }).waitFor();
    const processed = await get(phone);
    assert.equal(processed.completed.length, 1);
    assert.equal(processed.internal_note, undefined);
    assert.equal(
      (
        await phone.request.post("/api/save", {
          headers: { Origin: base },
          data: { body: row.body, version: row.version },
        })
      ).status(),
      409,
    );
    await phone.getByRole("button", { name: t.edit }).click();
    await phone.getByLabel(t.instructions).fill("Обновлено");
    await phone.getByRole("button", { name: t.save }).click();
    await phone.getByText(t.changed, { exact: false }).waitFor();
    assert.equal((await get(pc)).status, "CLARIFY");
    await pc.reload();
    await pc.getByLabel(t.status, { exact: true }).selectOption("SENT");
    await pc.waitForFunction(
      () => document.querySelector("select")?.value === "SENT",
    );
    assert.equal((await get(phone)).status, "SENT");
    await phone.getByRole("button", { name: t.newOrder }).click();
    await phone.getByPlaceholder(t.find).fill("Заказчик с объектами");
    await phone.getByRole("button", { name: new RegExp(t.manual) }).click();
    await phone.getByText(t.objects, { exact: true }).click();
    for (const name of ["Цех А", "Цех Б"]) {
      await phone.getByRole("button", { name: t.addObject }).click();
      await phone.getByPlaceholder(t.find).fill(name);
      await phone.getByRole("button", { name: new RegExp(t.manual) }).click();
      await phone
        .getByRole("button", { name: presets[1].name, exact: true })
        .click();
    }
    await phone.getByLabel(new RegExp(t.scope)).selectOption("");
    await phone
      .getByRole("button", { name: presets[2].name, exact: true })
      .click();
    await phone.getByRole("button", { name: t.addEmail }).click();
    await phone.getByText(new RegExp(t.custom)).click();
    await phone.getByLabel(t.name, { exact: true }).fill("Бирки");
    await phone
      .locator("details")
      .filter({ has: phone.getByLabel(t.name, { exact: true }) })
      .getByLabel(t.note, { exact: true })
      .fill("Отдельно");
    await phone.getByRole("button", { name: t.add, exact: true }).click();
    await phone.getByRole("button", { name: t.submit }).click();
    await phone.getByText(t.created, { exact: true }).waitFor();
    const advanced: RecordView = await (
      await pc.request.get(
        "/api/order?id=" + new URL(phone.url()).hash.split("/")[1],
      )
    ).json();
    assert.deepEqual(
      advanced.body.emails.map((email) => email.items.length),
      [6, 1],
    );
    assert.deepEqual(
      advanced.body.objects.map(
        (o) =>
          advanced.body.emails[0].items.filter((i) => i.objectId === o.id)
            .length,
      ),
      [2, 2],
    );
    assert.equal(advanced.body.emails[1].items[0].note, "Отдельно");

    async function confirmDeletion(page: Page, accept: boolean) {
      const dialogEvent = page.waitForEvent("dialog");
      const click = page
        .getByRole("button", { name: t.deleteOrder, exact: true })
        .click();
      const dialog = await dialogEvent;
      assert.equal(dialog.type(), "confirm");
      assert.equal(dialog.message(), t.deleteOrderConfirm);
      if (accept) await dialog.accept();
      else await dialog.dismiss();
      await click;
    }

    async function assertDeleted(order: RecordView) {
      for (const page of [phone, pc]) {
        assert.equal(
          (await page.request.get("/api/order?id=" + order.id)).status(),
          404,
        );
        const history = await page.request.get("/api/orders");
        assert.equal(history.status(), 200);
        assert.ok(
          !((await history.json()) as RecordView[]).some(
            ({ id }) => id === order.id,
          ),
        );
        const search = await page.request.get(
          "/api/search?" +
            new URLSearchParams({
              q: order.body.customer.name,
            }),
        );
        assert.equal(search.status(), 200);
        assert.ok(
          ((await search.json()) as Choice[]).some(
            ({ id }) => id === order.body.customer.id,
          ),
        );
      }
    }

    await confirmDeletion(phone, false);
    assert.equal(
      (await phone.request.get("/api/order?id=" + advanced.id)).status(),
      200,
    );
    await confirmDeletion(phone, true);
    await phone.getByRole("heading", { name: t.orders, exact: true }).waitFor();
    await assertDeleted(advanced);
    assert.equal((await requestDelete(phone, advanced.id)).status(), 200);

    const remaining = await get(pc);
    assert.equal(remaining.id, id);
    assert.ok(remaining.revisions?.length);
    assert.ok(remaining.completed.length);
    await phone
      .getByRole("button", { name: new RegExp("№ " + row.number + " ·") })
      .click();
    await phone
      .getByRole("button", { name: t.deleteOrder, exact: true })
      .waitFor();
    await confirmDeletion(pc, true);
    await pc.getByRole("heading", { name: t.orders, exact: true }).waitFor();
    await assertDeleted(remaining);
    await phone
      .getByRole("alert")
      .getByText(t.orderMissing, { exact: true })
      .waitFor();

    await phone.getByRole("button", { name: t.logout }).click();
    await phone.getByRole("button", { name: t.login, exact: true }).waitFor();
    assert.equal((await phone.request.get("/api/orders")).status(), 401);
    console.log(
      "Passed requester/executor workflow, deletion from both roles, authorization, retries, conflicts, draft restoration and five viewport sizes.",
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
