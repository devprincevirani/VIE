import AxeBuilder from "@axe-core/playwright";
import type {
  AnalysisList,
  Problem,
  RecognitionProfilesResponse,
  StatusResponse,
} from "@vie/contracts";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, logIn } from "./log-in.js";

const ID = "0199a3c2-5b1e-7c44-9d0a-3f6e2b7a1c01";
const TIME = "2026-12-26T10:00:00.000Z";

const analyses: AnalysisList = {
  items: ["Local AI", "An AI with a long name"].map((ai_name, index) => ({
    id: `${ID.slice(0, -1)}${index}`,
    status: "completed",
    ai: "local",
    ai_name,
    created_at: TIME,
    finished_at: TIME,
    error: null,
    image_id: ID,
    object_count: 12,
    profile_name: "Renovation",
    task: "detect",
  })),
  next_cursor: null,
};
const templates: RecognitionProfilesResponse = {
  items: [
    {
      id: ID,
      name: "Renovation",
      description: "Finds the parts of a room.",
      is_built_in: true,
      version: 1,
      task: { type: "detect", labels: [{ name: "wall", description: "" }], attributes: [] },
      updated_at: TIME,
    },
  ],
  ready_made: [],
};
const status: StatusResponse = {
  status: "working",
  checked_at: TIME,
  request_id: "req-1",
  checks: [{ name: "database", status: "working", latency_ms: 2 }],
};
const notFound: Problem = {
  type: "about:blank",
  title: "Not found",
  status: 404,
  code: "not_found",
  detail: "There is nothing with this ID.",
  request_id: "req-1",
};

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/**", (route) =>
    route.fulfill({ status: 404, contentType: "application/problem+json", json: notFound }),
  );
  await page.route("**/api/v1/analyses", (route) => route.fulfill({ json: analyses }));
  await page.route("**/api/v1/status", (route) => route.fulfill({ json: status }));
  await page.route("**/api/v1/ai-models", (route) =>
    route.fulfill({ json: { items: [], platforms: [] } }),
  );
  await page.route("**/api/v1/recognition-profiles", (route) => route.fulfill({ json: templates }));
  await page.route("**/api/v1/users", (route) => route.fulfill({ json: { items: [ADMIN] } }));
  await logIn(page);
});

const menu = (page: Page) => page.getByRole("navigation", { name: "Pages" });
/** Status and other pages that people seldom need. Each screen size has its own, and hides the other. */
const help = (page: Page) => page.getByRole("navigation", { name: "Help" });
const current = (page: Page) =>
  page.getByRole("navigation").getByRole("link").and(page.locator('[aria-current="page"]'));
const everyLink = async (page: Page) => [
  ...(await menu(page).getByRole("link").all()),
  ...(await help(page).getByRole("link").all()),
];

async function expectNoSidewaysScroll(page: Page) {
  const extraWidth = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extraWidth).toBe(0);
}

/** Opens every page from the menu. The first one is not open yet, so each press changes the page. */
async function openEveryPage(page: Page) {
  await page.goto("/ai-models");
  // The menu comes when VIE knows who is logged in.
  await expect(menu(page)).toBeVisible();
  const links = await everyLink(page);
  expect(links.length).toBeGreaterThanOrEqual(5);
  for (const link of links) {
    await link.click();
    await expect(page).toHaveURL((await link.getAttribute("href")) ?? "");
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(current(page)).toHaveCount(1);
    await expect(page.getByRole("main")).toBeFocused();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
}

test("every entry of the menu opens its page and gives it the keyboard", async ({ page }) => {
  await openEveryPage(page);
});

test("the status is out of the way of the pages for photos", async ({ page }) => {
  await page.goto("/");
  await expect(menu(page).getByRole("link", { name: "Analyze" })).toBeVisible();
  await expect(menu(page).getByRole("link", { name: "Status" })).toHaveCount(0);
  await expect(help(page)).toHaveCount(1);
  const status = help(page).getByRole("link", { name: "Status" });
  const size = await status.boundingBox();
  expect(Math.min(size?.width ?? 0, size?.height ?? 0)).toBeGreaterThanOrEqual(44);
});

test("the menu works on a very small screen with large text", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/analyses");
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await expectNoSidewaysScroll(page);

  const links = await everyLink(page);
  for (const link of links) {
    // The whole name fits in its own part of the menu.
    const fits = await link.evaluate((element) => {
      const text = document.createRange();
      text.selectNodeContents(element);
      const inner = text.getBoundingClientRect();
      const outer = element.getBoundingClientRect();
      return inner.left >= outer.left && inner.right <= outer.right && outer.height >= 44;
    });
    expect(fits, await link.innerText()).toBe(true);
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
  }
});

test("one button switches between light and dark, and the choice stays", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/analyses");
  const button = (theme: string) => page.getByRole("button", { name: `Switch to ${theme} mode` });
  const expectGround = (color: string) =>
    expect(page.locator("body")).toHaveCSS("background-color", color);
  const [light, dark] = ["rgb(238, 242, 242)", "rgb(15, 20, 22)"];
  await expectGround(light);
  await button("dark").click();
  await expectGround(dark);
  // One icon at a time: the sun on a dark page.
  await expect(button("light").locator("svg:visible")).toHaveCount(1);

  // It is dark before React starts, so there is no white flash.
  await page.route("**/*.js*", (route) => route.abort());
  await page.goto("/analyses", { waitUntil: "commit" });
  await expectGround(dark);

  // Back to the setting of the device, which it then follows.
  await page.unroute("**/*.js*");
  await page.goto("/status");
  await button("light").click();
  await expectGround(light);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectGround(dark);
});

test("a page that is not in the menu belongs to the one that opens it", async ({ page }) => {
  await page.goto(`/analyses/${ID}`);
  await expect(current(page)).toHaveText("History");
  await page.goto("/templates/new");
  await expect(current(page)).toHaveText("Templates");
});

test("an unknown address says so, and leads to the start", async ({ page }) => {
  const answer = await page.goto("/does-not-exist");
  expect(answer?.status()).toBe(404);
  await expect(page).toHaveTitle("Page not found | VIE");
  await expect(page.getByRole("heading", { name: "This page does not exist" })).toBeVisible();
  // A page with little on it starts at the same place as a full one.
  const left = () => page.getByRole("main").evaluate((main) => main.getBoundingClientRect().left);
  const start = await left();
  await expect(current(page)).toHaveCount(0);
  await page.getByRole("link", { name: "Go to the start" }).click();
  await expect(page).toHaveURL("/");
  await expect.poll(left).toBe(start);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`every shared part is accessible in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const answer = await page.goto("/components");
    // A copy that people use does not have this page.
    test.skip(answer?.status() === 404, "This page is only in the development version");
    await expect(page.getByText("Local AI").first()).toBeVisible();
    await expect(page.getByText("Parts checked")).toBeVisible();
    await page.getByRole("button", { name: "Add thing" }).click();
    await expect(page.getByText("This is only an example.")).toBeVisible();

    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes.length}`)).toEqual([]);
    await page.setViewportSize({ width: 320, height: 640 });
    await expectNoSidewaysScroll(page);
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    await expectNoSidewaysScroll(page);
  });
}
