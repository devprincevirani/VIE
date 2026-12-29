import { argon2, type Argon2Parameters, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Injectable } from "@nestjs/common";
import { ProblemException } from "@vie/service-kit";

type Costs = Pick<Argon2Parameters, "memory" | "passes" | "parallelism">;

/** The advice of OWASP. Memory is in KiB. A saved password keeps the costs that it was made with. */
const COSTS: Costs = { memory: 19_456, passes: 2, parallelism: 1 };
const SALT_BYTES = 16;
const TAG_BYTES = 32;

/** Each one needs 19 MiB and a thread that files and names of servers also need. */
const MAX_AT_ONCE = 2;
/** Whoever comes after them would wait longer than the web app does. */
const MAX_WAITING = 50;

const SAVED = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

/** For an address that nobody has. No password gives this tag, and trying takes the usual time. */
const NOBODY = { costs: COSTS, salt: randomBytes(SALT_BYTES), tag: randomBytes(TAG_BYTES) };

const derive = promisify(argon2);

/** Saves only a hash of a password, from which nobody can read the password. */
@Injectable()
export class Passwords {
  #running = 0;
  readonly #waiting: (() => void)[] = [];

  /** The text for the database. It also says how it was made, so the costs can change later. */
  async hash(password: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    return write(COSTS, salt, await this.#derive(password, salt, TAG_BYTES, COSTS));
  }

  /** Without a saved password the answer is no, after the same work. */
  async isRight(password: string, saved: string | undefined): Promise<boolean> {
    const { costs, salt, tag } = read(saved) ?? NOBODY;
    return timingSafeEqual(await this.#derive(password, salt, tag.length, costs), tag);
  }

  /** Does not block other requests, because it runs in another thread. */
  async #derive(
    password: string,
    salt: Buffer,
    tagLength: number,
    costs: Costs,
  ): Promise<Uint8Array> {
    if (this.#running < MAX_AT_ONCE) {
      this.#running += 1;
    } else {
      if (this.#waiting.length >= MAX_WAITING) throw new ProblemException("service_unavailable");
      // Whoever is ready gives their place to the next one.
      await new Promise<void>((resolve) => this.#waiting.push(resolve));
    }
    try {
      // One keyboard writes "é" as one character, and another one as two.
      const message = password.normalize("NFKC");
      return await derive("argon2id", { message, nonce: salt, tagLength, ...costs });
    } finally {
      const next = this.#waiting.shift();
      if (next) next();
      else this.#running -= 1;
    }
  }
}

function write({ memory, passes, parallelism }: Costs, salt: Buffer, tag: Uint8Array): string {
  const [saltText, tagText] = [salt, tag].map((bytes) =>
    Buffer.from(bytes).toString("base64").replaceAll("=", ""),
  );
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${saltText}$${tagText}`;
}

function read(saved = ""): { costs: Costs; salt: Buffer; tag: Buffer } | undefined {
  const [, memory, passes, parallelism, salt, tag] = SAVED.exec(saved) ?? [];
  if (!salt || !tag) return undefined;
  return {
    costs: { memory: Number(memory), passes: Number(passes), parallelism: Number(parallelism) },
    salt: Buffer.from(salt, "base64"),
    tag: Buffer.from(tag, "base64"),
  };
}
