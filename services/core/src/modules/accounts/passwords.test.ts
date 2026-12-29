import { argon2Sync, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Passwords } from "./passwords.js";

const passwords = new Passwords();
const PASSWORD = "correct horse battery";

/** Middle of several, because one can be slow by chance. */
async function usualTime(work: () => Promise<unknown>): Promise<number> {
  const times: number[] = [];
  for (let round = 0; round < 9; round++) {
    const startedAt = performance.now();
    await work();
    times.push(performance.now() - startedAt);
  }
  return times.sort((one, other) => one - other)[4] ?? 0;
}

describe("a saved password", () => {
  it("is Argon2id with the costs that OWASP advises, and a new salt every time", async () => {
    const [first, second] = await Promise.all([passwords.hash(PASSWORD), passwords.hash(PASSWORD)]);
    expect(first).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[\w+/]{22}\$[\w+/]{43}$/);
    expect(second).not.toBe(first);
    expect(first).not.toContain(PASSWORD);
  });

  it("belongs to one password only", async () => {
    const saved = await passwords.hash(PASSWORD);
    expect(await passwords.isRight(PASSWORD, saved)).toBe(true);
    for (const wrong of ["", "Correct horse battery", `${PASSWORD} `]) {
      expect(await passwords.isRight(wrong, saved)).toBe(false);
    }
  });

  it("still works after the costs have changed", async () => {
    const nonce = randomBytes(16);
    const costs = { memory: 8_192, passes: 3, parallelism: 2 };
    const tag = argon2Sync("argon2id", { message: PASSWORD, nonce, tagLength: 32, ...costs });
    const text = [nonce, tag].map((bytes) => bytes.toString("base64").replaceAll("=", ""));
    const saved = `$argon2id$v=19$m=8192,t=3,p=2$${text.join("$")}`;
    expect(await passwords.isRight(PASSWORD, saved)).toBe(true);
    expect(await passwords.isRight("wrong", saved)).toBe(false);
  });

  it("is the same from a keyboard that writes é as two characters", async () => {
    const saved = await passwords.hash("caf\u00E9 au lait");
    expect(await passwords.isRight("cafe\u0301 au lait", saved)).toBe(true);
  });

  it.each([undefined, "", "not a hash"])("that is %s is never right", async (saved) => {
    expect(await passwords.isRight(PASSWORD, saved)).toBe(false);
  });

  it("that does not exist takes as long as a wrong one", async () => {
    const saved = await passwords.hash(PASSWORD);
    const wrong = await usualTime(() => passwords.isRight("wrong", saved));
    const nobody = await usualTime(() => passwords.isRight("wrong", undefined));
    // Without the same work it would take less than a hundredth of it.
    expect(nobody).toBeGreaterThan(wrong / 3);
    expect(nobody).toBeLessThan(wrong * 3);
  });
});

describe("many logins at once", () => {
  it("wait for each other, and are refused when too many wait", async () => {
    const busy = new Passwords();
    const results = await Promise.allSettled(
      Array.from({ length: 60 }, () => busy.isRight("wrong", undefined)),
    );
    const refused = results.filter(({ status }) => status === "rejected");
    expect(refused).toHaveLength(8);
    expect(refused[0]).toMatchObject({
      reason: { code: "service_unavailable" },
    });
    // Everything is free again.
    expect(await busy.isRight(PASSWORD, await busy.hash(PASSWORD))).toBe(true);
  }, 20_000);
});
