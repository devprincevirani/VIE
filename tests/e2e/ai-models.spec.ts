import AxeBuilder from "@axe-core/playwright";
import type { ActivateAiModelRequest, AiModel, AiModelsResponse, Problem } from "@vie/contracts";
import { expect, type Page, test } from "@playwright/test";
import { logIn } from "./log-in.js";

test.beforeEach(({ page }) => logIn(page));

// Core is faked here. No test sends a key to a company.
const KEY = "gsk_not_a_real_key";

const LOCAL: AiModel = {
  id: "0199a000-0000-7000-8000-0000000000c1",
  platform: "local",
  platform_name: "Local AI – Fast",
  ai: "local",
  model: "LFM3-VL-2B-Q4",
  model_name: "LFM3-VL 2B Q4",
  note: "Quicker.",
  address: null,
  has_key: false,
  is_active: true,
  available: true,
  unavailable_reason: null,
  needs_loading: false,
};
const CAREFUL: AiModel = {
  ...LOCAL,
  id: "0199a000-0000-7000-8000-0000000000c4",
  platform_name: "Local AI – Careful",
  model: "LFM3-VL-2B-Q8",
  model_name: "LFM3-VL 2B Q8",
  note: "A little slower. Fewer mistakes about damage.",
  is_active: false,
  needs_loading: true,
};
const GROQ: AiModel = {
  ...LOCAL,
  id: "0199a000-0000-7000-8000-0000000000c2",
  platform: "groq",
  platform_name: "Groq",
  ai: "online",
  model: "qwen/qwen3.8-27b",
  model_name: "qwen/qwen3.8-27b",
  note: null,
  has_key: true,
  is_active: false,
};
const GEMINI: AiModel = {
  ...GROQ,
  id: "0199a000-0000-7000-8000-0000000000c3",
  platform: "gemini",
  platform_name: "Google Gemini",
  model: "gemini-flash-latest",
  model_name: "gemini-flash-latest",
};
const PLATFORMS: AiModelsResponse["platforms"] = [
  {
    id: "groq",
    name: "Groq",
    ai: "online",
    needs_key: true,
    needs_address: false,
    suggested_model: GROQ.model,
    key_page: "https://console.groq.com/keys",
  },
  {
    id: "other",
    name: "Other",
    ai: "online",
    needs_key: true,
    needs_address: true,
    suggested_model: null,
    key_page: null,
  },
];
/** Many, and one with a long name, to see that they fit. */
const MODELS = [
  ...Array.from({ length: 40 }, (_, index) => `llama-${index + 10}`),
  `a-company-with-a-long-name/${"a-model-with-a-long-name-".repeat(3)}instruct`,
  GROQ.model,
];

const WRONG_KEY: Problem = {
  type: "about:blank",
  title: "Not valid",
  status: 400,
  code: "invalid_request",
  detail: "Some fields are not valid.",
  request_id: "req-1",
  errors: [{ path: "key", message: "Groq does not accept this key." }],
};

/** Fakes Core. It accepts only the key above. */
async function fakeCore(page: Page, ...ais: AiModel[]) {
  const core = { ais, addresses: [] as string[] };
  page.on("request", (request) => core.addresses.push(request.url()));

  await page.route("**/api/v1/ai-models", (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({ json: { items: core.ais, platforms: PLATFORMS } });
    }
    const added = { ...GROQ, is_active: core.ais.length === 0 };
    core.ais = [...core.ais, added];
    return route.fulfill({ status: 201, json: added });
  });
  await page.route("**/api/v1/ai-models/available", (route) => {
    const { key } = route.request().postDataJSON() as { key: string };
    return key === KEY
      ? route.fulfill({ json: { models: MODELS } })
      : route.fulfill({
          status: 400,
          json: WRONG_KEY,
          contentType: "application/problem+json",
        });
  });
  await page.route("**/api/v1/ai-models/active", (route) => {
    const { id } = route.request().postDataJSON() as ActivateAiModelRequest;
    core.ais = core.ais.map((ai) => ({ ...ai, is_active: ai.id === id }));
    return route.fulfill({ json: core.ais.find(({ is_active }) => is_active) });
  });
  await page.route(`**/api/v1/ai-models/${GROQ.id}`, (route) => {
    core.ais = core.ais.filter(({ id }) => id !== GROQ.id);
    return route.fulfill({ status: 204 });
  });
  return core;
}

const cards = (page: Page) =>
  page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 2 }) });

const row = (page: Page, name: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });

async function expectGoodPage(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.length}`)).toEqual([]);
  await expectNoSidewaysScroll(page);
}

async function expectNoSidewaysScroll(page: Page) {
  const extraWidth = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extraWidth).toBe(0);
}

test("adds an AI with a key, and uses it", async ({ page }) => {
  const core = await fakeCore(page, LOCAL);
  await page.goto("/");
  await page.getByRole("link", { name: "AI models" }).click();
  await expect(page).toHaveTitle("AI models | VIE");
  await expect(row(page, "Local AI – Fast")).toContainText("In use");

  await page.getByRole("button", { name: "Add AI" }).click();
  await page.getByLabel("Platform").selectOption("Groq");
  await expect(page.getByText(/Sends the photo to Groq\. With a free key/)).toBeVisible();
  await page.getByLabel("Key", { exact: true }).fill("wrong");
  await page.getByRole("button", { name: "Find models" }).click();
  await expect(page.getByText("Groq does not accept this key.")).toBeVisible();
  await expect(page.getByLabel("Key", { exact: true })).toBeFocused();

  await page.getByLabel("Key", { exact: true }).fill(KEY);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("radio", { name: GROQ.model })).toBeChecked();
  await expect(page.getByLabel("Model", { exact: true })).toHaveValue(GROQ.model);
  await page.getByRole("button", { name: "Save AI" }).click();

  const groq = row(page, "Groq");
  await groq.getByRole("button", { name: /^Use this/ }).click();
  await expect(groq).toContainText("In use");
  await expect(row(page, "Local AI – Fast")).not.toContainText("In use");
  // It moved to the first place, and the keyboard moved with it.
  await expect(page.getByRole("listitem").filter({ hasText: "In use" })).toHaveCount(1);
  await expect(cards(page).first()).toContainText("Groq");
  await expect(groq.getByRole("heading")).toBeFocused();
  await expect(groq.getByRole("heading")).toBeInViewport();
  await page.reload();
  await expect(groq).toContainText("In use");
  await expect(cards(page).first()).toContainText("Groq");

  // The key was only in what the page sent, never in an address or in the browser.
  expect(core.addresses.filter((address) => address.includes(KEY))).toEqual([]);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    KEY,
  );
});

test("leads from the start to the first AI when there is none", async ({ page }) => {
  await fakeCore(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await expect(page.getByText(/^VIE has no AI yet/)).toBeVisible();
  await expectGoodPage(page);
  await page.getByRole("link", { name: "Add AI", exact: true }).click();
  await expect(page).toHaveTitle("AI models | VIE");
  await expect(page.getByText(/^VIE has no AI yet/)).toBeVisible();
  await expectGoodPage(page);

  await page.getByRole("button", { name: "Add AI" }).click();
  await page.getByLabel("Platform").selectOption("Groq");
  await page.getByLabel("Key", { exact: true }).fill(KEY);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("radio", { name: GROQ.model })).toBeChecked();
  await page.getByRole("button", { name: "Save AI" }).click();
  await expect(row(page, "Groq")).toContainText("In use");
});

test("changes to the other local AI, and says that it must load first", async ({ page }) => {
  await fakeCore(page, LOCAL, CAREFUL);
  await page.goto("/ai-models");
  await expect(row(page, "Local AI – Fast")).toContainText("Quicker.");
  const careful = row(page, "Local AI – Careful");
  await expect(careful).toContainText("Fewer mistakes about damage.");
  await expect(careful).not.toContainText("must load first");
  await careful.getByRole("button", { name: /^Use this/ }).click();
  await expect(careful).toContainText("In use");
  await expect(careful).toContainText("must load first");
});

test("deletes an AI with only the keyboard", async ({ page }) => {
  await fakeCore(page, LOCAL, GROQ);
  await page.goto("/ai-models");
  const ask = page.getByRole("button", { name: /^Delete AI/ });
  await ask.focus();
  await page.keyboard.press("Enter");
  const question = page.getByRole("dialog", { name: "Delete this AI?" });
  await expect(question.getByRole("button", { name: "Keep AI" })).toBeFocused();
  await expectGoodPage(page);
  await page.keyboard.press("Escape");
  await expect(ask).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Groq, qwen/qwen3.8-27b was deleted.")).toBeVisible();
  await expect(row(page, "Groq")).toBeHidden();
  await expect(page.getByRole("button", { name: /^Delete AI/ })).toBeHidden();
});

test("draws where the photo goes, and says nothing twice to a screen reader", async ({ page }) => {
  await fakeCore(page, LOCAL, GROQ);
  await page.goto("/ai-models");
  await expect(
    row(page, "Local AI – Fast").getByText("This computer", { exact: true }),
  ).toBeVisible();
  await expect(row(page, "Groq").getByText("Your photo")).toBeVisible();
  const heard = await page.getByRole("main").ariaSnapshot();
  expect(heard).toContain("Sends the photo to Groq.");
  expect(heard).not.toContain("Your photo");
  expect(heard).not.toMatch(/This computer/);

  // Longer than 5 seconds would need a button to stop it.
  const motion = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) => (animation as CSSAnimation).animationName === "travel")
      .map((animation) => Number(animation.effect?.getComputedTiming().endTime)),
  );
  expect(motion).toHaveLength(2);
  expect(Math.max(...motion)).toBeLessThanOrEqual(5_000);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`is accessible and fits a very small screen in ${colorScheme} mode`, async ({ page }) => {
    const groqWithoutKey: AiModel = {
      ...GROQ,
      has_key: false,
      available: false,
      unavailable_reason: "no_key",
    };
    const localAis = [
      { ...LOCAL, is_active: false },
      { ...CAREFUL, is_active: true },
    ];
    await fakeCore(page, ...localAis, groqWithoutKey, GEMINI);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/ai-models");
    await expect(page.getByText("Groq has no key.")).toBeVisible();
    await expect(page.getByText(/must load first/)).toBeVisible();
    await expectGoodPage(page);

    await page.getByRole("button", { name: "Add AI" }).click();
    await page.getByLabel("Platform").selectOption("Other");
    await page.getByLabel("Key", { exact: true }).fill(KEY);
    await page.getByRole("button", { name: "Find models" }).click();
    await expect(page.getByText("Write the address.")).toBeVisible();
    await page.getByLabel("Address").fill("https://ai.example.com/v1");
    await page.getByRole("button", { name: "Find models" }).click();
    await expect(page.getByText("Found 42 models.")).toBeVisible();
    await expectGoodPage(page);
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    await expectNoSidewaysScroll(page);
  });
}
