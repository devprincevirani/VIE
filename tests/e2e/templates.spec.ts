import AxeBuilder from "@axe-core/playwright";
import type {
  CreateRecognitionProfileRequest,
  Problem,
  ReadyMadeProfile,
  RecognitionProfile,
  RecognitionProfileDetail,
} from "@vie/contracts";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { logIn } from "./log-in.js";

// Core is faked here, so nothing is saved and no AI is asked.
const TIME = "2026-12-26T10:00:00.000Z";
const NEW_ID = "0199a000-0000-7000-8000-0000000000e1";

const RENOVATION: RecognitionProfile = {
  id: "0199a000-0000-7000-8000-0000000000d1",
  name: "Renovation",
  description: "Finds the parts of a room.",
  is_built_in: true,
  version: 1,
  task: {
    type: "detect",
    labels: [
      { name: "wall", description: "" },
      { name: "ceiling_light", description: "" },
    ],
    attributes: [],
  },
  updated_at: TIME,
};

const readyMade = (key: string, name: string): ReadyMadeProfile => ({
  key,
  name,
  description: `Made for the tests: ${name.toLowerCase()}.`,
  task: {
    type: "extract",
    instructions: "List everything in the photo.",
    answer: {
      kind: "group",
      hint: "",
      fields: [
        { name: "summary", shape: { kind: "text", hint: "one sentence" } },
        // Long and without spaces, to see that it fits.
        { name: "numberOfThingsThatAreVisibleInThisPhoto", shape: { kind: "number", hint: "" } },
      ],
    },
  },
});
const VEHICLE = readyMade("vehicle-damage", "Vehicle damage");
const SHELF = readyMade("shop-shelf", "Shop shelf");

const save = (
  id: string,
  { name, description, task }: CreateRecognitionProfileRequest,
): RecognitionProfile => ({
  id,
  name,
  description,
  is_built_in: false,
  version: 1,
  task,
  updated_at: TIME,
});
/** The ready-made one was added before. */
const OWN_SHELF = save("0199a000-0000-7000-8000-0000000000d2", SHELF);

const EXAMPLE = `{
  "vehicleType": "car | truck | bus",
  "isDrivable": "yes/no: is it safe to drive",
  "damages": [
    { "part": "which part", "severity": "how bad: low | high", "place": "box" }
  ]
}`;
/** What VIE must understand from the example, with the names exactly as written. */
const TASK: CreateRecognitionProfileRequest["task"] = {
  type: "extract",
  instructions: "List every damaged part.",
  answer: {
    kind: "group",
    hint: "",
    fields: [
      {
        name: "vehicleType",
        shape: { kind: "choice", hint: "", choices: ["car", "truck", "bus"] },
      },
      { name: "isDrivable", shape: { kind: "yes_no", hint: "is it safe to drive" } },
      {
        name: "damages",
        shape: {
          kind: "list",
          hint: "",
          item: {
            kind: "group",
            hint: "",
            fields: [
              { name: "part", shape: { kind: "text", hint: "which part" } },
              {
                name: "severity",
                shape: { kind: "choice", hint: "how bad", choices: ["low", "high"] },
              },
              { name: "place", shape: { kind: "box", hint: "" } },
            ],
          },
        },
      },
    ],
  },
};
/** The things have no name of their own, so there is also a tip. */
const EVERY_KIND = `{
  "summary": "one sentence",
  "numberOfThingsThatAreVisibleInThisPhoto": 3,
  "things": [{
    "paint": { "color": "hex code", "finish": "matt | gloss" },
    "isDamaged": "yes/no",
    "confidence": "number: from 0 to 1",
    "materials": ["text"],
    "place": "box"
  }],
  "spots": ["box"]
}`;
/** The comma after the first field is missing. */
const BROKEN = `{
  "color": "text"
  "doors": "number"
}`;

const notFound: Problem = {
  type: "about:blank",
  title: "Not found",
  status: 404,
  code: "not_found",
  detail: "There is nothing with this ID.",
  request_id: "req-1",
};

/** Fakes Core. What a page saves is in `sent`, and in the list from then on. */
async function fakeCore(page: Page, ...own: RecognitionProfile[]) {
  const core = { items: [RENOVATION, ...own], sent: [] as CreateRecognitionProfileRequest[] };
  await page.route("**/api/v1/**", (route) =>
    route.fulfill({ status: 404, contentType: "application/problem+json", json: notFound }),
  );
  // The page Analyze opens after "Save and try on a photo".
  await page.route("**/api/v1/analyses", (route) =>
    route.fulfill({ json: { items: [], next_cursor: null } }),
  );
  await page.route("**/api/v1/ai-models", (route) =>
    route.fulfill({ json: { items: [], platforms: [] } }),
  );
  await page.route("**/api/v1/recognition-profiles", (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({ json: { items: core.items, ready_made: [VEHICLE, SHELF] } });
    }
    const body = route.request().postDataJSON() as CreateRecognitionProfileRequest;
    const saved = save(NEW_ID, body);
    core.sent.push(body);
    core.items = [...core.items, saved];
    return route.fulfill({ status: 201, json: saved });
  });
  await logIn(page);
  return core;
}

/** One of the two lists on the page Templates. */
const list = (page: Page, name: "Your templates" | "Ready-made") =>
  page.getByRole("region", { name });
const card = (area: Locator, name: string) =>
  area.getByRole("listitem").filter({ has: area.page().getByRole("heading", { name }) });

/** New templates start with "Fields". */
const openView = (page: Page, name: "Fields" | "JSON") =>
  page.getByRole("button", { name, exact: true }).click();
const exampleField = (page: Page) => page.getByLabel("Example in JSON");

/** The first visit to a page may wait until the development server has built it. */
const expectAddress = (page: Page, address: string) =>
  expect(page).toHaveURL(address, { timeout: 20_000 });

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

async function expectGoodPage(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.length}`)).toEqual([]);
  await expectNoSidewaysScroll(page);
}

/** As the page is, on a very small screen, and there also with large text. */
async function expectGoodAtEverySize(page: Page) {
  await expectGoodPage(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await expectGoodPage(page);
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await expectNoSidewaysScroll(page);
}

test("shows the own templates and the ready-made ones", async ({ page }) => {
  await fakeCore(page, OWN_SHELF);
  await page.goto("/templates");
  await expect(page).toHaveTitle("Templates | VIE");

  // Nobody can change the one that comes with VIE, only copy it.
  const builtIn = card(list(page, "Your templates"), "Renovation");
  await expect(builtIn).toContainText("From VIE");
  await expect(builtIn).toContainText("Finds: wall, ceiling light");
  await expect(builtIn.getByRole("link", { name: /^Use on a photo/ })).toHaveAttribute(
    "href",
    `/?template=${RENOVATION.id}`,
  );
  await expect(builtIn.getByRole("link", { name: /^Make a copy/ })).toHaveAttribute(
    "href",
    `/templates/new?copy=${RENOVATION.id}`,
  );
  await expect(builtIn.getByRole("link", { name: /^Change/ })).toHaveCount(0);
  await expect(builtIn.getByRole("button", { name: /^Delete/ })).toHaveCount(0);

  const own = card(list(page, "Your templates"), "Shop shelf");
  await expect(own.getByRole("link", { name: /^Change/ })).toHaveAttribute(
    "href",
    `/templates/${OWN_SHELF.id}`,
  );
  await expect(own.getByRole("button", { name: /^Delete template/ })).toBeVisible();

  const ready = list(page, "Ready-made");
  await expect(card(ready, "Shop shelf")).toContainText("Added");
  await expect(card(ready, "Shop shelf").getByRole("button")).toHaveCount(0);
  await expect(card(ready, "Vehicle damage").getByRole("button", { name: /^Add/ })).toBeVisible();
});

test("adds a ready-made template", async ({ page }) => {
  const core = await fakeCore(page);
  await page.goto("/templates");
  await expect(page.getByText(/^You have no template of your own yet\./)).toBeVisible();
  const ready = card(list(page, "Ready-made"), "Vehicle damage");
  await ready.getByRole("button", { name: /^Add/ }).click();

  // The button is gone, so the keyboard goes on at the message.
  const message = page
    .getByRole("status")
    .filter({ hasText: "Vehicle damage is now under Your templates." });
  await expect(message).toBeFocused();
  await expect(message.getByRole("link", { name: "Change it" })).toHaveAttribute(
    "href",
    `/templates/${NEW_ID}`,
  );
  await expect(card(list(page, "Your templates"), "Vehicle damage")).toBeVisible();
  await expect(ready).toContainText("Added");
  await expect(ready.getByRole("button")).toHaveCount(0);
  const { name, description, task } = VEHICLE;
  expect(core.sent).toEqual([{ name, description, task }]);
});

test("makes a template from a pasted example, and tries it on a photo", async ({ page }) => {
  const core = await fakeCore(page);
  await page.goto("/templates");
  await page.getByRole("link", { name: "New template" }).click();
  await expectAddress(page, "/templates/new");
  await expect(page).toHaveTitle("New template | VIE");

  await page.getByLabel("Name", { exact: true }).fill("My cars");
  await page.getByLabel("What should the AI do?").fill(TASK.instructions);
  await openView(page, "JSON");
  await exampleField(page).fill(EXAMPLE);
  const understood = page.getByRole("region", { name: "VIE understood" });
  await expect(understood).toContainText("vehicleType one of: car, truck, bus");
  await expect(understood).toContainText("damages a list. Each item has:");
  await expect(understood).toContainText("place a place on the photo");

  await page.getByRole("button", { name: "Save and try on a photo" }).click();
  await expectAddress(page, `/?template=${NEW_ID}`);
  await expect(page.getByRole("radio", { name: /^My cars/ })).toBeChecked();
  expect(core.sent).toEqual([{ name: "My cars", description: "", task: TASK }]);
});

test("shows how the result will look, with the keyboard and without saving", async ({ page }) => {
  const core = await fakeCore(page);
  await page.goto("/templates/new");
  await page.getByLabel("Name", { exact: true }).fill("My cars");
  await page.getByLabel("What should the AI do?").fill(TASK.instructions);
  await openView(page, "JSON");
  await exampleField(page).fill(EXAMPLE);

  const look = page.getByRole("region", { name: "How the result will look" });
  await expect(look.getByRole("button", { name: /^1 ?Part 1/ })).toBeVisible();
  await expect(look.getByRole("img", { name: "A drawing in place of a photo" })).toBeVisible();
  await expect(look.locator("[data-box]")).toHaveCount(6);
  const fields = look.getByRole("region", { name: "Where each field goes" });
  await expect(fields).toContainText("The marks on the photo");
  await expect(look.getByRole("region", { name: "To show more" })).toHaveCount(0);

  // The buttons work as on the page of a result.
  await look.getByRole("button", { name: "High 2" }).press("Enter");
  await expect(look.getByRole("button", { name: /Part \d/ })).toHaveCount(2);
  await look.getByRole("button", { name: /^5 ?Part 4/ }).press("Enter");
  const title = look.getByRole("heading", { name: /^5 ?Part 4$/ });
  await expect(title).toBeInViewport();
  await look.getByRole("button", { name: "Clear the filter" }).press("Enter");
  await look.getByRole("button", { name: "3D" }).press("Enter");
  await expect(look.getByRole("group", { name: /^Photo in 3D/ })).toBeVisible();

  // A mistake does not take the example away.
  await exampleField(page).fill(BROKEN);
  await expect(look).toContainText("This is the last version without a mistake.");
  await expect(look.locator("[data-box]")).toHaveCount(6);
  await exampleField(page).fill('{ "shop": "text", "total": "number" }');
  await expect(look.locator("[data-box]")).toHaveCount(0);
  await expect(look).toContainText('"place": "box"');
  await expectAddress(page, "/templates/new");
  expect(core.sent).toEqual([]);
});

test("makes a template from fields, with only the keyboard", async ({ page }) => {
  const core = await fakeCore(page);
  await page.goto("/templates/new");
  await page.getByLabel("Name", { exact: true }).fill("My cars");
  await page.getByLabel("What should the AI do?").fill(TASK.instructions);
  await page.getByRole("button", { name: /^Remove ?: objects$/ }).press("Enter");
  await expect(page.getByLabel("Name: field 1")).toBeFocused();

  await page.getByRole("button", { name: "Add field" }).press("Enter");
  await expect(page.getByLabel("Name: field 2")).toBeFocused();
  await page.keyboard.type("vehicleType");
  // Enter in a field must not save the template.
  await page.keyboard.press("Enter");
  await page.getByLabel("Kind: vehicleType").selectOption("One of these choices");
  await page.getByLabel("Choices: vehicleType").fill("car, truck");
  await page.getByRole("button", { name: /^Move up ?: vehicleType$/ }).press("Enter");
  await expect(page.getByRole("button", { name: /^Move up ?: vehicleType$/ })).toBeFocused();
  await expect(page.getByRole("region", { name: "What you get back" })).toContainText(
    '"vehicleType": "car | truck"',
  );

  // The other view has the same fields.
  await openView(page, "JSON");
  await expect(exampleField(page)).toHaveValue(/"vehicleType": "car \| truck",\n {2}"summary"/);
  await openView(page, "Fields");
  expect(core.sent).toEqual([]);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expectAddress(page, "/templates");
  expect(core.sent[0]?.task).toMatchObject({
    answer: {
      kind: "group",
      fields: [
        { name: "vehicleType", shape: { kind: "choice", choices: ["car", "truck"] } },
        { name: "summary", shape: { kind: "text" } },
      ],
    },
  });
});

test("explains a broken example, and sends nothing until it is good", async ({ page }) => {
  const core = await fakeCore(page);
  await page.goto("/templates/new");
  await page.getByLabel("Name", { exact: true }).fill("My cars");
  await page.getByLabel("What should the AI do?").fill(TASK.instructions);
  await openView(page, "JSON");
  const example = exampleField(page);
  await example.fill(BROKEN);
  const mistake = "Line 2: a comma or a closing } is missing.";
  await expect(
    page.getByRole("region", { name: "VIE does not understand this yet" }),
  ).toContainText(mistake);
  // The fields would lose what they cannot read, so they do not open.
  await openView(page, "Fields");
  await expect(page.getByText("Correct the JSON first")).toContainText(mistake);
  await expect(example).toHaveValue(BROKEN);

  const saveButton = page.getByRole("button", { name: "Save", exact: true });
  await saveButton.click();
  await expect(example).toBeFocused();
  await expect(example).toHaveAttribute("aria-invalid", "true");
  await expect(example).toHaveAccessibleDescription(
    /^Line 2: a comma or a closing \} is missing\./,
  );
  expect(core.sent).toEqual([]);

  await example.fill(EXAMPLE);
  await expect(example).toHaveAttribute("aria-invalid", "false");
  await saveButton.click();
  await expectAddress(page, "/templates");
  await expect(card(list(page, "Your templates"), "My cars")).toBeVisible();
  expect(core.sent).toEqual([{ name: "My cars", description: "", task: TASK }]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`is accessible and fits a very small screen in ${colorScheme} mode:`, () => {
    test.beforeEach(({ page }) => page.emulateMedia({ colorScheme, reducedMotion: "reduce" }));

    test("the list", async ({ page }) => {
      await fakeCore(page, OWN_SHELF);
      await page.goto("/templates");
      await expect(card(list(page, "Ready-made"), "Vehicle damage")).toBeVisible();
      await expectGoodAtEverySize(page);
    });

    test("a new template with fields", async ({ page }) => {
      await fakeCore(page);
      await page.goto("/templates/new");
      await page.getByRole("button", { name: "Add field to objects" }).click();
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("A field needs a name.")).toBeVisible();
      await expectGoodAtEverySize(page);
    });

    test("a new template with every kind of field in the example of its result", async ({
      page,
    }) => {
      await fakeCore(page);
      await page.goto("/templates/new");
      await openView(page, "JSON");
      await exampleField(page).fill(EVERY_KIND);
      const look = page.getByRole("region", { name: "How the result will look" });
      await expect(look.getByRole("region", { name: "To show more" })).toBeVisible();
      await expect(look.getByRole("button", { name: /^7 ?Spots/ })).toBeVisible();
      await expectGoodAtEverySize(page);
    });

    test("a new template with mistakes in its JSON", async ({ page }) => {
      await fakeCore(page);
      await page.goto("/templates/new");
      await openView(page, "JSON");
      await page.getByText("What can I write here?").click();
      await exampleField(page).fill(BROKEN);
      await expect(
        page.getByRole("heading", { name: "VIE does not understand this yet" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("Give the template a name.")).toBeVisible();
      await expectGoodAtEverySize(page);
    });

    test("a saved template with an older version", async ({ page }) => {
      await fakeCore(page, OWN_SHELF);
      const { task } = OWN_SHELF;
      const detail: RecognitionProfileDetail = {
        ...OWN_SHELF,
        version: 2,
        versions: [
          { number: 2, created_at: TIME, is_active: true, task },
          { number: 1, created_at: TIME, is_active: false, task },
        ],
      };
      await page.route(`**/api/v1/recognition-profiles/${OWN_SHELF.id}`, (route) =>
        route.fulfill({ json: detail }),
      );
      await page.goto(`/templates/${OWN_SHELF.id}`);
      await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Shop shelf");
      await expect(page.getByRole("button", { name: /^Use this version/ })).toHaveCount(1);
      await page.getByText("Show version 1").click();
      await expectGoodAtEverySize(page);
    });
  });
}
