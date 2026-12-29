import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { Analysis, AnalysisList, Image, Problem } from "@vie/contracts";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { logIn } from "./log-in.js";

test.beforeEach(({ page }) => logIn(page));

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
  profile: { id: IMAGE_ID, name: "Renovation", version: 1 },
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

const DOOR = found("Door", 0.1, 0.125, 0.25, 0.375);
const BUMPER = found("Bumper", 0.6, 0.6, 0.3, 0.2);
/** In the shape that a person designed, so also with their names for the fields. */
const answer = {
  vehicleType: "Car",
  isDrivable: false,
  plate: null,
  damages: [
    { part: "Door", severity: "high", place: DOOR.box },
    { part: "Bumper", severity: "low", place: BUMPER.box },
  ],
  notes: [],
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

/** The places are exact when nothing moves any more. */
async function chooseView(page: Page, name: "Objects" | "3D") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const button = page.getByRole("button", { name, exact: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() =>
    Promise.allSettled(document.getAnimations().map(({ finished }) => finished)),
  );
}
const turnOf = (page: Page) =>
  page
    .locator(".stage-scene")
    .evaluate((scene) =>
      ["--turn-x", "--turn-y"].map((name) => parseFloat(scene.style.getPropertyValue(name))),
    );

/** Numbers and names of which a corner is under something else. */
const coveredTags = (page: Page, inset: number) =>
  page.locator("[data-tag]").evaluateAll(
    (elements, edge) =>
      elements
        .filter((element) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          const corners = [
            [x + edge, y + edge],
            [x + width - edge, y + edge],
            [x + edge, y + height - edge],
            [x + width - edge, y + height - edge],
          ] as const;
          return corners.some(
            ([left, top]) => !element.contains(document.elementFromPoint(left, top)),
          );
        })
        .map(({ textContent }) => textContent),
    inset,
  );

/** Nothing covers its middle. */
const isOnTop = (button: Locator) =>
  button.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return document.elementFromPoint(x + width / 2, y + height / 2) === element;
  });

test("draws each box in the right place on the photo", async ({ page }) => {
  await answerWith(page, completed);
  await page.goto(`/analyses/${ID}`);
  await chooseView(page, "Objects");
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

test("gives every object one color, on its box, its number and in the list", async ({ page }) => {
  await answerWith(page, completed);
  await page.goto(`/analyses/${ID}`);
  const colorOf = (selector: string, name: "color" | "backgroundColor") =>
    page
      .locator(selector)
      .evaluate((element, property) => getComputedStyle(element)[property], name);
  await expect(page.locator("[data-box]")).toHaveCount(3);
  const colors = await Promise.all(
    [1, 2, 3].map(async (number) => {
      const box = await colorOf(`[data-box="${number}"]`, "color");
      expect(await colorOf(`[data-tag="${number}"] [data-mark]`, "backgroundColor")).toBe(box);
      expect(await colorOf(`[data-row="${number}"] [data-mark]`, "backgroundColor")).toBe(box);
      return box;
    }),
  );
  expect(new Set(colors).size).toBe(3);
});

test("chooses an object with the keyboard", async ({ page }) => {
  await answerWith(page, completed);
  await page.goto(`/analyses/${ID}`);
  const outlet = page.getByRole("button", { name: /Electrical outlet/ });
  await outlet.focus();
  await page.keyboard.press("Enter");
  await expect(outlet).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-box="1"]')).toHaveCSS("opacity", "1");
  await expect(page.locator('[data-box="2"]')).toHaveCSS("opacity", "0");
  await expect(page.locator("[data-tag]")).toHaveText(["1 Electrical outlet"]);

  // All its values are in the details, and closing them does not lose the keyboard.
  const details = page.getByRole("group", { name: "Check the result" });
  await expect(details).toContainText("Condition");
  await details.getByRole("button", { name: "Close the details" }).click();
  await expect(outlet).toHaveAttribute("aria-pressed", "false");
  await expect(details.getByRole("button", { name: "Check the objects" })).toBeFocused();
});

test("has the names on the photo only where they cover nothing", async ({ page, isMobile }) => {
  const close = Array.from({ length: 12 }, (_, index) =>
    found(`chair_${index + 10}`, 0.4 + (index % 4) * 0.03, 0.4 + (index % 3) * 0.05, 0.04, 0.06),
  );
  await answerWith(page, withObjects([...close, found("window", 0.05, 0.1, 0.1, 0.2)]));
  await page.goto(`/analyses/${ID}`);
  await expect(page.locator("[data-tag]")).toHaveCount(13);
  // A phone has no space for names. The list and the chosen object say them.
  await expect(page.locator('[data-tag="13"]')).toHaveText(isMobile ? "13" : "13 Window");
  await expect.poll(() => coveredTags(page, 2)).toEqual([]);

  await page.getByRole("button", { name: "Photo", exact: true }).click();
  await expect(page.locator("[data-tag]")).toHaveCount(0);
  await page.locator('[data-row="13"]').click();
  await expect(page.locator("[data-tag]")).toHaveText(["13 Window"]);
});

test("marks an object on the photo and in the list when a mouse points at it", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "A finger cannot point.");
  await answerWith(page, completed);
  await page.goto(`/analyses/${ID}`);
  const isWhole = (number: number) => page.locator(`[data-box="${number}"][data-whole]`);
  await page.locator('[data-row="3"]').hover();
  await expect(isWhole(3)).toHaveCount(1);
  await page.locator('[data-box="1"]').hover();
  await expect(isWhole(3)).toHaveCount(0);
  await expect(isWhole(1)).toHaveCount(1);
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
  await expect.poll(() => coveredTags(page, 2)).toEqual([]);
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

test("opens flat, and remembers the choice", async ({ page }) => {
  await answerWith(page, completed);
  await page.goto(`/analyses/${ID}`);
  const [first, second] = ["Objects", "3D"] as const;
  await expect(page.getByRole("button", { name: first, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await chooseView(page, second);
  await expect(page.getByRole("button", { name: second, exact: true })).toBeFocused();
  await chooseView(page, first);
  await expect(page.getByRole("button", { name: first, exact: true })).toBeFocused();
  await chooseView(page, second);
  await page.reload();
  await expect(page.getByRole("button", { name: second, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`lifts the objects off the photo in 3D, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    // Small objects before and behind each other, and large ones around them.
    const small = Array.from({ length: 12 }, (_, index) =>
      found(`part_${index + 10}`, 0.3 + (index % 4) * 0.05, 0.4 + (index % 3) * 0.06, 0.06, 0.08),
    );
    const large = [found("wall", 0.05, 0.05, 0.9, 0.9), found("window", 0.25, 0.3, 0.4, 0.5)];
    await answerWith(page, withObjects([...small, ...large]));
    await page.goto(`/analyses/${ID}`);
    await chooseView(page, "3D");
    await expect(page.getByText("It is not a real distance.")).toBeVisible();

    // The smaller an object is, the higher it lifts.
    const heightOf = (number: number) =>
      page
        .locator(`[data-box="${number}"]`)
        .evaluate((box) => new DOMMatrix(getComputedStyle(box).transform).m43);
    const [part, wall, window] = await Promise.all([heightOf(1), heightOf(13), heightOf(14)]);
    expect(wall).toBeGreaterThan(0);
    expect(window).toBeGreaterThan(wall);
    expect(part).toBeGreaterThan(window);
    await expect.poll(() => coveredTags(page, 3)).toEqual([]);
    await expectGoodPage(page);

    // A chosen object comes out even more, and says its name.
    await page.getByRole("button", { name: /Window/ }).click();
    await expect(page.locator('[data-tag="14"]')).toHaveText("14 Window");
    await expect.poll(() => heightOf(14)).toBeGreaterThan(window);
    await expectGoodPage(page);

    await chooseView(page, "Objects");
    await expect(page.locator('[data-tag="14"]')).toHaveText("14 Window");
    await expect(page.locator('[data-box="1"]')).toHaveCSS("opacity", "0");
  });
}

test("keeps every lifted object inside the frame, also a chosen one", async ({ page }) => {
  // Tall objects at the edges of the photo lift out of it the most.
  const objects = [
    found("floor", 0.05, 0.75, 0.9, 0.25),
    found("wall_cabinet", 0.66, 0, 0.26, 0.34),
    found("shelf", 0, 0.05, 0.12, 0.3),
    found("stove", 0.88, 0.6, 0.12, 0.4),
    found("socket", 0, 0.94, 0.04, 0.06),
    found("lamp", 0.96, 0, 0.04, 0.06),
  ];
  await answerWith(page, withObjects(objects));
  await page.goto(`/analyses/${ID}`);
  await chooseView(page, "3D");

  const outside = () =>
    page.locator("[data-box], [data-tag]").evaluateAll((elements) => {
      const frame = document.querySelector(".stage")?.getBoundingClientRect() ?? new DOMRect();
      return elements
        .filter((element) => {
          const { left, top, right, bottom } = element.getBoundingClientRect();
          const isInside =
            left >= frame.left &&
            top >= frame.top &&
            right <= frame.right &&
            bottom <= frame.bottom;
          return !isInside;
        })
        .map((element) => element.getAttribute("data-box") ?? element.textContent);
    });
  await expect.poll(outside).toEqual([]);
  for (const name of [/Wall cabinet/, /Shelf/, /Stove/]) {
    await page.getByRole("button", { name }).click();
    await expect.poll(outside).toEqual([]);
  }
});

test("turns the photo with the keyboard, with buttons and by dragging", async ({ page }) => {
  await answerWith(page, completed);
  await page.goto(`/analyses/${ID}`);
  await chooseView(page, "3D");
  const start = await turnOf(page);
  expect(start).toEqual([14, -32]);

  await page.getByRole("group", { name: /^Photo in 3D/ }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowUp");
  expect(await turnOf(page)).toEqual([22, -22]);
  await page.getByRole("button", { name: "Turn left" }).click();
  expect(await turnOf(page)).toEqual([22, -37]);
  await page.getByRole("button", { name: "Back to the start" }).click();
  expect(await turnOf(page)).toEqual(start);

  // A drag that starts and ends on an object does not choose it. A click does.
  await page.locator(".stage").scrollIntoViewIfNeeded();
  const floor = page.getByRole("button", { name: /Floor/ });
  const tag = await page.locator('[data-tag="2"]').boundingBox();
  if (!tag) throw new Error("The number of the floor is not visible");
  const [x, y] = [tag.x + tag.width / 2, tag.y + tag.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 4 });
  await page.mouse.move(x + 20, y, { steps: 4 });
  await page.mouse.up();
  expect((await turnOf(page))[1]).toBeGreaterThan(-32);
  await expect(floor).toHaveAttribute("aria-pressed", "false");

  await page.getByRole("button", { name: "Back to the start" }).click();
  await page.locator('[data-tag="2"]').click();
  await expect(floor).toHaveAttribute("aria-pressed", "true");
});

test("checks one object after the other, and keeps the answers", async ({ page }) => {
  await answerWith(page, completed);
  await page.goto(`/analyses/${ID}`);
  const bar = page.getByRole("group", { name: "Check the result" });
  await bar.getByRole("button", { name: "Check the objects" }).click();
  await expect(bar.getByRole("button", { name: "Right" })).toBeFocused();
  // The same button stays under the finger, or under the keyboard.
  await page.keyboard.press("Enter");
  await expect(bar).toContainText("1 of 3 checked");
  await expect(bar.getByRole("button", { name: "Right" })).toBeFocused();
  await bar.getByRole("button", { name: "Rename" }).click();
  await page.keyboard.type("Ceiling lamp");
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-row="2"]')).toContainText("Ceiling lamp");
  await expect(bar.getByRole("button", { name: "Right" })).toBeFocused();
  await expectGoodPage(page);
  await page.reload();
  await expect(bar).toContainText("2 of 3 checked");
  await expect(page.locator('[data-row="2"]')).toContainText("Ceiling lamp");
});

test("chooses a whole group with its title, and goes on to the next group", async ({ page }) => {
  await answerWith(
    page,
    withObjects([
      found("cabinet", 0.1, 0.1, 0.1, 0.2),
      found("cabinet", 0.3, 0.1, 0.1, 0.2),
      found("door", 0.5, 0.2, 0.1, 0.5),
      found("window", 0.7, 0.1, 0.1, 0.2),
      found("window", 0.85, 0.1, 0.1, 0.2),
    ]),
  );
  await page.goto(`/analyses/${ID}`);
  const bar = page.getByRole("group", { name: "Check the result" });
  const right = bar.getByRole("button", { name: "Right" });
  await page.getByRole("button", { name: "Cabinet 2 Select all" }).click();
  for (const [number, opacity] of ["1", "1", "0", "0", "0"].entries()) {
    await expect(page.locator(`[data-box="${number + 1}"]`)).toHaveCSS("opacity", opacity);
  }
  await expectGoodPage(page);
  await right.click();
  // The order of the page: first the groups, then what is there only once.
  await expect(bar).toContainText("Window, all 2");
  await right.click();
  await expect(bar).toContainText("3 Door");
  await right.click();
  await expect(bar).toContainText("5 of 5 checked");
  await expectGoodPage(page);
});

test("shows only the objects with one attribute value", async ({ page }) => {
  const like = (object: ReturnType<typeof found>, condition: string, width: string) => ({
    ...object,
    attributes: { condition, width },
  });
  await answerWith(
    page,
    withObjects([
      like(found("floor", 0, 0.8, 1, 0.2), "good", "400"),
      like(found("lamp", 0.7, 0.1, 0.1, 0.2), "good", "40"),
      like(found("window", 0.1, 0.1, 0.2, 0.2), "damaged", "40"),
    ]),
  );
  await page.goto(`/analyses/${ID}`);
  const card = (name: RegExp) => page.getByRole("list").getByRole("button", { name });

  // The bar shows the most important attribute at once.
  const bar = page.getByRole("group", { name: "Show only one condition" });
  await expect(bar.getByRole("button")).toHaveText(["Good 2", "Damaged 1"]);
  await bar.getByRole("button", { name: "Damaged 1" }).click();
  await expect(card(/Window/)).toBeVisible();
  await expect(card(/Floor/)).toBeHidden();
  await expect(page.locator('[data-box="1"]')).toHaveCSS("opacity", "0");
  await expect(page.locator('[data-box="3"]')).toHaveCSS("opacity", "1");
  await expectGoodPage(page);
  await page.getByRole("button", { name: "Clear the filter" }).click();
  await expect(card(/Floor/)).toBeVisible();

  // Everything else is in a menu that closes itself.
  const choice = page.getByRole("button", { name: "40 2", exact: true });
  await expect(choice).toBeHidden();
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await expect(choice).toBeInViewport({ ratio: 1 });
  await expectGoodPage(page);
  await page.keyboard.press("Escape");
  await expect(choice).toBeHidden();
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await choice.click();
  await expect(choice).toBeHidden();
  await expect(page.getByRole("button", { name: "Filter, Width: 40" })).toBeFocused();
  await expect(card(/Floor/)).toBeHidden();
  await expect(card(/Lamp/)).toBeVisible();
  await expectGoodPage(page);
});

test("gives the objects as JSON and as a CSV file", async ({ page }) => {
  await answerWith(page, completed);
  await page.goto(`/analyses/${ID}`);
  await page.getByRole("button", { name: "Data" }).click();
  await page.getByRole("button", { name: "JSON", exact: true }).click();
  await expect(page.getByRole("region", { name: "Objects as JSON" })).toContainText(
    '"label": "electrical_outlet"',
  );
  await expectGoodPage(page);

  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save CSV" }).click();
  const file = await saving;
  expect(file.suggestedFilename()).toBe(`vie-${ID}.csv`);
  const lines = readFileSync(await file.path(), "utf8").split("\r\n");
  expect(lines[0]).toContain("number,label,attributes.condition,box.x");
  expect(lines[3]).toBe("3,window,good,0.1,0.125,0.25,0.375,");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`shows an answer that a person designed, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await answerWith(page, {
      ...withObjects([DOOR, BUMPER]),
      profile: { id: IMAGE_ID, name: "Vehicle damage", version: 2 },
      data: answer,
    });
    await page.goto(`/analyses/${ID}`);
    await expect(page.getByRole("heading", { name: "2 objects found" })).toBeVisible();
    await expect(page.getByText("Vehicle damage, version 2")).toBeVisible();

    // What is about the whole photo has its own place. The objects look like in every other result.
    const about = page.getByRole("region", { name: "About the photo" });
    for (const words of ["Vehicle typeCar", "Is drivableNo", "PlateNot visible", "NotesNone"]) {
      await expect(about).toContainText(words);
    }
    // The numbers follow the answer. For Renovation they follow the names.
    const door = page.getByRole("button", { name: /^1\s*Door/ });
    await door.click();
    await expect(door).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[data-tag="1"]')).toHaveText("1 Door");
    await expect(page.locator('[data-box="1"]')).toHaveCSS("opacity", "1");
    await expect(page.locator('[data-box="2"]')).toHaveCSS("opacity", "0");
    await expectGoodPage(page);
    await page.setViewportSize({ width: 320, height: 640 });
    await expectGoodPage(page);

    // The photo stays at the top and the menu at the bottom. Neither covers a button with the focus.
    await page.getByRole("button", { name: "Data", exact: true }).click();
    const jsonButton = page.getByRole("button", { name: "JSON", exact: true });
    for (const from of [0, 10_000]) {
      await jsonButton.blur();
      await page.evaluate((top) => {
        window.scrollTo(0, top);
      }, from);
      await jsonButton.focus();
      await expect.poll(() => isOnTop(jsonButton)).toBe(true);
    }

    // Exactly the JSON of the person: their names, their order, and nothing added.
    await jsonButton.click();
    const json = JSON.stringify(answer, null, 2);
    expect(await page.getByRole("region", { name: "Answer as JSON" }).textContent()).toBe(json);
    await expectGoodPage(page);
    const saving = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save JSON" }).click();
    const file = await saving;
    expect(file.suggestedFilename()).toBe(`vie-${ID}.json`);
    expect(readFileSync(await file.path(), "utf8")).toBe(json);
  });
}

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
  await expect(page.locator(".stage-light")).toBeVisible();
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
  await expect(page.locator(".stage-light")).toHaveCount(0);
  await expectGoodPage(page);
});

test("lists earlier analyses", async ({ page }) => {
  const { id, status, ai, ai_name, created_at, finished_at, error } = completed;
  const item = { id, status, ai, ai_name, created_at, finished_at, error };
  const list: AnalysisList = {
    items: [
      {
        ...item,
        image_id: IMAGE_ID,
        object_count: 3,
        profile_name: "Renovation",
        task: "detect",
      },
      {
        ...item,
        id: crypto.randomUUID(),
        image_id: IMAGE_ID,
        object_count: 0,
        profile_name: "Vehicle damage",
        task: "extract",
      },
    ],
    next_cursor: null,
  };
  await answerWith(page, completed);
  await page.route("**/api/v1/analyses", (route) => route.fulfill({ json: list }));
  await page.goto("/analyses");
  await expectGoodPage(page);
  await expect(page.getByRole("link", { name: /Answer ready.*Vehicle damage/ })).toBeVisible();
  await page.getByRole("link", { name: "3 objects found" }).click();
  await expect(page.getByRole("heading", { name: "3 objects found" })).toBeVisible();
});

test("shows one card for one photo, and compares what two AIs found", async ({ page }) => {
  const OTHER = "0199a3c2-5b1e-7c44-9d0a-3f6e2b7a1c02";
  const { status, ai, created_at, finished_at, error } = completed;
  const item = {
    status,
    ai,
    created_at,
    finished_at,
    error,
    image_id: IMAGE_ID,
    profile_name: "Renovation",
    task: "detect",
  } as const;
  const list: AnalysisList = {
    items: [
      { ...item, id: ID, ai_name: "Local AI", object_count: 3 },
      { ...item, id: OTHER, ai_name: "Groq", object_count: 1 },
    ],
    next_cursor: null,
  };
  await answerWith(page, completed);
  const other = withObjects([found("window", 0.1, 0.125, 0.25, 0.375)]);
  await page.route(`**/api/v1/analyses/${OTHER}`, (route) =>
    route.fulfill({ json: { ...other, id: OTHER, ai_name: "Groq" } }),
  );
  await page.route("**/api/v1/analyses", (route) => route.fulfill({ json: list }));
  await page.goto("/analyses");
  await expect(page.getByRole("link", { name: /found/ })).toHaveCount(2);
  await expectGoodPage(page);

  await page.getByRole("link", { name: "Compare" }).click();
  await expect(page.getByText("the same number for 1 of 3 kinds of objects")).toBeVisible();
  await expect(page.getByRole("row", { name: /Floor/ })).toContainText("Different");
  await expect(page.getByRole("row", { name: /Window/ })).not.toContainText("Different");
  await expect(page.getByRole("link", { name: "History", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expectGoodPage(page);
});
