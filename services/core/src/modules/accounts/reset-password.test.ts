import { randomUUID } from "node:crypto";
import { PassThrough } from "node:stream";
import { Logger } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Database, RedisConnection } from "../../infrastructure/index.js";
import { deleteKeys, testSettings, withPort } from "../../test-support.js";
import { PasswordAttempts } from "./password-attempts.js";
import { Passwords } from "./passwords.js";
import { addMember } from "./people.js";
import { resetPassword } from "./reset-password.js";
import { Sessions } from "./sessions.js";
import { Stopped, Terminal, type TerminalInput } from "./terminal.js";

// A warning about Redis is expected here.
Logger.overrideLogger(false);
const prefix = `test-reset-${randomUUID()}`;
const PASSWORD = "a made-up password";
const database = new Database(testSettings.CORE_TEST_DATABASE_URL);
// Owns the tables, so it can add organizations.
const owner = new Database(testSettings.CORE_TEST_MIGRATION_DATABASE_URL);
const redis = new RedisConnection(testSettings.REDIS_URL);
const attempts = new PasswordAttempts(redis, { prefix });
const sessions = new Sessions(database);
const passwords = new Passwords();
let organizationId: string;

beforeAll(async () => {
  await redis.onModuleInit();
  const data = { name: "Reset", kind: "internal" } as const;
  organizationId = (await owner.client.organization.create({ data })).id;
});

afterAll(async () => {
  redis.onApplicationShutdown();
  await Promise.all([database.onApplicationShutdown(), owner.onApplicationShutdown()]);
  await deleteKeys(prefix);
});

/** A Terminal window in which someone types this. It shows only what the command writes. */
function window(typed: string) {
  const input: PassThrough & TerminalInput = new PassThrough();
  const modes: boolean[] = [];
  input.isTTY = true;
  input.setRawMode = (isRaw) => modes.push(isRaw);
  const output = new PassThrough().setEncoding("utf8");
  const terminal = new Terminal(input, output);
  expect(terminal.open()).toBe(true);
  input.end(typed);
  return {
    terminal,
    modes,
    shown: () => (output.read() as string | null) ?? "",
  };
}

async function run(typed: string, options: { attempts?: PasswordAttempts } = {}) {
  const { terminal, shown } = window(typed);
  await resetPassword({
    terminal,
    database,
    sessions,
    passwords,
    attempts,
    organizationId,
    ...options,
  }).finally(() => {
    terminal.close();
  });
  return shown();
}

async function addPerson(role: "admin" | "user", isBlocked = false) {
  const email = `${randomUUID()}@example.com`;
  return database.asOrganization(organizationId, async (tx) => {
    const person = { name: "Anna", email, passwordHash: "an old one", role };
    const { id } = await addMember(tx, organizationId, person);
    if (isBlocked) await tx.user.update({ where: { id }, data: { disabledAt: new Date() } });
    return { id, email, token: await sessions.start(tx, { userId: id, organizationId }) };
  });
}

const read = (id: string) =>
  database.asOrganization(organizationId, (tx) =>
    tx.membership.findFirstOrThrow({ where: { userId: id }, include: { user: true } }),
  );

describe("the command for a forgotten password", () => {
  it("does nothing in a VIE without accounts", async () => {
    const shown = await run("");
    expect(shown).toContain("This VIE has no accounts yet.");
  });

  it("gives an admin a new password, and never shows it", async () => {
    const { id, email, token } = await addPerson("admin", true);
    for (let attempt = 0; attempt < 10; attempt++) {
      await attempts.check({ email, internetAddress: "203.0.113.9" }, () => Promise.resolve(null));
    }
    const shown = await run(`${email.toUpperCase()}\r${PASSWORD}\r${PASSWORD}\r`);
    expect(shown).not.toContain(PASSWORD);
    expect(shown).toContain("This is Anna, an admin.");
    expect(shown).toContain("Anna has a new password, and is logged out everywhere.");
    expect(shown).toContain("Anna was blocked, and can log in again now.");

    const { role, user } = await read(id);
    expect(role).toBe("admin");
    expect(user.disabledAt).toBeNull();
    expect(await passwords.isRight(PASSWORD, user.passwordHash)).toBe(true);
    expect(await sessions.find(token)).toBeNull();
    // The wait after too many wrong passwords is over as well.
    const again = attempts.check({ email, internetAddress: "203.0.113.10" }, () =>
      Promise.resolve(true),
    );
    await expect(again).resolves.toBe(true);
  });

  it("does not make a user an admin", async () => {
    const { id, email } = await addPerson("user");
    const shown = await run(`${email}\r${PASSWORD}\r${PASSWORD}\r`);
    expect(shown).toContain("Anna is still a user.");
    expect((await read(id)).role).toBe("user");
  });

  it("asks again after a mistake", async () => {
    const { id, email } = await addPerson("admin");
    const typed = ["anna", email, "short", PASSWORD, "something else", PASSWORD, PASSWORD];
    const shown = await run(typed.map((line) => `${line}\r`).join(""));
    expect(shown).toContain("Type an email address");
    expect(shown).toContain("Use at least 10 characters.");
    expect(shown).toContain("These two are not the same.");
    for (const secret of ["short", "something else"]) expect(shown).not.toContain(secret);
    expect(await passwords.isRight(PASSWORD, (await read(id)).user.passwordHash)).toBe(true);
  });

  it("changes nothing for an unknown address, or when the person stops", async () => {
    const { id, email } = await addPerson("admin");
    expect(await run("nobody@example.com\r")).toContain(
      "Nobody here has the email address nobody@example.com.",
    );
    await expect(run(`${email}\r${PASSWORD}\r${PASSWORD}\u0003`)).rejects.toThrow(Stopped);
    await expect(run(`${email}\r${PASSWORD}\r`)).rejects.toThrow(Stopped);
    expect((await read(id)).user.passwordHash).toBe("an old one");
  });

  it("works without Redis, and says that a wait can be left", async () => {
    const down = new RedisConnection(withPort(testSettings.REDIS_URL, 1));
    await down.onModuleInit();
    const { email } = await addPerson("admin");
    const without = { attempts: new PasswordAttempts(down, { prefix }) };
    const shown = await run(`${email}\r${PASSWORD}\r${PASSWORD}\r`, without);
    down.onApplicationShutdown();
    expect(shown).toContain("wait 15 minutes");
  });
});

describe("the Terminal", () => {
  it("shows an answer, but not a secret one", async () => {
    const { terminal, shown, modes } = window("Anna\rhidden\r");
    expect(await terminal.ask("Name")).toBe("Anna");
    expect(await terminal.ask("Password", { isSecret: true })).toBe("hidden");
    terminal.close();
    expect(shown()).toBe("Name: Anna\nPassword: \n");
    // Hidden from the start to the end, also between two questions.
    expect(modes).toEqual([true, false]);
  });

  it("understands Backspace, Ctrl+U, arrow keys and special characters", async () => {
    const { terminal } = window("abx\u007Fc\rwrong\u0015right\ra\u001B[Db\u001B[A\ré😀x\u007F\r\n");
    const answers: string[] = [];
    for (let index = 0; index < 4; index++) {
      answers.push(await terminal.ask("Password", { isSecret: true }));
    }
    expect(answers).toEqual(["abc", "right", "ab", "é😀"]);
  });

  it("does not open without a person", () => {
    expect(new Terminal(new PassThrough(), new PassThrough()).open()).toBe(false);
  });
});
