import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import AxeBuilder from "@axe-core/playwright";
import type {
  ActivateAiModelRequest,
  AiModel,
  Analysis,
  AnalysisSummary,
  RecognitionProfile,
} from "@vie/contracts";
import { expect, type Locator, type Page, type Route, test } from "@playwright/test";
import { logIn } from "./log-in.js";

test.beforeEach(({ page }) => logIn(page));

// Core and Image are faked here, so these tests need only the web app.
const IMAGE_ID = "0199a000-0000-7000-8000-0000000000a1";
const ANALYSIS_ID = "0199a000-0000-7000-8000-0000000000b1";
const UPLOAD_URL = "/files/photo.jpg?signature=test";
const CREATED_AT = "2026-12-26T10:00:00.000Z";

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
  id: "0199a000-0000-7000-8000-0000000000c3",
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
const GROQ_NO_KEY: AiModel = {
  ...GROQ,
  has_key: false,
  available: false,
  unavailable_reason: "no_key",
};

const RENOVATION: RecognitionProfile = {
  id: "0199a000-0000-7000-8000-0000000000d1",
  name: "Renovation",
  description: "Finds the parts of a room.",
  is_built_in: true,
  version: 1,
  task: { type: "detect", labels: [{ name: "wall", description: "" }], attributes: [] },
  updated_at: CREATED_AT,
};
const VEHICLE = ownTemplate(2, "Vehicle damage");

function ownTemplate(number: number, name: string): RecognitionProfile {
  return {
    id: `0199a000-0000-7000-8000-0000000000d${number}`,
    name,
    description: "Lists every damaged part, how bad the damage is, and where it is on the photo.",
    is_built_in: false,
    version: 1,
    task: {
      type: "extract",
      instructions: "List every damaged part.",
      answer: {
        kind: "group",
        hint: "",
        fields: [{ name: "summary", shape: { kind: "text", hint: "" } }],
      },
    },
    updated_at: CREATED_AT,
  };
}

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
  ai_name: LOCAL.platform_name,
  profile: { id: RENOVATION.id, name: "Renovation", version: 1 },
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

/** The photos that VIE analyzed before, newest first. */
const RUNNING = summary(1, { status: "running", finished_at: null });
const DELETED = summary(2, { object_count: 1 });
const NEWEST = summary(3, { object_count: 3 });
const EARLIER = [RUNNING, DELETED, NEWEST, summary(4), summary(5)];

function summary(number: number, changes: Partial<AnalysisSummary> = {}): AnalysisSummary {
  return {
    id: `0199a000-0000-7000-8000-0000000001a${number}`,
    status: "completed",
    ai: "local",
    ai_name: LOCAL.platform_name,
    created_at: CREATED_AT,
    finished_at: CREATED_AT,
    error: null,
    image_id: `0199a000-0000-7000-8000-0000000001b${number}`,
    object_count: 0,
    profile_name: "Renovation",
    task: "detect",
    ...changes,
  };
}

const object = (label: string, x: number) => ({
  id: IMAGE_ID,
  label,
  attributes: {},
  box: { x, y: 0.4, width: 0.15, height: 0.3 },
  outline: null,
  confidence: null,
  execution_id: IMAGE_ID,
});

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

const notFound = {
  type: "about:blank",
  title: "Not found",
  status: 404,
  code: "not_found",
  detail: "There is no photo with this ID.",
  request_id: "req-1",
};

/** Fakes the services. Change `answers`, `ais` or `templates` during a test to change what they say. */
async function fakeServices(page: Page, earlier: AnalysisSummary[] = []) {
  const services = {
    ais: [LOCAL, CAREFUL, GROQ_NO_KEY],
    templates: [RENOVATION, VEHICLE],
    answers: { ...works },
    requests: [] as StepName[],
    sentAnalysis: null as unknown,
  };
  const handle = (address: string | RegExp, name: StepName) =>
    page.route(address, async (route) => {
      // Reading a list or a photo is not a step.
      if (route.request().method() === "GET") return route.fallback();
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
  await page.route("**/api/v1/recognition-profiles", (route) =>
    route.fulfill({ json: { items: services.templates, ready_made: [] } }),
  );
  await fakeEarlierPhotos(page, earlier);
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

async function fakeEarlierPhotos(page: Page, earlier: AnalysisSummary[]) {
  await page.route("**/files/earlier.svg", (route) =>
    route.fulfill({ path: "tests/e2e/room.svg", contentType: "image/svg+xml" }),
  );
  await page.route("**/api/v1/analyses", (route) =>
    route.fulfill({ json: { items: earlier, next_cursor: null } }),
  );
  for (const { id, image_id } of earlier) {
    const result: Analysis = {
      ...analysis,
      id,
      contract_version: "1.0",
      status: "completed",
      ai: "local",
      images: [
        {
          id: image_id,
          classifications: [],
          objects: [object("ceiling_light", 0.1), object("chair", 0.3), object("chair", 0.6)],
          texts: [],
        },
      ],
      review: { status: "not_required", reasons: [] },
    };
    await page.route(`**/api/v1/analyses/${id}`, (route) => route.fulfill({ json: result }));
    await page.route(`**/api/v1/images/${image_id}`, (route) =>
      image_id === DELETED.image_id
        ? route.fulfill({ status: 404, json: notFound })
        : route.fulfill({
            json: {
              ...image,
              id: image_id,
              status: "ready",
              width: 1200,
              height: 800,
              display_url: "/files/earlier.svg",
              thumbnail_url: "/files/earlier.svg",
            },
          }),
    );
  }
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
const localAi = (page: Page) => page.getByRole("radio", { name: /^Local AI – Fast/ });
const carefulAi = (page: Page) => page.getByRole("radio", { name: /^Local AI – Careful/ });
const groq = (page: Page) => page.getByRole("radio", { name: /^Groq/ });
const renovation = (page: Page) => page.getByRole("radio", { name: /^Renovation/ });
const vehicle = (page: Page) => page.getByRole("radio", { name: /^Vehicle damage/ });

/** Where an element is after all 3D. */
const boxOf = (element: Locator) =>
  element.evaluate((node) => {
    const { left, top, right, bottom } = node.getBoundingClientRect();
    return { left, top, right, bottom };
  });

/** It waits, because the layout needs a moment after the size of the window or the text changes. */
async function expectNoSidewaysScroll(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBe(0);
}

const setTextSize = (page: Page, size: "100%" | "200%") =>
  page.evaluate((size) => {
    document.documentElement.style.fontSize = size;
  }, size);

/** The large area hides what comes out of it, so words there could be cut off without a scroll bar. */
async function expectNothingCutOff(page: Page) {
  const section = page.locator("section").filter({ has: page.locator("h1") });
  const area = await boxOf(section);
  for (const element of await section.locator("h1, p:visible, button:visible").all()) {
    const { right, cut } = await element.evaluate((node) => ({
      right: node.getBoundingClientRect().right,
      cut: node.scrollWidth - node.clientWidth,
    }));
    expect(right).toBeLessThanOrEqual(area.right);
    expect(cut).toBeLessThanOrEqual(0);
  }
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.length}`)).toEqual([]);
}

test("sends a photo to the local AI and opens the result", async ({ page }) => {
  const services = await fakeServices(page);
  await page.goto("/");
  await expect(page).toHaveTitle("Analyze a photo | VIE");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Turn a photo into data");
  await expect(analyzeButton(page)).toHaveCount(0);
  await choosePhoto(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ready to analyze");

  await analyzeButton(page).dblclick();
  await expectResultPage(page);
  expect(services.requests).toEqual(["create", "upload", "complete", "analyze"]);
  expect(services.sentAnalysis).toEqual({
    image_ids: [IMAGE_ID],
    ai_model_id: LOCAL.id,
    profile_id: RENOVATION.id,
  });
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
  await expect(analyzeButton(page)).toHaveAccessibleDescription(
    "Template: Renovation Runs on this computer. The photo is not sent to anyone.",
  );

  await groq(page).check();
  await expect(analyzeButton(page)).toHaveAccessibleDescription(
    "Template: Renovation Sends the photo to Groq. VIE cannot analyze it yet. See why",
  );
  await expect(page.getByText("Groq has no key.")).toBeVisible();
  await expect(analyzeButton(page)).toBeDisabled();
  await page.getByRole("link", { name: "See why" }).click();
  await expect(page.getByText("Groq has no key.")).toBeInViewport();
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
  expect(services.sentAnalysis).toEqual({
    image_ids: [IMAGE_ID],
    ai_model_id: GROQ.id,
    profile_id: RENOVATION.id,
  });
});

test("remembers the choice, and shows it again", async ({ page }) => {
  await fakeServices(page);
  await page.goto("/");
  await expect(localAi(page)).toBeChecked();
  await expect(page.getByText(/must load first/)).toHaveCount(0);
  const saved = page.waitForResponse("**/api/v1/ai-models/active");
  await carefulAi(page).check();
  await saved;
  await expect(page.getByText(/must load first/)).toBeVisible();
  await page.reload();
  await expect(carefulAi(page)).toBeChecked();
});

test("starts with the template in the address, and then with the last choice", async ({ page }) => {
  const services = await fakeServices(page);
  const withVehicle = `/?template=${VEHICLE.id}`;
  await page.goto(withVehicle);
  await expect(vehicle(page)).toBeChecked();
  await expect(page.getByText(/^The local AI is small\./)).toBeVisible();
  await choosePhoto(page);
  await expect(analyzeButton(page)).toHaveAccessibleDescription(/^Template: Vehicle damage/);
  await analyzeButton(page).click();
  await expectResultPage(page);
  expect(services.sentAnalysis).toHaveProperty("profile_id", VEHICLE.id);

  await page.goto("/");
  await expect(vehicle(page)).toBeChecked();

  // Another choice counts more than the address, also after a reload.
  await page.goto(withVehicle);
  await expect(vehicle(page)).toBeChecked();
  await renovation(page).check();
  await expect(page).toHaveURL("/");
  await page.reload();
  await expect(renovation(page)).toBeChecked();

  await page.goto("/?template=gone");
  await expect(
    page.getByText("The template in this link does not exist. VIE chose Renovation."),
  ).toBeVisible();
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

  await page.getByRole("heading", { level: 1 }).click();
  await page.keyboard.press("Tab");
  await expect(analyzeButton(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Change photo" })).toBeFocused();
  // A phone also has the button for its camera on the way.
  if (await page.getByRole("button", { name: "Take photo" }).isVisible()) {
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Make or change templates" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(renovation(page)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(vehicle(page)).toBeChecked();
  await page.keyboard.press("ArrowUp");
  await expect(renovation(page)).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Add or change AI" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(localAi(page)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(carefulAi(page)).toBeChecked();
  await page.keyboard.press("ArrowUp");
  await expect(localAi(page)).toBeChecked();

  await analyzeButton(page).focus();
  await page.keyboard.press("Enter");
  await expectResultPage(page);
});

test("opens the files of the device from the keyboard, and keeps the focus", async ({ page }) => {
  await fakeServices(page);
  await page.goto("/");
  await expect(localAi(page)).toBeEnabled();
  await page.getByRole("button", { name: "Choose photo" }).focus();
  const dialog = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (
    await dialog
  ).setFiles({
    name: "room.heic",
    mimeType: "image/heic",
    buffer: Buffer.from("not a real photo"),
  });
  await expect(page.getByRole("button", { name: "Change photo" })).toBeFocused();
});

test("shows the newest result as layers, and links to the latest photos", async ({ page }) => {
  await fakeServices(page, EARLIER);
  await page.goto("/");
  const layers = page.locator(".stage-layer");
  await expect(layers).toHaveCount(3);
  // The first ones have no result or no photo.
  await expect(layers.nth(0).locator("img")).toHaveAttribute("src", "/files/earlier.svg");
  await expect(layers.nth(1).locator("span")).toHaveCount(3);
  await expect(layers.nth(2)).toHaveText("Chair2Ceiling light1");

  const latest = page.getByRole("region", { name: "Latest photos" });
  await expect(latest.getByRole("listitem")).toHaveCount(4);
  await expect(latest.getByRole("link", { name: "See all photos" })).toHaveAttribute(
    "href",
    "/analyses",
  );
  await latest.getByRole("link", { name: /3 objects found/ }).click();
  await expect(page).toHaveURL(`/analyses/${NEWEST.id}`, { timeout: 20_000 });
});

test("is complete before the first photo", async ({ page }) => {
  await fakeServices(page);
  await page.goto("/");
  await expect(localAi(page)).toBeEnabled();
  await expect(page.locator(".stage-layer")).toHaveCount(3);
  await expect(page.locator(".stage")).toHaveText("");
  await expect(page.getByRole("heading", { name: "Latest photos" })).toHaveCount(0);
});

test("lets a person grab the layers and turn them all the way around", async ({ page }) => {
  await fakeServices(page, EARLIER);
  await page.goto("/");
  await expect(page.locator(".stage-layer").last()).toContainText("Chair");
  const layers = page.getByRole("group", { name: /The arrow keys turn them/ });
  const angle = () =>
    page
      .locator(".stage-scene")
      .evaluate((scene) => parseFloat(scene.style.getPropertyValue("--turn-y")));
  await layers.scrollIntoViewIfNeeded();
  await layers.hover();
  const { left, right, top, bottom } = await boxOf(layers);
  const [x, y] = [(left + right) / 2, (top + bottom) / 2];

  await expect(layers).toHaveCSS("cursor", "grab");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 6 });
  await expect(layers).toHaveCSS("cursor", "grabbing");
  await page.waitForTimeout(150);
  await page.mouse.up();
  expect(await angle()).toBeCloseTo(-52 + 60 * 0.32);

  await layers.focus();
  for (let turn = 0; turn < 36; turn += 1) await page.keyboard.press("ArrowRight");
  expect(await angle()).toBeCloseTo(308 + 60 * 0.32);
  await page.getByRole("button", { name: "Back to the start" }).click();
  expect(await angle()).toBe(308);
});

for (const width of [1440, 1024, 820, 390, 320]) {
  test(`keeps the layers whole and away from the words at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await fakeServices(page, EARLIER);
    await page.goto("/");
    await expect(page.locator(".stage-layer img")).toBeVisible();
    await expect(page.locator(".stage-layer").last()).toContainText("Chair");

    const area = await boxOf(page.locator("section").filter({ has: page.locator(".stage") }));
    const words = await Promise.all(
      [
        page.getByRole("heading", { level: 1 }),
        page.getByText("VIE finds the objects"),
        page.getByRole("button", { name: "Choose photo" }),
        page.getByText("JPEG, PNG, WebP or HEIC"),
      ].map(boxOf),
    );
    // At the start, and all the way around.
    for (let turn = 0; turn < 12; turn += 1) {
      for (const layer of await page.locator(".stage-layer").all()) {
        const box = await boxOf(layer);
        expect(box.left).toBeGreaterThanOrEqual(area.left);
        expect(box.top).toBeGreaterThanOrEqual(area.top);
        expect(box.right).toBeLessThanOrEqual(area.right);
        expect(box.bottom).toBeLessThanOrEqual(area.bottom);
        for (const word of words) {
          expect(box.left >= word.right || box.top >= word.bottom).toBe(true);
        }
      }
      await page.getByRole("button", { name: "Turn right" }).click();
      await page.getByRole("button", { name: "Turn right" }).click();
    }
    await expectNoSidewaysScroll(page);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`is accessible and fits a very small screen in ${colorScheme} mode`, async ({ page }) => {
    const services = await fakeServices(page, EARLIER);
    services.answers.create = fails("The photo cannot be saved now. Try again in a minute.");
    const more = [3, 4, 5, 6, 7, 8].map((number) => ownTemplate(number, `Own template ${number}`));
    services.templates = [RENOVATION, VEHICLE, ...more];
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/");
    await expect(localAi(page)).toBeEnabled();
    await expect(page.locator(".stage-layer").last()).toContainText("Chair");
    await expectAccessible(page);

    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByRole("button", { name: "Show all 8 templates" }).click();
    await vehicle(page).check();
    await expect(page.getByText(/^The local AI is small\./)).toBeVisible();
    await carefulAi(page).check();
    await expect(page.getByText(/must load first/)).toBeVisible();
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
    await setTextSize(page, "200%");
    await expectNoSidewaysScroll(page);
    await expectNothingCutOff(page);
    await setTextSize(page, "100%");

    await choosePhoto(page);
    await analyzeButton(page).click();
    await expect(page.getByText("cannot be saved now")).toBeVisible();
    await groq(page).check();
    await expect(page.getByText("Groq has no key.")).toBeVisible();
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
    await setTextSize(page, "200%");
    await expectNoSidewaysScroll(page);
    await expectNothingCutOff(page);
  });
}
