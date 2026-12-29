import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, logIn } from "./log-in.js";

// The answers about the parts of VIE are real.
test.beforeEach(({ page }) => logIn(page));

const isStatusAnswer = (response: { url: () => string }) =>
  response.url().endsWith("/api/v1/status");

async function openWorkingPage(page: Page) {
  await page.goto("/status");
  await expect(page.getByRole("heading", { name: "Everything is working" })).toBeVisible();
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.length}`)).toEqual([]);
}

async function expectNoSidewaysScroll(page: Page) {
  const extraWidth = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extraWidth).toBe(0);
}

test("shows that every part works", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));

  await openWorkingPage(page);

  const parts = page.getByRole("region", { name: "What was checked" }).getByRole("listitem");
  await expect(parts).toHaveCount(7);
  for (const name of ["Web app", "Core", "Image", "Local AI", "PostgreSQL", "Redis"]) {
    await expect(parts.filter({ has: page.getByRole("heading", { name }) })).toContainText(
      "Working",
    );
  }
  expect(problems).toEqual([]);
});

test("shows the answer and every part on one screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorkingPage(page);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeLessThanOrEqual(900);
});

test("shows the request ID that Core used", async ({ page }) => {
  const sent = new Set<string | null>();
  page.on("response", async (response) => {
    if (isStatusAnswer(response)) sent.add(await response.headerValue("x-request-id"));
  });
  await openWorkingPage(page);

  const shown = await page.getByText("Request ID for support").locator("code").textContent();
  expect(shown).toMatch(/^[\w.-]{8,}$/);
  await expect.poll(() => [...sent]).toContain(shown);
});

test("does not check again by itself", async ({ page }) => {
  await openWorkingPage(page);
  let checks = 0;
  page.on("request", (request) => {
    if (isStatusAnswer(request)) checks += 1;
  });
  await page.waitForTimeout(7_000);
  expect(checks).toBe(0);
});

test("can check now with only the keyboard", async ({ page }) => {
  await openWorkingPage(page);
  // The header comes first. Its order is not the same on a phone and on a computer.
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "Status" })).toBeVisible();
  await expect(header.getByRole("button", { name: ADMIN.name })).toBeVisible();
  for (const stop of await header.locator("a:visible, button:visible").all()) {
    await page.keyboard.press("Tab");
    await expect(stop).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Check now" })).toBeFocused();

  const answered = page.waitForResponse(isStatusAnswer, { timeout: 2_000 });
  await page.keyboard.press("Enter");
  expect((await answered).status()).toBe(200);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`has no accessibility problems in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await openWorkingPage(page);
    await expectAccessible(page);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`explains in ${colorScheme} mode that Core stopped`, async ({ page }) => {
    // The answer that the web app gives when it cannot reach Core.
    await page.route("**/api/v1/status", (route) =>
      route.fulfill({ status: 500, contentType: "text/plain", body: "Internal Server Error" }),
    );
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/status");
    await expect(page.getByRole("heading", { name: "Core is not running" })).toBeVisible();

    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    await expectNoSidewaysScroll(page);
  });
}

test("fits a very small screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openWorkingPage(page);
  await expectNoSidewaysScroll(page);
});

test("no other website can show VIE inside its own page", async ({ request }) => {
  for (const path of ["/", "/files/a.jpg"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
  }
});

test("the API explains an unknown address", async ({ request }) => {
  const response = await request.get("/api/v1/does-not-exist");
  expect(response.status()).toBe(404);
  expect(response.headers()["content-type"]).toContain("application/problem+json");
  expect(await response.json()).toMatchObject({ status: 404, code: "not_found" });
});
