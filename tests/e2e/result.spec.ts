import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { Analysis, AnalysisList, Image, Problem } from "@vie/contracts";
import { expect, type Page, test } from "@playwright/test";

const ID = "0199a3c2-5b1e-7c44-9d0a-3f6e2b7a1c01";
const IMAGE_ID = "0199a3c1-2222-7aaa-8bbb-000000000002";
const TIME = "2026-12-26T10:00:00.000Z";

const image: Image = {
  id: IMAGE_ID,
  status: "ready",
  file_name: "room.svg",
  width: 1200,
  height: 800,
  rejected_reason: null,
  display_url: "/files/room.svg",
  thumbnail_url: "/files/room.svg",
  created_at: TIME,
};

/** Four coloured areas, so a box in the wrong place is easy to see in a screenshot. */
const picture = readFileSync(new URL("room.svg", import.meta.url));

const found = (label: string, x: number, y: number, width: number, height: number) => ({
  id: crypto.randomUUID(),
  label,
  attributes: { condition: "good" },
  box: { x, y, width, height },
  outline: null,
  confidence: null,
  execution_id: IMAGE_ID,
});

const completed: Analysis = {
  contract_version: "1.0",
  id: ID,
  status: "completed",
  ai: "local",
  ai_name: "Local AI",
  profile: { id: IMAGE_ID, version: 1 },
  images: [
    {
      id: IMAGE_ID,
      classifications: [],
      objects: [
        found("window", 0.1, 0.125, 0.25, 0.375),
        found("electrical_outlet", 0.8, 0.75, 0.05, 0.0625),
        found("floor", 0, 0.875, 1, 0.125),
      ],
      texts: [],
    },
  ],
  data: null,
  executions: [],
  validation: { schema_valid: true, rule_violations: [] },
  review: { status: "not_required", reasons: [] },
  error: null,
  created_at: TIME,
  started_at: TIME,
  finished_at: "2026-12-26T10:00:42.000Z",
};

function withObjects(objects: ReturnType<typeof found>[]): Analysis {
  const [photo] = completed.images;
  if (!photo) throw new Error("The example has no photo");
  return { ...completed, images: [{ ...photo, objects }] };
}

/** The answers are made up, so these tests need no AI. */
async function answerWith(page: Page, analysis: Analysis) {
  await page.route(`**/api/v1/analyses/${ID}`, (route) => route.fulfill({ json: analysis }));
  await page.route(`**/api/v1/images/${IMAGE_ID}`, (route) => route.fulfill({ json: image }));
  await page.route("**/files/room.svg", (route) =>
    route.fulfill({ body: picture, contentType: "image/svg+xml" }),
  );
}

async function expectGoodPage(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.length}`)).toEqual([]);
  const extraWidth = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extraWidth).toBe(0);
}

test("draws each box in the right place on the photo", async ({ page }) => {
  await answerWith(page, completed);
  await page.goto(`/analyses/${ID}`);
  await expect(page.getByRole("heading", { name: "3 objects found" })).toBeVisible();

  const photo = await page.getByRole("img", { name: "The analyzed photo" }).boundingBox();
  // The list is sorted by name, so the window is number 3.
  const box = await page.locator('[data-box="3"]').boundingBox();
  if (!photo || !box) throw new Error("The photo or its box is not visible");
  expect(box.x - photo.x).toBeCloseTo(photo.width * 0.1, 0);
  expect(box.y - photo.y).toBeCloseTo(photo.height * 0.125, 0);
  expect(box.width).toBeCloseTo(photo.width * 0.25, 0);
  expect(box.height).toBeCloseTo(photo.height * 0.375, 0);
  expect(photo.width / photo.height).toBeCloseTo(1.5, 1);
  await expectGoodPage(page);
});

test("chooses an object with the keyboard", async ({ page }) => {
  await answerWith(page, completed);
  await page.goto(`/analyses/${ID}`);
  const outlet = page.getByRole("button", { name: /Electrical outlet/ });
  await outlet.focus();
  await page.keyboard.press("Enter");
  await expect(outlet).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-box="1"]')).toHaveCSS("opacity", "1");
  await expect(page.locator('[data-box="2"]')).toHaveCSS("opacity", "0.25");
});

test("keeps the number of every object readable on a very small screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  // Twelve small objects close together, and a large one behind them.
  const small = Array.from({ length: 12 }, (_, index) =>
    found("electrical_outlet", 0.45 + (index % 4) * 0.02, 0.5 + (index % 3) * 0.03, 0.02, 0.03),
  );
  await answerWith(page, withObjects([...small, found("wall", 0.05, 0.05, 0.9, 0.9)]));
  await page.goto(`/analyses/${ID}`);
  const tags = page.locator("[data-tag]");
  await expect(tags).toHaveCount(13);

  const covered = await tags.evaluateAll((elements) =>
    elements
      .filter((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        const corners = [
          [x + 2, y + 2],
          [x + width - 2, y + 2],
          [x + 2, y + height - 2],
          [x + width - 2, y + height - 2],
        ] as const;
        return corners.some(([left, top]) => document.elementFromPoint(left, top) !== element);
      })
      .map(({ textContent }) => textContent),
  );
  expect(covered).toEqual([]);
  await expectGoodPage(page);
});

test("keeps the photo in view while an object is chosen in a long list", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const names = Array.from({ length: 40 }, (_, index) => `object_${index + 10}`);
  await answerWith(page, withObjects(names.map((name) => found(name, 0.4, 0.4, 0.1, 0.1))));
  await page.goto(`/analyses/${ID}`);
  await page.getByRole("button", { name: /Object 49/ }).click();
  await expect(page.locator('[data-box="40"]')).toBeInViewport();

  // A row that gets the focus on the way back is not under the photo.
  for (let row = 0; row < 15; row += 1) await page.keyboard.press("Shift+Tab");
  const row = await page.locator(":focus").boundingBox();
  const photo = await page.getByRole("img", { name: "The analyzed photo" }).boundingBox();
  if (!row || !photo) throw new Error("The row or the photo is not visible");
  expect(row.y).toBeGreaterThanOrEqual(photo.y + photo.height - 1);
});

test("deletes the photo with only the keyboard, and keeps the result", async ({ page }) => {
  await answerWith(page, completed);
  await page.goto(`/analyses/${ID}`);
  const ask = page.getByRole("button", { name: "Delete photo" });
  await ask.focus();
  await page.keyboard.press("Enter");
  const question = page.getByRole("dialog", { name: "Delete this photo?" });
  await expect(question.getByRole("button", { name: "Keep photo" })).toBeFocused();
  await expectGoodPage(page);
  await page.keyboard.press("Escape");
  await expect(question).toBeHidden();
  await expect(ask).toBeFocused();

  const gone: Problem = {
    type: "about:blank",
    title: "Not found",
    status: 404,
    code: "not_found",
    detail: "There is no photo with this ID.",
    request_id: "req-1",
  };
  await page.route(`**/api/v1/images/${IMAGE_ID}`, (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({ status: 204 })
      : route.fulfill({ status: 404, json: gone, contentType: "application/problem+json" }),
  );
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  const deleted = page.getByText("The photo was deleted.");
  await expect(deleted).toBeFocused();
  await expect(page.getByRole("heading", { name: "3 objects found" })).toBeVisible();
  await expectGoodPage(page);

  // The same after the page is opened again.
  await page.reload();
  await expect(deleted).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Window" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete photo" })).toBeHidden();
});

test("shows that it is still working, and why an analysis failed", async ({ page }) => {
  const empty = { ...withObjects([]), finished_at: null };
  await answerWith(page, { ...empty, status: "running" });
  await page.goto(`/analyses/${ID}`);
  await expect(page.getByRole("heading", { name: "Waiting for the AI" })).toBeVisible();
  await expectGoodPage(page);

  const detail = "The local AI took too long.";
  await answerWith(page, {
    ...empty,
    status: "failed",
    finished_at: TIME,
    error: { code: "timeout", detail },
  });
  await expect(page.getByRole("heading", { name: "The analysis failed" })).toBeVisible();
  await expect(page.getByText(detail)).toBeVisible();
  await expectGoodPage(page);
});

test("lists earlier analyses", async ({ page }) => {
  const { id, status, ai, ai_name, created_at, finished_at, error } = completed;
  const item = { id, status, ai, ai_name, created_at, finished_at, error };
  const list: AnalysisList = {
    items: [{ ...item, image_id: IMAGE_ID, object_count: 3 }],
    next_cursor: null,
  };
  await answerWith(page, completed);
  await page.route("**/api/v1/analyses", (route) => route.fulfill({ json: list }));
  await page.goto("/analyses");
  await expectGoodPage(page);
  await page.getByRole("link", { name: "3 objects found" }).click();
  await expect(page.getByRole("heading", { name: "3 objects found" })).toBeVisible();
});
