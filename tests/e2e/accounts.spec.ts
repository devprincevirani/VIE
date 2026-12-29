import AxeBuilder from "@axe-core/playwright";
import type {
  ChangePasswordRequest,
  ChangeUserRequest,
  CreateUserRequest,
  LoginRequest,
  MeResponse,
  Problem,
  ReadyMadeProfile,
  RecognitionProfile,
  SetupRequest,
  StatusResponse,
  User,
} from "@vie/contracts";
import { expect, type Locator, type Page, type Route, test } from "@playwright/test";
import { ADMIN } from "./log-in.js";

// Core is faked here, so no test makes an account.
const PASSWORD = "a made-up password";
const NEW_PASSWORD = "another made-up password";

const BEN: User = {
  ...ADMIN,
  id: "0199a000-0000-7000-8000-0000000000f2",
  email: "ben@example.com",
  name: "Ben User",
  role: "user",
};
/** Long and without spaces, to see that it fits. */
const CARLA: User = {
  ...BEN,
  id: "0199a000-0000-7000-8000-0000000000f3",
  email: "carla.with.a.very.long.address@a-company-with-a-long-name.example.com",
  name: "Carla-Wilhelmina Featherstonehaugh-Montgomery",
  is_blocked: true,
};
const NEW_ID = "0199a000-0000-7000-8000-0000000000f4";

const RENOVATION: RecognitionProfile = {
  id: "0199a000-0000-7000-8000-0000000000d1",
  name: "Renovation",
  description: "Finds the parts of a room.",
  is_built_in: true,
  version: 1,
  task: { type: "detect", labels: [{ name: "wall", description: "" }], attributes: [] },
  updated_at: ADMIN.created_at,
};
const SHELF: ReadyMadeProfile = {
  key: "shop-shelf",
  name: "Shop shelf",
  description: "Lists the products on a shelf.",
  task: {
    type: "extract",
    instructions: "List every product.",
    answer: {
      kind: "group",
      hint: "",
      fields: [{ name: "summary", shape: { kind: "text", hint: "" } }],
    },
  },
};
const OWN_TEMPLATE: RecognitionProfile = {
  ...RENOVATION,
  id: "0199a000-0000-7000-8000-0000000000d2",
  name: "Our cars",
  is_built_in: false,
  task: SHELF.task,
};

const STATUS: StatusResponse = {
  status: "working",
  checked_at: ADMIN.created_at,
  request_id: "req-1",
  checks: (["database", "redis", "image", "ai", "local_ai"] as const).map((name) => ({
    name,
    status: "working",
    latency_ms: 2,
  })),
};

const PROBLEMS = {
  invalid_request: { status: 400, title: "Not valid" },
  unauthorized: { status: 401, title: "Not logged in" },
  forbidden: { status: 403, title: "Not allowed" },
  not_found: { status: 404, title: "Not found" },
  conflict: { status: 409, title: "Not possible now" },
};

function refuse(
  route: Route,
  code: keyof typeof PROBLEMS,
  detail: string,
  errors?: Problem["errors"],
) {
  const { status, title } = PROBLEMS[code];
  const problem: Problem = {
    type: "about:blank",
    title,
    status,
    code,
    detail,
    request_id: "req-1",
    ...(errors && { errors }),
  };
  return route.fulfill({ status, contentType: "application/problem+json", json: problem });
}

function startOf(start: User | "setup_needed" | "logged_out"): MeResponse {
  if (start === "setup_needed") return { state: start, needs_vie_password: false };
  return start === "logged_out" ? { state: start } : loggedIn(start);
}

/** Fakes Core. Change `me` during a test to end the session. What the pages sent is in `sent`. */
async function fakeCore(page: Page, start: User | "setup_needed" | "logged_out") {
  const core = {
    me: startOf(start),
    people: [ADMIN, BEN, CARLA],
    password: PASSWORD,
    sent: [] as { to: string; body: unknown }[],
    /** Every address that a page asked. */
    asked: [] as string[],
  };

  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const to = `${request.method()} ${new URL(request.url()).pathname.replace("/api/v1", "")}`;
    const body: unknown = request.postDataJSON();
    core.asked.push(to);
    if (body !== null) core.sent.push({ to, body });

    if (to === "GET /auth/me") return route.fulfill({ json: core.me });
    if (to === "GET /status") return route.fulfill({ json: STATUS });
    if (to === "POST /auth/setup") {
      const { name, email } = body as SetupRequest;
      const user = { ...ADMIN, name, email };
      core.me = loggedIn(user);
      return route.fulfill({ status: 201, json: user });
    }
    if (to === "POST /auth/login") {
      const { email, password } = body as LoginRequest;
      const user = core.people.find((each) => each.email === email);
      if (!user || password !== core.password) {
        return refuse(route, "unauthorized", "The email address or the password is wrong.");
      }
      if (user.is_blocked) {
        return refuse(route, "forbidden", "An admin blocked your account. Ask them to unblock it.");
      }
      core.me = loggedIn(user);
      return route.fulfill({ json: user });
    }
    // As in Core, every other address is only for people who are logged in.
    if (core.me.state !== "logged_in") return refuse(route, "unauthorized", "Log in first.");

    switch (to) {
      case "POST /auth/logout":
        core.me = { state: "logged_out" };
        return route.fulfill({ status: 204 });
      case "POST /auth/password": {
        const passwords = body as ChangePasswordRequest;
        if (passwords.current_password !== core.password) {
          return refuse(route, "invalid_request", "Some fields are not valid.", [
            { path: "current_password", message: "This is not your current password." },
          ]);
        }
        core.password = passwords.new_password;
        return route.fulfill({ status: 204 });
      }
      case "GET /analyses":
        return route.fulfill({ json: { items: [], next_cursor: null } });
      case "GET /ai-models":
        return route.fulfill({ json: { items: [], platforms: [] } });
      case "GET /recognition-profiles":
        return route.fulfill({
          json: { items: [RENOVATION, OWN_TEMPLATE], ready_made: [SHELF] },
        });
      case "GET /users":
        return route.fulfill({ json: { items: core.people } });
      case "POST /users": {
        const { name, email, role } = body as CreateUserRequest;
        if (core.people.some((each) => each.email === email)) {
          return refuse(route, "invalid_request", "Some fields are not valid.", [
            { path: "email", message: "Someone with this email address already has an account." },
          ]);
        }
        const added: User = { ...BEN, id: NEW_ID, name, email, role };
        core.people = [...core.people, added];
        return route.fulfill({ status: 201, json: added });
      }
    }
    const person = core.people.find(({ id }) => to === `PATCH /users/${id}`);
    if (!person) return refuse(route, "not_found", "There is nothing with this ID.");
    const { name, role, is_blocked } = body as ChangeUserRequest;
    const changed: User = {
      ...person,
      ...(name !== undefined && { name }),
      ...(role !== undefined && { role }),
      ...(is_blocked !== undefined && { is_blocked }),
    };
    core.people = core.people.map((each) => (each.id === changed.id ? changed : each));
    return route.fulfill({ json: changed });
  });
  return core;
}

function loggedIn(user: User): MeResponse {
  return { state: "logged_in", user };
}

const title = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const field = (area: Page | Locator, name: string) => area.getByLabel(name, { exact: true });
const button = (area: Page | Locator, name: string | RegExp) =>
  area.getByRole("button", { name, ...(typeof name === "string" && { exact: true }) });
const menu = (page: Page) => page.getByRole("navigation", { name: "Pages" });
/** The button in the header with the name of the person. */
const account = (page: Page, { name }: User) =>
  page.getByRole("banner").getByRole("button", { name });
const person = (page: Page, { email }: Pick<User, "email">) =>
  page.getByRole("listitem").filter({ hasText: email });

async function fillLogin(page: Page, password: string, email = ADMIN.email) {
  await field(page, "Email address").fill(email);
  await field(page, "Password").fill(password);
  await button(page, "Log in").click();
}

const expectLoginThenBackTo = (page: Page, path: string) =>
  expect(page).toHaveURL(
    ({ pathname, searchParams }) => pathname === "/login" && searchParams.get("next") === path,
  );

/** Reaches something with only the Tab key. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 20; presses += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

async function expectNoSidewaysScroll(page: Page) {
  const extraWidth = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extraWidth).toBe(0);
}

async function expectGoodPage(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.length}`)).toEqual([]);
  await expectNoSidewaysScroll(page);
}

test("starts with the account of the admin, whatever page a person opens", async ({ page }) => {
  const core = await fakeCore(page, "setup_needed");
  await page.goto("/templates");
  await expect(page).toHaveURL("/setup");
  await expect(title(page, "Make the admin account")).toBeVisible();
  await expect(menu(page).getByRole("link")).toHaveCount(0);

  await field(page, "Name").fill("Dora");
  await field(page, "Email address").fill("dora@example.com");
  await field(page, "Password").fill("too short");
  await button(page, "Make the account").click();
  await expect(field(page, "Password")).toHaveAccessibleDescription(/Use at least 10 characters\./);
  expect(core.sent).toEqual([]);

  await field(page, "Password").fill(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(menu(page).getByRole("link", { name: "Users" })).toBeVisible();
  await expect(account(page, { ...ADMIN, name: "Dora" })).toBeVisible();
  expect(core.sent).toEqual([
    {
      to: "POST /auth/setup",
      body: { name: "Dora", email: "dora@example.com", password: PASSWORD },
    },
  ]);
});

test("asks for the VIE password at the first start of a VIE on the internet", async ({ page }) => {
  const core = await fakeCore(page, "setup_needed");
  core.me = { state: "setup_needed", needs_vie_password: true };
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await field(page, "VIE password").fill("the password of this VIE");
  await field(page, "Name").fill("Dora");
  await field(page, "Email address").fill("dora@example.com");
  await field(page, "Password").fill(PASSWORD);
  await expectGoodPage(page);
  await button(page, "Make the account").click();
  await expect(account(page, { ...ADMIN, name: "Dora" })).toBeVisible();
  expect(core.sent[0]?.body).toMatchObject({ vie_password: "the password of this VIE" });
});

test("logs in with only the keyboard, and goes back to the page", async ({ page }) => {
  const core = await fakeCore(page, "logged_out");
  await page.goto("/templates");
  await expectLoginThenBackTo(page, "/templates");
  await expect(title(page, "Log in")).toBeVisible();
  await expect(page.getByText("Forgot your password? Ask an admin for a new one.")).toBeVisible();
  await expect(menu(page).getByRole("link")).toHaveCount(0);
  // Nothing of the page behind the login was asked.
  expect(new Set(core.asked)).toEqual(new Set(["GET /auth/me"]));

  await tabTo(page, field(page, "Email address"));
  await page.keyboard.type(ADMIN.email);
  await tabTo(page, field(page, "Password"));
  await page.keyboard.type("a wrong password");
  await page.keyboard.press("Enter");
  await expect(page.getByText("The email address or the password is wrong.")).toBeVisible();
  await expect(field(page, "Email address")).toHaveValue(ADMIN.email);

  await tabTo(page, field(page, "Password"));
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(PASSWORD);
  await tabTo(page, button(page, "Log in"));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/templates");
  await expect(title(page, "Templates")).toBeVisible();
  await expect(account(page, ADMIN)).toBeVisible();

  // The password is in no address, and not in the browser.
  const kept = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  expect(page.url() + kept).not.toContain(PASSWORD);
});

for (const next of [
  "//evil.example",
  "/\\evil.example",
  "/\t/evil.example",
  "https://evil.example/",
  "javascript:document.title='evil'",
]) {
  test(`stays inside VIE after a login with next=${JSON.stringify(next)}`, async ({
    page,
    baseURL,
  }) => {
    await fakeCore(page, "logged_out");
    const outside: string[] = [];
    await page.route(/evil\.example/, (route) => {
      const { hostname } = new URL(route.request().url());
      if (hostname !== "evil.example") return route.fallback();
      outside.push(route.request().url());
      return route.fulfill({ contentType: "text/html", body: "Another website" });
    });
    await page.goto(`/login?next=${encodeURIComponent(next)}`);
    await fillLogin(page, PASSWORD);
    await expect(account(page, ADMIN)).toBeVisible();
    await expect(title(page, "Log in")).toBeHidden();
    expect(new URL(page.url()).origin).toBe(new URL(baseURL ?? "").origin);
    expect(outside).toEqual([]);
    await expect(page).not.toHaveTitle("evil");
  });
}

test("tells a blocked person why they cannot log in", async ({ page }) => {
  await fakeCore(page, "logged_out");
  await page.goto("/login");
  await fillLogin(page, PASSWORD, CARLA.email);
  await expect(
    page.getByText("An admin blocked your account. Ask them to unblock it."),
  ).toBeVisible();
  await expect(title(page, "Log in")).toBeVisible();
});

test("shows the status without a login", async ({ page }) => {
  const core = await fakeCore(page, "logged_out");
  await page.goto("/status");
  await expect(title(page, "System status")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Everything is working" })).toBeVisible();
  await expect.poll(() => core.asked).toContain("GET /auth/me");
  await expect(menu(page).getByRole("link")).toHaveCount(0);
  await expect(page).toHaveURL("/status");
});

test("adds a person, and shows an error at its field", async ({ page }) => {
  const core = await fakeCore(page, ADMIN);
  await page.goto("/");
  await menu(page).getByRole("link", { name: "Users" }).click();
  await expect(title(page, "Users")).toBeVisible();

  await button(page, "Add a person").click();
  await field(page, "Name").fill("Dora");
  await field(page, "Email address").fill(BEN.email);
  await field(page, "Password").fill(PASSWORD);
  await button(page, "Add person").click();
  await expect(field(page, "Email address")).toHaveAccessibleDescription(
    /already has an account\./,
  );
  await expect(field(page, "Email address")).toBeFocused();

  await field(page, "Email address").fill("dora@example.com");
  await button(page, "Add person").click();
  const dora = person(page, { email: "dora@example.com" });
  await expect(dora).toContainText("Dora");
  await expect(button(dora, /^Make admin/)).toBeVisible();
  // Without a choice, a new person is no admin.
  expect(core.sent.at(-1)).toEqual({
    to: "POST /users",
    body: { name: "Dora", email: "dora@example.com", role: "user", password: PASSWORD },
  });
});

test("changes the role and the password of a person", async ({ page }) => {
  const core = await fakeCore(page, ADMIN);
  await page.goto("/users");
  const ben = person(page, BEN);
  await button(ben, /^Make admin/).click();
  const question = page.getByRole("dialog");
  await button(question, "Make admin").click();
  await expect(question).toBeHidden();
  await expect(button(ben, /^Make user/)).toBeVisible();
  expect(core.sent.at(-1)).toEqual({ to: `PATCH /users/${BEN.id}`, body: { role: "admin" } });

  await button(ben, /^New password/).click();
  const password = field(ben, "New password");
  await expect(password).toBeFocused();
  await password.fill("too short");
  await page.keyboard.press("Enter");
  await expect(password).toHaveAccessibleDescription(/Use at least 10 characters\./);
  await password.fill(NEW_PASSWORD);
  await page.keyboard.press("Enter");
  await expect(password).toBeHidden();
  expect(core.sent.at(-1)).toEqual({
    to: `PATCH /users/${BEN.id}`,
    body: { password: NEW_PASSWORD },
  });

  // Nobody can lock themselves out.
  const you = person(page, ADMIN);
  await expect(you).toContainText("You");
  await expect(you.getByRole("button")).toHaveCount(0);
});

test("blocks a person only after a question, and unblocks them", async ({ page }) => {
  const core = await fakeCore(page, ADMIN);
  await page.goto("/users");
  const ben = person(page, BEN);
  const block = button(ben, /^Block/);
  await block.focus();
  await page.keyboard.press("Enter");
  const question = page.getByRole("dialog");
  await expect(question).toBeVisible();
  await expectGoodPage(page);
  await page.keyboard.press("Escape");
  await expect(question).toBeHidden();
  await expect(block).toBeFocused();
  expect(core.sent).toEqual([]);

  await page.keyboard.press("Enter");
  await button(question, "Block").click();
  await expect(question).toBeHidden();
  await expect(ben).toContainText("Blocked");
  await button(ben, /^Unblock/).click();
  await expect(button(ben, /^Block/)).toBeVisible();
  await expect(ben).not.toContainText("Blocked");
  expect(core.sent.map(({ body }) => body)).toEqual([{ is_blocked: true }, { is_blocked: false }]);
});

test("shows a user only what they may use", async ({ page }) => {
  const core = await fakeCore(page, BEN);
  await page.goto("/templates");
  const own = page.getByRole("listitem").filter({ hasText: OWN_TEMPLATE.name });
  await expect(own.getByRole("link", { name: /^Use on a photo/ })).toBeVisible();
  await expect(menu(page).getByRole("link", { name: "Templates" })).toBeVisible();
  for (const name of ["AI models", "Users"]) {
    await expect(menu(page).getByRole("link", { name })).toHaveCount(0);
  }
  const changes = /^(New template|Make a copy|Change|Delete|Add)/;
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: changes })).toHaveCount(0);
  await expect(main.getByRole("button", { name: changes })).toHaveCount(0);

  for (const path of ["/ai-models", "/users", "/templates/new", `/templates/${OWN_TEMPLATE.id}`]) {
    await page.goto(path);
    await expect(page.getByText("Only an admin can open this page."), path).toBeVisible();
    await expect(page.getByRole("main").getByRole("textbox"), path).toHaveCount(0);
  }
  expect(core.asked).not.toContain("GET /users");
  await expectGoodPage(page);
});

test("changes the own password", async ({ page }) => {
  const core = await fakeCore(page, BEN);
  await page.goto("/");
  await account(page, BEN).click();
  await page.getByRole("link", { name: "Change password" }).click();
  await expect(title(page, "Change password")).toBeVisible();

  await field(page, "Current password").fill("a wrong password");
  await field(page, "New password").fill(NEW_PASSWORD);
  await button(page, "Change password").click();
  await expect(field(page, "Current password")).toHaveAccessibleDescription(
    /This is not your current password\./,
  );
  await expect(field(page, "Current password")).toBeFocused();
  expect(core.password).toBe(PASSWORD);

  await field(page, "Current password").fill(PASSWORD);
  await button(page, "Change password").click();
  await expect.poll(() => core.password).toBe(NEW_PASSWORD);
  await expect(page.getByRole("status").filter({ hasText: /password/i })).toBeVisible();
  // The person stays logged in here.
  await expect(account(page, BEN)).toBeVisible();
});

test("logs out with the keyboard, and keeps nothing of the last person", async ({ page }) => {
  await fakeCore(page, ADMIN);
  await page.goto("/templates");
  await expect(page.getByText(OWN_TEMPLATE.name).first()).toBeVisible();
  // Gone when the browser loads a new page, and still there when only React changes it.
  await page.evaluate(() => {
    document.documentElement.dataset["samePage"] = "yes";
  });
  await tabTo(page, account(page, ADMIN));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "Change password" })).toBeVisible();
  await tabTo(page, button(page, "Log out"));
  await page.keyboard.press("Enter");
  await expect(title(page, "Log in")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/login");
  await expect(page.locator("html")).not.toHaveAttribute("data-same-page");
  await expect(account(page, ADMIN)).toHaveCount(0);

  await page.goBack();
  await expect(title(page, "Log in")).toBeVisible();
  await expect(page.getByText(OWN_TEMPLATE.name)).toHaveCount(0);
});

test("asks for the login when the session ends on an open page", async ({ page }) => {
  const core = await fakeCore(page, ADMIN);
  await page.goto("/templates");
  await expect(page.getByText(OWN_TEMPLATE.name).first()).toBeVisible();

  // Such as when an admin gave this person a new password.
  core.me = { state: "logged_out" };
  await menu(page).getByRole("link", { name: "History" }).click();
  await expect(title(page, "Log in")).toBeVisible();
  await expectLoginThenBackTo(page, "/analyses");
  await fillLogin(page, PASSWORD);
  await expect(page).toHaveURL("/analyses");
  await expect(title(page, "History")).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  for (const { path, start, name } of [
    { path: "/setup", start: "setup_needed", name: "Make the admin account" },
    { path: "/login", start: "logged_out", name: "Log in" },
    { path: "/users", start: ADMIN, name: "Users" },
    { path: "/password", start: BEN, name: "Change password" },
  ] as const) {
    test(`${path} is accessible and fits a very small screen in ${colorScheme} mode`, async ({
      page,
    }) => {
      await fakeCore(page, start);
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(path);
      await expect(title(page, name)).toBeVisible();
      if (path === "/users") {
        await expect(person(page, CARLA)).toContainText("Blocked");
        await expectGoodPage(page);
        await button(page, "Add a person").click();
        await button(page, "Add person").click();
        await expect(field(page, "Name")).toHaveAccessibleDescription(/Type a name\./);
      }
      if (path === "/password") {
        await account(page, BEN).click();
        await expect(button(page, "Log out")).toBeVisible();
      }
      await expectGoodPage(page);
      await page.addStyleTag({ content: "html { font-size: 200% }" });
      await expectNoSidewaysScroll(page);
    });
  }
}
