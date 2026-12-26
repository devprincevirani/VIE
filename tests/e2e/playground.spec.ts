import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import AxeBuilder from "@axe-core/playwright";
import type { ActivateAiModelRequest, AiModel } from "@vie/contracts";
import { expect, type Page, type Route, test } from "@playwright/test";

// Core and Image are faked here, so these tests need only the web app.
const IMAGE_ID = "0199a000-0000-7000-8000-0000000000a1";
const ANALYSIS_ID = "0199a000-0000-7000-8000-0000000000b1";
const UPLOAD_URL = "/files/photo.jpg?signature=test";
const CREATED_AT = "2026-12-26T10:00:00.000Z";

const LOCAL: AiModel = {
  id: "0199a000-0000-7000-8000-0000000000c1",
  platform: "local",
  platform_name: "Local AI",
  ai: "local",
  model: "LFM3-VL-2B",
  model_name: "LFM3-VL 2B",
  address: null,
  has_key: false,
  is_active: true,
  available: true,
  unavailable_reason: null,
};
const GROQ: AiModel = {
  ...LOCAL,
  id: "0199a000-0000-7000-8000-0000000000c2",
  platform: "groq",
  platform_name: "Groq",
  ai: "online",
  model: "qwen/qwen3.8-27b",
  model_name: "qwen/qwen3.8-27b",
  has_key: true,
  is_active: false,
};
const GROQ_NO_KEY: AiModel = {
  ...GROQ,
  has_key: false,
  available: false,
  unavailable_reason: "no_key",
};

const image = {
  id: IMAGE_ID,
  status: "processing",
  file_name: "room.png",
  width: null,
  height: null,
  rejected_reason: null,
  display_url: null,
  thumbnail_url: null,
  created_at: CREATED_AT,
};
const analysis = {
  contract_version: "1.0",
  id: ANALYSIS_ID,
  status: "queued",
  ai: "local",
  ai_name: "Local AI",
  profile: { id: IMAGE_ID, version: 1 },
  images: [{ id: IMAGE_ID, classifications: [], objects: [], texts: [] }],
  data: null,
  executions: [],
  validation: { schema_valid: true, rule_violations: [] },
  review: { status: "not_required", reasons: [] },
  error: null,
  created_at: CREATED_AT,
  started_at: null,
  finished_at: null,
};

const STEPS = ["create", "upload", "complete", "analyze"] as const;
type StepName = (typeof STEPS)[number];
type Answer = (route: Route) => Promise<void>;

const works: Record<StepName, Answer> = {
  create: (route) =>
    route.fulfill({
      status: 201,
      json: {
        image: { ...image, status: "waiting_for_upload" },
        upload: { url: UPLOAD_URL, method: "PUT", headers: {}, expires_at: CREATED_AT },
      },
    }),
  upload: (route) => route.fulfill({ status: 204 }),
  complete: (route) => route.fulfill({ status: 202, json: image }),
  analyze: (route) => route.fulfill({ status: 202, json: analysis }),
};

const fails = (detail: string): Answer => {
  return (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/problem+json",
      json: {
        type: "about:blank",
        title: "Not available",
        status: 503,
        code: "service_unavailable",
        detail,
        request_id: "req-1",
      },
    });
};

/** Fakes the services. Change `answers` or `ais` during a test to change what they say. */
async function fakeServices(page: Page) {
  const services = {
    ais: [LOCAL, GROQ_NO_KEY],
    answers: { ...works },
    requests: [] as StepName[],
    sentAnalysis: null as unknown,
  };
  const handle = (address: string | RegExp, name: StepName) =>
    page.route(address, async (route) => {
      services.requests.push(name);
      if (name === "analyze") services.sentAnalysis = route.request().postDataJSON();
      await services.answers[name](route);
    });

  await page.route("**/api/v1/ai-models", (route) =>
    route.fulfill({ json: { items: services.ais, platforms: [] } }),
  );
  await page.route("**/api/v1/ai-models/active", (route) => {
    const { id } = route.request().postDataJSON() as ActivateAiModelRequest;
    services.ais = services.ais.map((ai) => ({ ...ai, is_active: ai.id === id }));
    return route.fulfill({ json: services.ais.find(({ is_active }) => is_active) });
  });
  await handle("**/api/v1/images", "create");
  await handle("**/files/**", "upload");
  await handle("**/api/v1/images/*/complete", "complete");
  await handle("**/api/v1/analyses", "analyze");
  // The result page belongs to other tests. It only needs an answer here.
  await page.route(`**/api/v1/analyses/${ANALYSIS_ID}`, (route) =>
    route.fulfill({ json: analysis }),
  );
  await page.route(`**/api/v1/images/${IMAGE_ID}`, (route) => route.fulfill({ json: image }));
  return services;
}

async function choosePhoto(page: Page) {
  const photo = await page.screenshot({ type: "png" });
  await page
    .getByLabel("Choose photo")
    .setInputFiles({ name: "room.png", mimeType: "image/png", buffer: photo });
  await expect(page.getByRole("img", { name: "The photo you chose" })).toBeVisible();
}

/** The first visit to the result page may wait until the development server has built it. */
const expectResultPage = (page: Page) =>
  expect(page).toHaveURL(`/analyses/${ANALYSIS_ID}`, { timeout: 20_000 });

const analyzeButton = (page: Page) => page.getByRole("button", { name: "Analyze" });
const localAi = (page: Page) => page.getByRole("radio", { name: /^Local AI/ });
const groq = (page: Page) => page.getByRole("radio", { name: /^Groq/ });

async function expectNoSidewaysScroll(page: Page) {
  const extraWidth = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extraWidth).toBe(0);
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.length}`)).toEqual([]);
}

test("sends a photo to the local AI and opens the result", async ({ page }) => {
  const services = await fakeServices(page);
  await page.goto("/");
  await expect(page).toHaveTitle("Analyze a photo | VIE");
  await expect(analyzeButton(page)).toBeDisabled();
  await choosePhoto(page);

  await analyzeButton(page).dblclick();
  await expectResultPage(page);
  expect(services.requests).toEqual(["create", "upload", "complete", "analyze"]);
  expect(services.sentAnalysis).toEqual({ image_ids: [IMAGE_ID], ai_model_id: LOCAL.id });
});

test("shows how much of a slow upload is done", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium can slow the network down.");
  await fakeServices(page);
  // A real server, because an answer from page.route sends nothing over the network.
  const server = createServer((request, response) => {
    request.resume().on("end", () => response.writeHead(204).end());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await page.route("**/files/**", (route) => route.continue({ url: `http://127.0.0.1:${port}/` }));
  await page.goto("/");
  await page.getByLabel("Choose photo").setInputFiles({
    name: "large.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.alloc(3 * 1024 * 1024),
  });
  const network = await page.context().newCDPSession(page);
  await network.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: 1024 * 1024,
  });

  await analyzeButton(page).click();
  const progress = page.getByRole("progressbar", { name: "Upload" });
  await expect(page.getByText("Uploading the photo")).toBeVisible();
  await expect
    .poll(async () => Number(await progress.getAttribute("value")), { intervals: [100] })
    .toBeGreaterThan(10);
  await expect(localAi(page)).toBeDisabled();
  await page.close();
  server.close();
});

for (const step of STEPS) {
  test(`explains when "${step}" fails, and continues from there`, async ({ page }) => {
    const services = await fakeServices(page);
    services.answers[step] = fails("The photo cannot be saved now. Try again in a minute.");
    await page.goto("/");
    await choosePhoto(page);
    await analyzeButton(page).click();

    const alert = page.getByRole("alert").filter({ hasText: "cannot be saved now" });
    await expect(alert).toBeVisible();
    await expect(page.getByRole("img", { name: "The photo you chose" })).toBeVisible();
    await expect(localAi(page)).toBeChecked();

    services.answers[step] = works[step];
    services.requests.length = 0;
    await analyzeButton(page).click();
    await expectResultPage(page);
    // A finished upload is not repeated.
    const again = step === "upload" ? STEPS : STEPS.slice(STEPS.indexOf(step));
    expect(services.requests).toEqual(again);
  });
}

test("says that VIE cannot be reached when the connection breaks", async ({ page }) => {
  const services = await fakeServices(page);
  services.answers.upload = (route) => route.abort("connectionreset");
  await page.goto("/");
  await choosePhoto(page);
  await analyzeButton(page).click();
  await expect(page.getByText("VIE cannot be reached.")).toBeVisible();
  await expect(analyzeButton(page)).toBeEnabled();
});

test("explains why another AI cannot work, and notices when it can", async ({ page }) => {
  const services = await fakeServices(page);
  await page.goto("/");
  await choosePhoto(page);
  await expect(localAi(page)).toBeChecked();
  await expect(page.getByText("The photo is not sent to anyone.")).toBeVisible();

  await groq(page).check();
  await expect(page.getByText("Sends the photo to Groq.")).toBeVisible();
  await expect(page.getByText("Groq has no key.")).toBeVisible();
  await expect(analyzeButton(page)).toBeDisabled();
  await expect(page.getByRole("link", { name: "Add or change AI" })).toHaveAttribute(
    "href",
    "/ai-models",
  );

  services.ais = [
    { ...LOCAL, is_active: false },
    { ...GROQ, is_active: true },
  ];
  await expect(analyzeButton(page)).toBeEnabled({ timeout: 10_000 });
  await expect(groq(page)).toBeChecked();
  await analyzeButton(page).click();
  await expectResultPage(page);
  expect(services.sentAnalysis).toEqual({ image_ids: [IMAGE_ID], ai_model_id: GROQ.id });
});

test("remembers the choice, and shows it again", async ({ page }) => {
  await fakeServices(page);
  await page.goto("/");
  const saved = page.waitForResponse("**/api/v1/ai-models/active");
  await groq(page).check();
  await saved;
  await page.reload();
  await expect(groq(page)).toBeChecked();
});

test("takes a dropped and a pasted photo, and refuses other files", async ({ page }) => {
  await fakeServices(page);
  await page.goto("/");
  await expect(localAi(page)).toBeEnabled();

  const send = (kind: "drop" | "paste", name: string, type: string) =>
    page.evaluate(
      ([kind, name, type]) => {
        const files = new DataTransfer();
        files.items.add(new File(["not a real photo"], name, { type }));
        document.body.dispatchEvent(
          kind === "drop"
            ? new DragEvent("drop", { dataTransfer: files, bubbles: true, cancelable: true })
            : new ClipboardEvent("paste", { clipboardData: files, bubbles: true }),
        );
      },
      [kind, name, type] as const,
    );

  await send("drop", "notes.pdf", "application/pdf");
  await expect(page.getByText(/^notes\.pdf is not a JPEG/)).toBeVisible();
  await send("drop", "IMG_1.HEIC", "");
  await expect(page.getByText("The preview comes after the upload")).toBeVisible();
  await expect(page.getByText("IMG_1.HEIC, 1 KB")).toBeVisible();
  await expect(page.getByText(/^notes\.pdf is not a JPEG/)).toBeHidden();
  await send("paste", "pasted.png", "image/png");
  await expect(page.getByText("pasted.png, 1 KB")).toBeVisible();
});

test("works with only the keyboard", async ({ page }) => {
  await fakeServices(page);
  await page.goto("/");
  await choosePhoto(page);
  await expect(analyzeButton(page)).toBeEnabled();

  await page.getByLabel("Change photo").focus();
  // A phone also has the button for its camera on the way.
  if (await page.getByLabel("Take photo").isVisible()) await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(localAi(page)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(groq(page)).toBeChecked();
  await page.keyboard.press("ArrowUp");
  await expect(localAi(page)).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Add or change AI" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(analyzeButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expectResultPage(page);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`is accessible and fits a very small screen in ${colorScheme} mode`, async ({ page }) => {
    const services = await fakeServices(page);
    services.answers.create = fails("The photo cannot be saved now. Try again in a minute.");
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/");
    await expect(localAi(page)).toBeEnabled();
    await expectAccessible(page);

    await page.setViewportSize({ width: 320, height: 640 });
    await choosePhoto(page);
    await analyzeButton(page).click();
    await expect(page.getByText("cannot be saved now")).toBeVisible();
    await groq(page).check();
    await expect(page.getByText("Groq has no key.")).toBeVisible();
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    await expectNoSidewaysScroll(page);
  });
}
