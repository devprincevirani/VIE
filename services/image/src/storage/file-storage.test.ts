import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Database } from "../infrastructure/index.js";
import { testSettings } from "../test-settings.js";
import {
  DatabaseFileStorage,
  type FileStorage,
  FileTooLargeError,
  LocalFileStorage,
} from "./index.js";

const MB = 1024 * 1024;
const HOUR_MS = 60 * 60 * 1000;
/** All test files run at the same time, and then saving 1 MB can take seconds. */
const BUSY_COMPUTER = { timeout: 15_000, interval: 100 };
vi.setConfig({ testTimeout: 2 * BUSY_COMPUTER.timeout });
const secret = randomBytes(32).toString("base64url");

/** What a test must see of a storage from the outside. */
interface Inside {
  storage: FileStorage;
  /** Names of uploads that are not finished. */
  unfinished: () => Promise<string[]>;
  /** Does what a killed process does. Returns the name. */
  leaveUnfinished: (ageMs: number) => Promise<string>;
  close: () => Promise<void>;
}

async function openFolder(): Promise<Inside> {
  const folder = await mkdtemp(join(tmpdir(), "vie-storage-test-"));
  const temporary = join(folder, "temporary");
  return {
    storage: new LocalFileStorage(folder, secret),
    unfinished: () => readdir(temporary).catch(() => []),
    leaveUnfinished: async (ageMs) => {
      const name = randomUUID();
      const time = new Date(Date.now() - ageMs);
      await writeFile(join(temporary, name), "half");
      await utimes(join(temporary, name), time, time);
      return name;
    },
    close: () => rm(folder, { recursive: true }),
  };
}

/** With one connection, so a test stops when a slow browser or a caller holds it. */
function openDatabase(): Inside & { client: Database["client"] } {
  const database = new Database(testSettings.IMAGE_TEST_DATABASE_URL, 1);
  const { client } = database;
  const storage = new DatabaseFileStorage(database, secret);
  return {
    client,
    storage,
    unfinished: async () =>
      (await client.storedFile.findMany({ where: { storageKey: null } })).map(({ id }) => id),
    leaveUnfinished: async (ageMs) => {
      const pieces = { create: { number: 0, content: Buffer.from("half") } };
      const createdAt = new Date(Date.now() - ageMs);
      return (await client.storedFile.create({ data: { createdAt, pieces } })).id;
    },
    close: () => storage.onApplicationShutdown(),
  };
}

const newKey = (): string => `copies/${randomUUID()}/display.jpg`;

/** Sends content in parts, like a browser does. Can wait or fail before the part at `pauseAt`. */
function send(
  content: Buffer,
  { partSize = 65_536, pauseAt = -1, pause = () => Promise.resolve() } = {},
): Readable {
  return Readable.from(
    (async function* () {
      for (let start = 0; start < content.length; start += partSize) {
        if (start === pauseAt) await pause();
        yield content.subarray(start, start + partSize);
      }
    })(),
  );
}

describe.each([
  ["a folder", openFolder],
  ["the database", openDatabase],
])("files in %s", (_name, open) => {
  let inside: Inside;
  let storage: FileStorage;
  beforeAll(async () => {
    inside = await open();
    ({ storage } = inside);
  });
  afterAll(() => inside.close());

  const load = async (key: string): Promise<Buffer> => buffer(await storage.read(key));
  const save = (key: string, content: Buffer): Promise<void> =>
    storage.write({ key, content: send(content) });
  /** Another test file can be in the middle of an upload to the same database. */
  const expectNothingUnfinished = (): Promise<void> =>
    vi.waitFor(async () => {
      expect(await inside.unfinished()).toEqual([]);
    }, BUSY_COMPUTER);

  it.each([
    ["nothing", 0, 1],
    ["one byte", 1, 1],
    ["exactly 1 MB", MB, 65_536],
    ["one byte more than 1 MB", MB + 1, 65_536],
    ["parts that do not fit into 1 MB", 2.5 * MB, 99_991],
    ["one part of 2.5 MB", 2.5 * MB, 2.5 * MB],
  ])("gives back %s", async (_size, size, partSize) => {
    const key = newKey();
    const content = randomBytes(size);
    await storage.write({ key, content: send(content, { partSize }) });
    expect((await load(key)).equals(content)).toBe(true);
    expect(await storage.getInfo(key)).toEqual({ sizeBytes: size, contentType: "image/jpeg" });
  });

  it("knows no type for an original", async () => {
    const key = `originals/${randomUUID()}/${randomUUID()}`;
    await save(key, Buffer.from("abc"));
    expect((await storage.getInfo(key))?.contentType).toBe("application/octet-stream");
  });

  it("replaces a file, also when two arrive at the same time", async () => {
    const key = newKey();
    await save(key, randomBytes(2 * MB));
    const contents = [randomBytes(1.5 * MB), randomBytes(100)];
    await Promise.all(contents.map((content) => save(key, content)));
    const kept = await load(key);
    expect(contents.some((content) => content.equals(kept))).toBe(true);
    expect((await storage.getInfo(key))?.sizeBytes).toBe(kept.length);
  });

  it("deletes a file, and has no problem with one that does not exist", async () => {
    const key = newKey();
    await save(key, randomBytes(1.5 * MB));
    await storage.delete(key);
    await storage.delete(key);
    expect(await storage.getInfo(key)).toBeNull();
    await expect(load(key)).rejects.toThrow();
  });

  it("shows a new file only when all of it is there and it may be kept", async () => {
    const key = newKey();
    const [old, next] = [randomBytes(1.5 * MB), randomBytes(2.5 * MB)];
    await save(key, old);
    await storage.saveUpload({
      key,
      content: send(next),
      maxBytes: next.length,
      keep: async (saveIt) => {
        expect((await load(key)).equals(old)).toBe(true);
        await saveIt();
      },
    });
    expect((await load(key)).equals(next)).toBe(true);
    await expectNothingUnfinished();
  });

  it.each([
    [
      "is too large",
      (key: string) =>
        storage.saveUpload({
          key,
          content: send(randomBytes(3 * MB)),
          maxBytes: 3 * MB - 1,
          keep: (saveIt) => saveIt(),
        }),
      FileTooLargeError,
    ],
    [
      "may not be kept",
      (key: string) =>
        storage.saveUpload({
          key,
          content: send(randomBytes(1.5 * MB)),
          maxBytes: 2 * MB,
          keep: () => Promise.reject(new Error("Already complete")),
        }),
      "Already complete",
    ],
    [
      "stops halfway",
      (key: string) =>
        storage.write({
          key,
          content: send(randomBytes(3 * MB), {
            pauseAt: 2 * MB,
            pause: () => Promise.reject(new Error("The browser left")),
          }),
        }),
      "The browser left",
    ],
  ])("keeps the old file and nothing else when the new one %s", async (_why, upload, error) => {
    const key = newKey();
    const old = randomBytes(1.5 * MB);
    await save(key, old);
    await expect(upload(key)).rejects.toThrow(error);
    expect((await load(key)).equals(old)).toBe(true);
    await expectNothingUnfinished();
  });

  it("leaves the connection open after a file that is too large, for the answer", async () => {
    const content = send(randomBytes(MB));
    const upload = { key: newKey(), content, maxBytes: 10, keep: () => Promise.resolve() };
    await expect(storage.saveUpload(upload)).rejects.toThrow(FileTooLargeError);
    expect(content.destroyed).toBe(false);
  });

  it.each(["replaced", "deleted"])(
    "never gives a mixed file when it is %s while someone reads it",
    async (change) => {
      const key = newKey();
      const old = randomBytes(5 * MB);
      await save(key, old);
      const parts: Buffer[] = [];
      const read = async (): Promise<void> => {
        for await (const part of (await storage.read(key)) as AsyncIterable<Buffer>) {
          if (parts.length === 0) {
            await (change === "deleted" ? storage.delete(key) : save(key, randomBytes(5 * MB)));
          }
          parts.push(part);
        }
      };
      const failed = await read().then(
        () => false,
        () => true,
      );
      const got = Buffer.concat(parts);
      expect(got.equals(old.subarray(0, got.length))).toBe(true);
      expect(got.length === old.length).toBe(!failed);
    },
  );

  it("cleans up only old uploads that never finished", async () => {
    const key = newKey();
    await save(key, Buffer.from("finished"));
    const old = await inside.leaveUnfinished(2 * HOUR_MS);
    const recent = await inside.leaveUnfinished(HOUR_MS / 2);
    await storage.deleteInterruptedUploads(HOUR_MS);
    const left = await inside.unfinished();
    expect(left).toContain(recent);
    expect(left).not.toContain(old);
    expect((await load(key)).toString()).toBe("finished");
    await storage.deleteInterruptedUploads(HOUR_MS / 4);
    await expectNothingUnfinished();
  });
});

describe("the database", () => {
  let inside: ReturnType<typeof openDatabase>;
  beforeAll(() => {
    inside = openDatabase();
  });
  afterAll(() => inside.close());

  const pieceSizes = async (key: string): Promise<number[]> => {
    const rows = await inside.client.$queryRaw<{ size: number }[]>`
      SELECT length(content) AS size FROM stored_file_pieces
      JOIN stored_files ON id = file_id WHERE storage_key = ${key} ORDER BY number`;
    return rows.map(({ size }) => size);
  };

  it("never has a photo of 20 MB whole in memory", async () => {
    const { storage, client } = inside;
    const key = newKey();
    const content = randomBytes(20 * MB);
    let sendRest = (): void => undefined;
    const rest = new Promise<void>((resolve) => {
      sendRest = resolve;
    });
    const written = storage.write({
      key,
      content: send(content, { pauseAt: 10 * MB, pause: () => rest }),
    });
    // The first half is already in the database while the browser still sends the rest.
    await vi.waitFor(
      async () => {
        const [file] = await client.storedFile.findMany({
          where: { storageKey: null, pieces: { some: { number: 9 } } },
          select: { _count: { select: { pieces: true } } },
        });
        expect(file?._count.pieces).toBe(10);
      },
      { timeout: 10_000 },
    );
    sendRest();
    await written;
    expect(await pieceSizes(key)).toEqual(Array.from({ length: 20 }, () => MB));

    const stream = await storage.read(key);
    let start = 0;
    for await (const part of stream as AsyncIterable<Buffer>) {
      expect(part.length).toBeLessThanOrEqual(MB);
      expect(stream.readableLength).toBeLessThanOrEqual(1);
      expect(part.equals(content.subarray(start, start + part.length))).toBe(true);
      start += part.length;
    }
    expect(start).toBe(content.length);
  }, 30_000);

  it("keeps one whole file when two processes save the same key at once", async () => {
    const other = openDatabase();
    try {
      for (let round = 0; round < 10; round += 1) {
        const key = newKey();
        const contents = [randomBytes(1.5 * MB), randomBytes(1.5 * MB)] as const;
        await Promise.all([
          inside.storage.write({ key, content: send(contents[0]) }),
          other.storage.write({ key, content: send(contents[1]) }),
        ]);
        const kept = await buffer(await inside.storage.read(key));
        expect(contents.some((content) => content.equals(kept))).toBe(true);
      }
    } finally {
      await other.close();
    }
  }, 20_000);

  it("holds no connection while a browser is slow", async () => {
    const { storage } = inside;
    const [slow, other] = [newKey(), newKey()];
    let sendRest = (): void => undefined;
    const rest = new Promise<void>((resolve) => {
      sendRest = resolve;
    });
    await storage.write({ key: slow, content: send(randomBytes(5 * MB)) });
    const reader = (await storage.read(slow)).iterator();
    await reader.next();
    const upload = storage.write({
      key: other,
      content: send(randomBytes(2 * MB), { pauseAt: MB, pause: () => rest }),
    });
    // There is only one connection, so this would fail if one of the two had it.
    expect((await storage.getInfo(slow))?.sizeBytes).toBe(5 * MB);
    sendRest();
    await upload;
    await reader.return?.();
  });

  it("has no pieces left of a file that was deleted or replaced", async () => {
    const { storage, client } = inside;
    const [deleted, replaced] = [newKey(), newKey()];
    const ids: string[] = [];
    for (const key of [deleted, replaced]) {
      await storage.write({ key, content: send(randomBytes(2 * MB)) });
      const { id } = await client.storedFile.findUniqueOrThrow({ where: { storageKey: key } });
      ids.push(id);
    }
    const count = (): Promise<number> =>
      client.storedFilePiece.count({ where: { fileId: { in: ids } } });
    expect(await count()).toBe(4);
    await storage.delete(deleted);
    await storage.write({ key: replaced, content: send(Buffer.from("new")) });
    expect(await count()).toBe(0);
    expect(await pieceSizes(replaced)).toEqual([3]);
  });
});
