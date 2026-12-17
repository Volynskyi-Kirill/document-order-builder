import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";
import { prep, t } from "../src/config/text";
import { catalog, presets, statuses } from "../src/config/catalog";
import { draftKey, seal, type Choice } from "../src/lib/client";
import {
  label,
  objectLabel,
  objectMeta,
  objectTitle,
  summary,
  type RecordView,
} from "../src/lib/order";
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
      isMobile: true,
      hasTouch: true,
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
    const chooseObject = phone.getByRole("button", {
      name: t.chooseObject,
      exact: true,
    });
    const assertNoEditableFocus = async () => {
      assert.equal(
        await phone.evaluate(() =>
          document.activeElement?.matches(
            "input, textarea, [contenteditable='true']",
          ),
        ),
        false,
      );
    };
    const cancelPicker = phone
      .locator(".choices")
      .getByRole("button", { name: t.cancel, exact: true });
    await chooseObject.waitFor();
    for (const width of [320, 360, 390, 430]) {
      await phone.setViewportSize({ width, height: 844 });
      await chooseObject.tap();
      await customerSearch.waitFor();
      await assertNoEditableFocus();
      assert.equal(await chooseObject.getAttribute("aria-expanded"), "true");
      assert.ok(
        await phone.locator(".builder-head .draft").evaluate((badge) => {
          const text = [...badge.childNodes].find(
            (node) => node.nodeType === Node.TEXT_NODE,
          )!;
          const range = document.createRange();
          range.selectNode(text);
          const style = getComputedStyle(badge);
          return (
            style.flexShrink === "0" && range.getClientRects().length === 1
          );
        }),
        `draft badge at ${width}px`,
      );
      assert.ok(
        await phone.evaluate(() => {
          const panel = document
            .querySelector(".choices")!
            .getBoundingClientRect();
          const search = document
            .querySelector(".choices .searchbox")!
            .getBoundingClientRect();
          return (
            document.documentElement.scrollWidth <= innerWidth &&
            search.left >= panel.left + 3 &&
            search.right <= panel.right - 3 &&
            search.top >= panel.top + 3 &&
            search.bottom <= panel.bottom - 3
          );
        }),
        `picker fit at ${width}px`,
      );
      await customerSearch.tap();
      assert.ok(
        await customerSearch.evaluate(
          (input) => input === document.activeElement,
        ),
      );
      await cancelPicker.tap();
      await customerSearch.waitFor({ state: "hidden" });
      await assertNoEditableFocus();
    }
    await phone.setViewportSize({ width: 390, height: 844 });
    const browse = await phone.request.get("/api/search?q=&year=");
    assert.equal(browse.status(), 200);
    const browseRows = (await browse.json()) as Choice[];
    assert.ok(Array.isArray(browseRows));
    const availableYears = await phone.request.get("/api/search-years");
    assert.equal(availableYears.status(), 200);
    const { years, defaultYear } = await availableYears.json();
    const openedScroll = await phone.evaluate(() => window.scrollY);
    await chooseObject.tap();
    await assertNoEditableFocus();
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
    if (defaultYear) {
      const yearCount = browseRows.filter(
        (choice) => choice.source && choice.year === defaultYear,
      ).length;
      await phone
        .locator(".choices")
        .getByText(`${t.objectMatches}: ${yearCount}`, { exact: true })
        .waitFor();
      await folderYear.selectOption("");
    }
    const indexedCount = browseRows.filter((choice) => choice.source).length;
    await phone
      .locator(".choices")
      .getByText(`${t.objectMatches}: ${indexedCount}`, { exact: true })
      .waitFor();
    const lastIndexed = [...browseRows]
      .reverse()
      .find((choice) => choice.source);
    if (lastIndexed) {
      // Single-letter archive folders also match many unrelated names as substrings.
      const option = phone
        .locator(".choices button")
        .nth(browseRows.indexOf(lastIndexed));
      await option.scrollIntoViewIfNeeded();
      await phone.evaluate(() => {
        if (window.scrollY === 0) window.scrollTo(0, 300);
      });
      assert.ok(
        (await phone.evaluate(() => window.scrollY)) > openedScroll,
        "scrolled down before selecting object",
      );
      await option.tap();
      await customerSearch.waitFor({ state: "hidden" });
      await assertNoEditableFocus();
      assert.ok(
        Math.abs((await phone.evaluate(() => window.scrollY)) - openedScroll) <=
          1,
        "restores scroll position after selecting object",
      );
      const expectedRef = {
        name: lastIndexed.name,
        number: lastIndexed.num,
        folderYear: lastIndexed.year || undefined,
        protocols: lastIndexed.protocols,
      };
      const expectedTitle = objectTitle(expectedRef);
      const expectedMeta = objectMeta(expectedRef);
      const expectedObjectLabel = objectLabel({
        ...expectedRef,
        name: lastIndexed.object,
      });
      await phone
        .locator(".picked b")
        .getByText(expectedTitle, { exact: true })
        .waitFor();
      if (expectedMeta) {
        await phone
          .locator(".picked .object-meta")
          .getByText(expectedMeta, { exact: true })
          .waitFor();
      }
      await phone
        .locator(".review .summary-customer h3")
        .getByText(expectedTitle, { exact: true })
        .waitFor();
      const scopeOptionText = await phone
        .getByRole("combobox", { name: t.scope })
        .locator("option")
        .nth(1)
        .textContent();
      assert.equal(scopeOptionText, expectedObjectLabel);
      await phone.getByRole("button", { name: t.clear, exact: true }).tap();
      await customerSearch.waitFor();
      await assertNoEditableFocus();
    }
    await customerSearch.fill("Проверочный объект");
    assert.equal(await folderYear.inputValue(), "");
    await phone.getByRole("button", { name: new RegExp(t.manual) }).click();
    await customerSearch.waitFor({ state: "hidden" });
    await assertNoEditableFocus();
    await phone
      .locator(".picked b")
      .getByText("Проверочный объект", { exact: true })
      .waitFor();
    await phone.getByRole("button", { name: t.clear, exact: true }).tap();
    await customerSearch.waitFor();
    await assertNoEditableFocus();
    await cancelPicker.tap();
    await phone.getByText(t.objects, { exact: true }).click();
    await phone.getByRole("button", { name: t.addObject }).tap();
    await customerSearch.waitFor();
    await assertNoEditableFocus();
    await phone.getByPlaceholder(t.find).fill("Один объект");
    await phone.getByRole("button", { name: new RegExp(t.manual) }).click();
    await customerSearch.waitFor({ state: "hidden" });
    await assertNoEditableFocus();
    await phone.getByText(t.objects, { exact: true }).click();
    const choose = phone.getByRole("button", {
      name: presets[0].name,
      exact: true,
    });
    await choose.click();
    await choose.click();
    await phone.getByLabel(t.year, { exact: true }).selectOption("2025");
    const unsignedExcelCard = phone
      .locator(".doc")
      .filter({ hasText: "Excel · Без печати" });
    const stampedPdfCard = phone
      .locator(".doc")
      .filter({ hasText: "PDF · С печатью" });
    await unsignedExcelCard.click();
    await stampedPdfCard.click();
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
    const duplicate = structuredClone(processed.body);
    duplicate.emails[0].items.push({
      ...duplicate.emails[0].items[0],
      id: crypto.randomUUID(),
    });
    assert.equal(
      (
        await phone.request.post("/api/save", {
          headers: { Origin: base },
          data: { body: duplicate, version: processed.version },
        })
      ).status(),
      400,
    );
    assert.equal(
      (
        await phone.request.post("/api/save", {
          headers: { Origin: base },
          data: { body: row.body, version: row.version },
        })
      ).status(),
      409,
    );
    const documentYear = phone.getByRole("combobox", {
      name: t.year,
      exact: true,
    });
    const scope = phone.getByRole("combobox", { name: t.scope });
    const catalogCard = (name: string) =>
      phone.locator(".doc").filter({
        has: phone.getByText(name, { exact: true }),
      });
    const protocolCard = catalogCard(catalog.PROTOCOLS_WORD.name);
    const edit = phone.getByRole("button", { name: t.edit, exact: true });
    const save = phone.getByRole("button", { name: t.save, exact: true });
    const session = await (await phone.request.get("/api/session")).json();
    const oldDraft = await seal(
      await draftKey(session.key),
      JSON.stringify({
        body: processed.body,
        version: processed.version,
        email: 0,
        obj: null,
        year: 2026,
      }),
    );
    await phone.evaluate(
      ([key, data]) => localStorage.setItem(key, data),
      ["bureau-draft-" + processed.id, oldDraft],
    );
    await edit.click();
    await protocolCard.and(phone.locator('[aria-pressed="true"]')).waitFor();
    assert.equal(await scope.inputValue(), processed.body.objects[0].id);
    assert.equal(
      await documentYear.inputValue(),
      String(processed.body.emails[0].items[0].year),
    );
    assert.match((await protocolCard.getAttribute("class")) ?? "", /\bon\b/);
    await choose.click();
    assert.equal(await phone.locator(".line").count(), 6);
    await save.click();
    await edit.waitFor();
    assert.deepEqual(await get(phone), processed);

    await edit.click();
    await documentYear.selectOption("2025");
    const historicalCard = unsignedExcelCard;
    assert.equal(await historicalCard.getAttribute("aria-pressed"), "true");
    await historicalCard.click();
    assert.equal(await historicalCard.getAttribute("aria-pressed"), "false");
    assert.equal(await phone.locator(".line").count(), 5);
    await historicalCard.click();
    assert.equal(await historicalCard.getAttribute("aria-pressed"), "true");
    assert.equal(await phone.locator(".line").count(), 6);
    const historicalItem = processed.body.emails[0].items.find(
      (item) => item.year === 2025 && item.type === "ACCOUNTING_EXCEL_UNSIGNED",
    )!;
    await phone
      .locator(".review")
      .getByRole("button", {
        name: t.remove + " · " + label(historicalItem),
        exact: true,
      })
      .last()
      .click();
    assert.equal(await historicalCard.getAttribute("aria-pressed"), "false");
    await historicalCard.click();
    await phone.getByLabel(t.instructions).fill("Обновлено");
    await save.click();
    await phone.getByText(t.changed, { exact: false }).waitFor();
    assert.equal((await get(pc)).status, "CLARIFY");
    assert.deepEqual((await get(pc)).completed, processed.completed);
    await pc.reload();
    await pc.getByLabel(t.status, { exact: true }).selectOption("SENT");
    await pc.waitForFunction(
      () => document.querySelector("select")?.value === "SENT",
    );
    assert.equal((await get(phone)).status, "SENT");
    await phone.getByRole("button", { name: prep.delivery }).click();
    await chooseObject.tap();
    await phone.getByPlaceholder(t.find).fill("Заказчик с объектами");
    await phone.getByRole("button", { name: new RegExp(t.manual) }).click();
    await phone.getByText(t.objects, { exact: true }).click();
    for (const [name, year] of [
      ["Цех А", "2026"],
      ["Цех Б", "2025"],
    ]) {
      await phone.getByRole("button", { name: t.addObject }).click();
      await phone.getByPlaceholder(t.find).fill(name);
      await phone.getByRole("button", { name: new RegExp(t.manual) }).click();
      await documentYear.selectOption(year);
      await phone
        .getByRole("button", { name: presets[1].name, exact: true })
        .click();
    }
    await phone.getByLabel(new RegExp(t.scope)).selectOption("");
    await phone
      .getByRole("button", { name: presets[2].name, exact: true })
      .click();
    await phone.getByRole("button", { name: t.addEmail }).click();
    await documentYear.selectOption("2024");
    const recipient = phone.getByRole("combobox", {
      name: t.recipient,
      exact: true,
    });
    await recipient.selectOption("other");
    await phone.getByLabel(t.recipientName).fill("Отдел замеров");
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
      await phone.request.get(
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
    await edit.click();
    await protocolCard.and(phone.locator('[aria-pressed="true"]')).waitFor();
    assert.equal(await scope.inputValue(), advanced.body.objects[0].id);
    assert.equal(await documentYear.inputValue(), "2026");
    await scope.selectOption(advanced.body.objects[1].id);
    assert.equal(await documentYear.inputValue(), "2025");
    assert.equal(await protocolCard.getAttribute("aria-pressed"), "true");
    await phone.getByText(t.objects, { exact: true }).click();
    await phone
      .getByRole("button", { name: t.email + " 2", exact: true })
      .click();
    assert.equal(await scope.inputValue(), "");
    assert.equal(await documentYear.inputValue(), "2024");
    assert.equal(await recipient.inputValue(), "other");
    assert.equal(
      await phone.getByLabel(t.recipientName).inputValue(),
      "Отдел замеров",
    );
    const customRow = phone.locator(".review .line").filter({
      has: phone.getByText("Бирки", { exact: true }),
    });
    await customRow.locator("summary").click();
    assert.equal(await customRow.locator("textarea").inputValue(), "Отдельно");
    await save.click();
    await edit.waitFor();
    const advancedId = advanced.id;
    assert.deepEqual(
      await (await phone.request.get("/api/order?id=" + advancedId)).json(),
      advanced,
    );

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

    const firstIndexed = browseRows.find((choice) => choice.source);
    if (firstIndexed) {
      const expectedRef = {
        name: firstIndexed.name,
        number: firstIndexed.num,
        folderYear: firstIndexed.year || undefined,
        protocols: firstIndexed.protocols,
      };
      const expectedTitle = objectTitle(expectedRef);
      const expectedMeta = objectMeta(expectedRef);
      await phone.getByRole("button", { name: prep.delivery }).click();
      await chooseObject.tap();
      await folderYear
        .locator("option", { hasText: t.allYears })
        .waitFor({ state: "attached" });
      if (defaultYear) await folderYear.selectOption("");
      await phone
        .locator(".choices button")
        .filter({ hasText: firstIndexed.object })
        .first()
        .tap();
      await phone
        .locator(".picked b")
        .getByText(expectedTitle, { exact: true })
        .waitFor();
      await phone.locator(".doc").first().click();
      await phone.getByRole("button", { name: t.submit }).click();
      await phone.getByText(t.created, { exact: true }).waitFor();
      const indexedOrderId = new URL(phone.url()).hash.split("/")[1];
      const indexedOrder: RecordView = await (
        await phone.request.get("/api/order?id=" + indexedOrderId)
      ).json();
      assert.ok(summary(indexedOrder.body).includes(objectLabel(expectedRef)));
      await phone
        .locator(".pagehead h1")
        .getByText(expectedTitle, { exact: true })
        .waitFor();
      if (expectedMeta) {
        await phone
          .locator(".pagehead .object-meta")
          .getByText(expectedMeta, { exact: true })
          .waitFor();
      }
      await pc.reload();
      await pc
        .locator(".orderrow h2")
        .getByText(expectedTitle, { exact: true })
        .first()
        .waitFor();
      await pc
        .getByRole("button", {
          name: new RegExp("№ " + indexedOrder.number + " ·"),
        })
        .click();
      await pc
        .locator(".pagehead h1")
        .getByText(expectedTitle, { exact: true })
        .waitFor();
      await edit.click();
      await phone
        .locator(".picked b")
        .getByText(expectedTitle, { exact: true })
        .waitFor();
      if (expectedMeta) {
        await phone
          .locator(".picked .object-meta")
          .getByText(expectedMeta, { exact: true })
          .waitFor();
      }
      await save.click();
      await edit.waitFor();
      await confirmDeletion(phone, true);
      await phone
        .getByRole("heading", { name: t.orders, exact: true })
        .waitFor();
    }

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
