import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import {
  type MeResponse,
  meResponseSchema,
  type Problem,
  problemSchema,
  type User,
  userSchema,
  usersResponseSchema,
} from "@vie/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AppOptions } from "../../app.module.js";
import { Database } from "../../infrastructure/index.js";
import type { SignedIn } from "../../request-context.js";
import { addPerson, type TestPerson } from "../../test-accounts.js";
import {
  deleteKeys,
  logLines,
  type RunningCore,
  startCore,
  testSettings,
  withPort,
} from "../../test-support.js";
import { addMember, lockMembers, lockPerson } from "./people.js";
import { Sessions } from "./sessions.js";
import { Users } from "./users.js";

const prefix = `test-accounts-${randomUUID()}`;
const PASSWORD = "a made-up password 1";
const NEW_PASSWORD = "a made-up password 2";
const VIE_PASSWORD = "the made-up password of a whole VIE";
/** Every password, session value and hash of these tests, to look for in the log and in answers. */
const secrets = new Set<string>([PASSWORD, NEW_PASSWORD, VIE_PASSWORD]);

const database = new Database(testSettings.CORE_TEST_DATABASE_URL);
// Owns the tables, so it can add organizations.
const owner = new Database(testSettings.CORE_TEST_MIGRATION_DATABASE_URL);
const running: RunningCore[] = [];

/** Its own VIE, because other test files add people at the same time. */
async function newVie(
  options: Partial<AppOptions> = {},
): Promise<RunningCore & { organizationId: string }> {
  const { id: organizationId } = await owner.client.organization.create({
    data: { name: "Accounts", kind: "internal" },
  });
  const core = await startCore({ organizationId, prefix: `${prefix}:${randomUUID()}`, ...options });
  running.push(core);
  return { ...core, organizationId };
}

interface Answer {
  status: number;
  body: unknown;
  /** The value for the header "cookie" of the next request. Empty when the cookie was removed. */
  cookie: string | null;
}

interface Options {
  body?: unknown;
  cookie?: string | null;
  headers?: Record<string, string>;
}

async function send(
  { url }: RunningCore,
  method: string,
  path: string,
  { body, cookie, headers }: Options = {},
): Promise<Answer> {
  const response = await fetch(`${url}/api/v1${path}`, {
    method,
    headers: {
      ...(body !== undefined && { "content-type": "application/json" }),
      ...(cookie && { cookie }),
      ...headers,
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  if (response.status < 300) expect(response.headers.get("cache-control")).toBe("no-store");
  const newCookie = response.headers.get("set-cookie")?.split(";")[0] ?? null;
  const token = newCookie?.split("=")[1];
  if (token) secrets.add(token);
  for (const secret of secrets) expect(text).not.toContain(secret);
  expect(text).not.toMatch(/argon2|hash/i);
  return { status: response.status, body: text ? JSON.parse(text) : null, cookie: newCookie };
}

const problemOf = ({ body }: Answer): Problem => problemSchema.parse(body);
const userOf = ({ body }: Answer): User => userSchema.parse(body);
const newEmail = (): string => `${randomUUID()}@example.com`;

const logIn = (core: RunningCore, email: string, password = PASSWORD, options: Options = {}) =>
  send(core, "POST", "/auth/login", { body: { email, password }, ...options });

const me = async (core: RunningCore, cookie: string | null): Promise<MeResponse> =>
  meResponseSchema.parse((await send(core, "GET", "/auth/me", { cookie })).body);

/** With a password, as an admin does it. */
async function addUser(
  core: RunningCore,
  { cookie }: TestPerson,
  data: Partial<{ name: string; email: string; role: string }> = {},
): Promise<User> {
  const body = { name: "Ben", email: newEmail(), role: "user", password: PASSWORD, ...data };
  const answer = await send(core, "POST", "/users", { cookie, body });
  expect(answer.status).toBe(201);
  return userOf(answer);
}

let vie: RunningCore & { organizationId: string };
let admin: TestPerson;

beforeAll(async () => {
  vie = await newVie();
  admin = await addPerson(vie, "admin", vie.organizationId);
});

afterAll(async () => {
  await Promise.all(running.map(({ app }) => app.close()));
  await Promise.all([database.onApplicationShutdown(), owner.onApplicationShutdown()]);
  await deleteKeys(prefix);
});

describe("the first start", () => {
  const body = { name: " Anna ", email: " Anna@Example.com ", password: PASSWORD };
  const own = () => ({ ...body, email: newEmail().toUpperCase() });

  it("makes one admin, who is logged in at once", async () => {
    const core = await newVie();
    expect(await me(core, null)).toEqual({ state: "setup_needed", needs_vie_password: false });
    const request = own();
    const answer = await send(core, "POST", "/auth/setup", { body: request });
    expect(answer.status).toBe(201);
    const user = userOf(answer);
    expect(user).toMatchObject({
      name: "Anna",
      email: request.email.toLowerCase(),
      role: "admin",
      is_blocked: false,
    });
    expect(await me(core, answer.cookie)).toEqual({ state: "logged_in", user });
    expect(await me(core, null)).toEqual({ state: "logged_out" });

    const again = await send(core, "POST", "/auth/setup", { body: own() });
    expect(problemOf(again)).toMatchObject({ status: 409, code: "conflict" });
    expect(again.cookie).toBeNull();
  });

  it("also works before anything else made the organization", async () => {
    const core = await newVie({ organizationId: randomUUID() });
    expect(await me(core, null)).toEqual({ state: "setup_needed", needs_vie_password: false });
    expect((await send(core, "POST", "/auth/setup", { body: own() })).status).toBe(201);
  });

  it("needs the VIE password when there is one, so no stranger becomes the admin", async () => {
    const options = {
      CORE_PUBLIC_HOST: "vie-test.onrender.com",
      CORE_SETUP_PASSWORD: VIE_PASSWORD,
    };
    const core = await newVie(options);
    expect(await me(core, null)).toEqual({ state: "setup_needed", needs_vie_password: true });
    const from = (address: string) => ({ headers: { "cf-connecting-ip": address } });
    const setUp = (vie_password: string | undefined, address: string) =>
      send(core, "POST", "/auth/setup", { body: { ...own(), vie_password }, ...from(address) });

    const wrong = [undefined, "", PASSWORD, `${VIE_PASSWORD} `, VIE_PASSWORD.toUpperCase()];
    for (const given of [...wrong, ...wrong]) {
      const answer = await setUp(given, "203.0.113.1");
      expect(problemOf(answer)).toMatchObject({
        status: 400,
        errors: [{ path: "vie_password", message: "This is not the VIE password." }],
      });
      expect(answer.cookie).toBeNull();
    }
    // This stranger has to wait now, also with the right one. The owner somewhere else does not.
    expect((await setUp(VIE_PASSWORD, "203.0.113.1")).status).toBe(429);
    expect(await me(core, null)).toMatchObject({ state: "setup_needed" });
    expect((await setUp(VIE_PASSWORD, "203.0.113.2")).status).toBe(201);

    // From now on it opens nothing, and nobody is asked for it.
    expect(await me(core, null)).toEqual({ state: "logged_out" });
    expect((await setUp(VIE_PASSWORD, "203.0.113.2")).status).toBe(409);
  });

  it("makes only one admin when several people try at the same moment", async () => {
    const core = await newVie();
    const answers = await Promise.all(
      Array.from({ length: 6 }, () => send(core, "POST", "/auth/setup", { body: own() })),
    );
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
    const { cookie } = answers.find(({ status }) => status === 201) ?? {};
    const list = await send(core, "GET", "/users", { cookie: cookie ?? null });
    expect(usersResponseSchema.parse(list.body).items).toHaveLength(1);
  });

  it("waits for another person who is making the admin account", async () => {
    const core = await newVie();
    const { organizationId } = core;
    const { waiting } = await database.asOrganization(organizationId, async (tx) => {
      await lockMembers(tx, organizationId);
      const waiting = send(core, "POST", "/auth/setup", { body: own() });
      // Long enough to see that there is no account yet.
      await delay(500);
      const person = { name: "Carla", email: newEmail(), passwordHash: "any" };
      await addMember(tx, organizationId, { ...person, role: "admin" });
      return { waiting };
    });
    expect((await waiting).status).toBe(409);
  });

  it("says what is wrong with each field", async () => {
    const wrong = { name: "", email: "anna", password: "short" };
    const problem = problemOf(await send(await newVie(), "POST", "/auth/setup", { body: wrong }));
    expect(problem.status).toBe(400);
    expect(problem.errors?.map(({ path }) => path)).toEqual(["name", "email", "password"]);
  });
});

describe("logging in", () => {
  it("gives the person and a cookie", async () => {
    const user = await addUser(vie, admin);
    const answer = await logIn(vie, ` ${user.email.toUpperCase()} `);
    expect(answer).toMatchObject({ status: 200, body: user });
    expect(await me(vie, answer.cookie)).toEqual({ state: "logged_in", user });
  });

  it("gives the same answer for a wrong password and for an unknown address", async () => {
    const { email } = await addUser(vie, admin);
    const elsewhere = await newVie();
    const answers = [
      await logIn(vie, email, "wrong"),
      await logIn(vie, newEmail(), "wrong"),
      // Someone who belongs to another organization only.
      await logIn(elsewhere, email),
    ];
    for (const answer of answers) {
      expect(problemOf(answer)).toMatchObject({
        status: 401,
        code: "unauthorized",
        detail: "The email address or the password is wrong.",
      });
      expect(answer.cookie).toBeNull();
    }
  });

  it("tells a blocked person so, but only after the right password", async () => {
    const { id, email } = await addUser(vie, admin);
    const block = { cookie: admin.cookie, body: { is_blocked: true } };
    await send(vie, "PATCH", `/users/${id}`, block);
    expect(problemOf(await logIn(vie, email, "wrong")).status).toBe(401);
    expect(problemOf(await logIn(vie, email))).toMatchObject({
      status: 403,
      code: "forbidden",
      detail: "An admin blocked your account. Ask them to unblock it.",
    });
  });

  it("again in the same browser ends the old session", async () => {
    const { email } = await addUser(vie, admin);
    const first = await logIn(vie, email);
    const elsewhere = await logIn(vie, email);
    const second = await logIn(vie, email, PASSWORD, { cookie: first.cookie });
    expect(second.cookie).not.toBe(first.cookie);
    expect(await me(vie, first.cookie)).toEqual({ state: "logged_out" });
    expect(await me(vie, second.cookie)).toMatchObject({ state: "logged_in" });
    expect(await me(vie, elsewhere.cookie)).toMatchObject({ state: "logged_in" });
  });

  it("does not work with a password that an admin replaces at that moment", async () => {
    const { id, email } = await addUser(vie, admin);
    const { waiting } = await database.asOrganization(vie.organizationId, async (tx) => {
      await lockPerson(tx, id);
      const waiting = logIn(vie, email);
      // Long enough to check the password. Then the login waits for this transaction.
      await delay(500);
      await tx.user.update({ where: { id }, data: { passwordHash: "another one" } });
      return { waiting };
    });
    expect((await waiting).status).toBe(401);
  });

  it("answers 503 without Redis or without the database", async () => {
    const { email } = await addUser(vie, admin);
    const { organizationId } = vie;
    const withoutRedis = await newVie({
      organizationId,
      REDIS_URL: withPort(testSettings.REDIS_URL, 1),
    });
    const withoutDatabase = await newVie({
      organizationId,
      CORE_DATABASE_URL: withPort(testSettings.CORE_TEST_DATABASE_URL, 1),
    });
    for (const core of [withoutRedis, withoutDatabase]) {
      expect(problemOf(await logIn(core, email))).toMatchObject({ code: "service_unavailable" });
    }
    expect((await send(withoutDatabase, "GET", "/auth/me")).status).toBe(503);
  });
});

describe("too many wrong passwords", () => {
  it("make this email address wait, until an admin gives a new password", async () => {
    const { id, email } = await addUser(vie, admin);
    const answers = await Promise.all(Array.from({ length: 14 }, () => logIn(vie, email, "wrong")));
    const count = (expected: number) => answers.filter(({ status }) => status === expected).length;
    expect([count(401), count(429)]).toEqual([10, 4]);
    expect(problemOf(await logIn(vie, email))).toMatchObject({ code: "too_many_requests" });

    const body = { password: NEW_PASSWORD };
    await send(vie, "PATCH", `/users/${id}`, { cookie: admin.cookie, body });
    expect((await logIn(vie, email, NEW_PASSWORD)).status).toBe(200);
  });

  it("also count in the form to change the password", async () => {
    const { email } = await addUser(vie, admin);
    const { cookie } = await logIn(vie, email);
    const body = { current_password: "wrong", new_password: NEW_PASSWORD };
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 11; attempt++) {
      statuses.push((await send(vie, "POST", "/auth/password", { cookie, body })).status);
    }
    expect(statuses).toEqual([...Array<number>(10).fill(400), 429]);
    expect((await logIn(vie, email)).status).toBe(429);
  });

  it("make the internet address wait on Render, whatever the browser says", async () => {
    const { organizationId } = vie;
    const core = await newVie({ organizationId, CORE_PUBLIC_HOST: "vie-test.onrender.com" });
    const { email } = await addUser(vie, admin);
    const from = (address: string, other = randomUUID()) => ({
      headers: { "cf-connecting-ip": address, "x-forwarded-for": other, "true-client-ip": other },
    });
    for (let attempt = 0; attempt < 10; attempt++) {
      expect((await logIn(core, newEmail(), "wrong", from("203.0.113.1"))).status).toBe(401);
    }
    expect((await logIn(core, email, PASSWORD, from("203.0.113.1"))).status).toBe(429);
    const answer = await logIn(core, email, PASSWORD, from("203.0.113.2"));
    expect(answer.status).toBe(200);
    expect(answer.cookie).toMatch(/^__Host-vie_session=/);
  });
});

describe("a session", () => {
  const start = async (expiresAt?: Date) => {
    const person = await addPerson(vie, "user", vie.organizationId);
    if (expiresAt) {
      await database.client.session.updateMany({
        where: { userId: person.id },
        data: { expiresAt },
      });
    }
    return person;
  };

  it("ends after its last day, after a logout, and when the person is blocked", async () => {
    const expired = await start(new Date(Date.now() - 1_000));
    const loggedOut = await start();
    const answer = await send(vie, "POST", "/auth/logout", { cookie: loggedOut.cookie });
    expect(answer).toMatchObject({ status: 204, cookie: "vie_session=" });
    const blocked = await start();
    await database.client.user.update({
      where: { id: blocked.id },
      data: { disabledAt: new Date() },
    });
    for (const cookie of [
      expired.cookie,
      loggedOut.cookie,
      blocked.cookie,
      "vie_session=made-up",
      "vie_session=",
    ]) {
      expect(await me(vie, cookie)).toEqual({ state: "logged_out" });
      const refused = await send(vie, "POST", "/auth/logout", { cookie });
      expect(problemOf(refused)).toMatchObject({ status: 401, detail: "Log in first." });
    }
    expect(await me(vie, (await start()).cookie)).toMatchObject({ state: "logged_in" });
  });

  it("has the role that the person has now", async () => {
    const other = await addPerson(vie, "admin", vie.organizationId);
    expect((await send(vie, "GET", "/users", other)).status).toBe(200);
    await database.asOrganization(vie.organizationId, (tx) =>
      tx.membership.updateMany({ where: { userId: other.id }, data: { role: "user" } }),
    );
    expect((await send(vie, "GET", "/users", other)).status).toBe(403);
    expect(await me(vie, other.cookie)).toMatchObject({ user: { role: "user" } });
  });

  it("is only in the database as a hash, and goes away long after its end", async () => {
    const long = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    const { id: userId, cookie } = await start(long);
    const [old] = await database.client.session.findMany({ where: { userId } });
    expect(JSON.stringify(old)).not.toContain(cookie.split("=")[1]);
    await vie.app
      .get(Sessions, { strict: false })
      .start(database.client, { userId, organizationId: vie.organizationId });
    const left = await database.client.session.findMany({ where: { userId } });
    expect(left).toHaveLength(1);
    expect(left[0]?.id).not.toBe(old?.id);
  });
});

describe("changing your own password", () => {
  it("logs you out everywhere else", async () => {
    const { email } = await addUser(vie, admin);
    const [here, elsewhere] = [await logIn(vie, email), await logIn(vie, email)];
    const change = (current_password: string) =>
      send(vie, "POST", "/auth/password", {
        cookie: here.cookie,
        body: { current_password, new_password: NEW_PASSWORD },
      });
    const refused = await change("wrong");
    expect(problemOf(refused)).toMatchObject({
      status: 400,
      code: "invalid_request",
      errors: [{ path: "current_password" }],
    });
    expect(refused.cookie).toBeNull();

    const changed = await change(PASSWORD);
    expect(changed.status).toBe(204);
    expect(await me(vie, changed.cookie)).toMatchObject({ state: "logged_in", user: { email } });
    for (const { cookie } of [here, elsewhere]) {
      expect(await me(vie, cookie)).toEqual({ state: "logged_out" });
    }
    expect((await logIn(vie, email)).status).toBe(401);
    expect((await logIn(vie, email, NEW_PASSWORD)).status).toBe(200);
  });

  it("refuses a new one that is too short", async () => {
    const body = { current_password: PASSWORD, new_password: "short" };
    const answer = await send(vie, "POST", "/auth/password", { cookie: admin.cookie, body });
    expect(problemOf(answer).errors).toMatchObject([{ path: "new_password" }]);
  });
});

describe("people", () => {
  it("are only for an admin", async () => {
    const user = await addPerson(vie, "user", vie.organizationId);
    const body = { name: "Eve", email: newEmail(), role: "admin", password: PASSWORD };
    for (const [method, path, data] of [
      ["GET", "/users", undefined],
      ["POST", "/users", body],
      ["PATCH", `/users/${user.id}`, { role: "admin" }],
    ] as const) {
      expect((await send(vie, method, path, { body: data })).status).toBe(401);
      const answer = await send(vie, method, path, { cookie: user.cookie, body: data });
      expect(problemOf(answer)).toMatchObject({ status: 403, code: "forbidden" });
    }
  });

  it("come in the order of their names, and never those of another organization", async () => {
    const core = await newVie();
    const boss = await addPerson(core, "admin", core.organizationId);
    for (const name of ["zoe", "Émile", "Adam"]) await addUser(core, boss, { name });
    const { items } = usersResponseSchema.parse((await send(core, "GET", "/users", boss)).body);
    expect(items.map(({ name }) => name)).toEqual(["Adam", "Émile", "Test admin", "zoe"]);
  });

  it("have different email addresses, also when two admins add one at once", async () => {
    const email = newEmail();
    const body = { name: "Ben", email, role: "user", password: PASSWORD };
    const add = (address: string) =>
      send(vie, "POST", "/users", { cookie: admin.cookie, body: { ...body, email: address } });
    const answers = await Promise.all([add(email), add(email.toUpperCase())]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 400]);
    expect(problemOf(await add(email))).toMatchObject({
      code: "invalid_request",
      errors: [{ path: "email" }],
    });
  });

  it("are logged out everywhere by a new password, another role or a block only", async () => {
    const { id, email } = await addUser(vie, admin);
    let password = PASSWORD;
    for (const [body, isLoggedOut] of [
      [{ name: "Benjamin" }, false],
      [{ role: "user", is_blocked: false }, false],
      [{ role: "admin" }, true],
      [{ password: NEW_PASSWORD }, true],
      [{ is_blocked: true }, true],
      [{ is_blocked: false }, null],
      [{ role: "user" }, true],
    ] as const) {
      const before = isLoggedOut === null ? null : (await logIn(vie, email, password)).cookie;
      const answer = await send(vie, "PATCH", `/users/${id}`, { cookie: admin.cookie, body });
      expect(answer.status).toBe(200);
      const { password: given, ...visible } = { password: undefined, ...body };
      expect(userOf(answer)).toMatchObject(visible);
      password = given ?? password;
      if (isLoggedOut !== null) {
        const { state } = await me(vie, before);
        expect([body, state]).toEqual([body, isLoggedOut ? "logged_out" : "logged_in"]);
      }
    }
  });

  it("that do not exist here give 404", async () => {
    const elsewhere = await newVie();
    const stranger = await addPerson(elsewhere, "user", elsewhere.organizationId);
    for (const id of [randomUUID(), stranger.id]) {
      const options = { cookie: admin.cookie, body: { is_blocked: true } };
      const answer = await send(vie, "PATCH", `/users/${id}`, options);
      expect(problemOf(answer)).toMatchObject({ status: 404, code: "not_found" });
    }
  });

  it("cannot be changed without saying what", async () => {
    const answer = await send(vie, "PATCH", `/users/${admin.id}`, {
      cookie: admin.cookie,
      body: {},
    });
    expect(answer.status).toBe(400);
  });
});

describe("an admin", () => {
  it("can change only their own name here", async () => {
    const { id, cookie } = admin;
    for (const body of [{ role: "user" }, { is_blocked: false }, { password: NEW_PASSWORD }]) {
      for (const same of [id, id.toUpperCase()]) {
        const answer = await send(vie, "PATCH", `/users/${same}`, { cookie, body });
        expect(problemOf(answer)).toMatchObject({ status: 409, code: "conflict" });
      }
    }
    const answer = await send(vie, "PATCH", `/users/${id}`, { cookie, body: { name: "Boss" } });
    expect(userOf(answer)).toMatchObject({ name: "Boss", role: "admin" });
    expect(await me(vie, cookie)).toMatchObject({ state: "logged_in" });
  });

  it("is always left, also when two of them remove each other at once", async () => {
    const core = await newVie();
    const users = core.app.get(Users, { strict: false });
    const { organizationId } = core;
    const signedIn = async (): Promise<SignedIn> => {
      const { cookie } = await addPerson(core, "admin", organizationId);
      const found = await core.app
        .get(Sessions, { strict: false })
        .find(cookie.replace("vie_session=", ""));
      if (!found) throw new Error("The admin is not logged in");
      return found;
    };
    let one = await signedIn();
    for (let round = 0; round < 8; round++) {
      const other = await signedIn();
      const change = round % 2 === 0 ? { role: "user" as const } : { is_blocked: true };
      // Both are past the guard already.
      const results = await Promise.allSettled([
        users.change(one, other.user.id, change),
        users.change(other, one.user.id, change),
      ]);
      const [refused, ...others] = results.filter((result) => result.status === "rejected");
      expect(others).toEqual([]);
      expect(refused?.reason).toMatchObject({ code: "conflict" });
      const { items } = await users.list(one);
      const left = items.filter(({ role, is_blocked }) => role === "admin" && !is_blocked);
      expect(left).toHaveLength(1);
      if (left[0]?.id === other.user.id) one = other;
    }
  });
});

describe("passwords, their hashes and the values of cookies", () => {
  it("are in no line of the log", async () => {
    const hashes = await owner.client.user.findMany({ select: { passwordHash: true } });
    const sessions = await owner.client.session.findMany({ select: { tokenHash: true } });
    const all = [
      ...secrets,
      ...hashes.map(({ passwordHash }) => passwordHash),
      ...sessions.map(({ tokenHash }) => tokenHash),
    ];
    expect(all.length).toBeGreaterThan(20);
    const log = JSON.stringify(logLines);
    // The requests above are in it.
    expect(log).toContain("/api/v1/auth/login");
    expect(all.filter((secret) => log.includes(secret))).toEqual([]);
    expect(log).not.toMatch(/argon2|set-cookie|vie_session/i);
  });
});
