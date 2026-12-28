import { randomUUID } from "node:crypto";
import { request as httpRequest } from "node:http";
import { buffer } from "node:stream/consumers";
import type { INestApplicationContext } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  type CreateImageResponse,
  createImageResponseSchema,
  type Image,
  imageSchema,
} from "@vie/contracts";
import { InternalClient } from "@vie/infrastructure";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { z } from "zod";
import { createApp, createWorker } from "../../app.js";
import { Database } from "../../infrastructure/index.js";
import { DatabaseFileStorage, FileStorage } from "../../storage/index.js";
import { cleanUp, createTestOptions, type TestOptions } from "../../test-support.js";
import { originalKey } from "./rules/storage-keys.js";

// images.test.ts has every rule, with photos on disk. This is the same way with IMAGE_STORAGE=database.

/** All test files run at the same time, and then saving 1 MB can take seconds. */
const BUSY_COMPUTER = { timeout: 15_000, interval: 100 };
vi.setConfig({ testTimeout: 2 * BUSY_COMPUTER.timeout });

let testOptions: TestOptions;
let app: NestExpressApplication;
let worker: INestApplicationContext;
let baseUrl: string;
let client: InternalClient;
const organizationId = randomUUID();

beforeAll(async () => {
  testOptions = await createTestOptions();
  const options = {
    ...testOptions,
    IMAGE_STORAGE: "database" as const,
    IMAGE_STORAGE_DIR: undefined,
    // Saving a file while a photo is locked must not wait for a connection that never comes back.
    IMAGE_DATABASE_POOL_SIZE: 1,
  };
  app = await createApp(options);
  await app.listen(0, "127.0.0.1");
  baseUrl = await app.getUrl();
  worker = await createWorker(options);
  const secret = options.INTERNAL_AUTH_SECRET;
  client = new InternalClient({ from: "core", to: "image", baseUrl, secret });
});

afterAll(async () => {
  await worker.close();
  await app.close();
  await cleanUp(testOptions);
});

const call = <T>(
  schema: z.ZodType<T>,
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> =>
  client.request(schema, `/images${path}`, {
    method,
    organizationId,
    requestId: "test-1",
    ...(body !== undefined && { body }),
  });
const create = (sizeBytes: number): Promise<CreateImageResponse> =>
  call(createImageResponseSchema, "POST", "", { file_name: "Kitchen.jpg", size_bytes: sizeBytes });
const complete = (id: string): Promise<Image> => call(imageSchema, "POST", `/${id}/complete`, {});
const put = (url: string, body: NonNullable<RequestInit["body"]>): Promise<Response> =>
  fetch(baseUrl + url, { method: "PUT", body, duplex: "half" });

const loadOriginal = async (id: string): Promise<Buffer> =>
  buffer(await app.get(FileStorage).read(originalKey(organizationId, id)));
const filesOf = (id: string): Promise<number> =>
  app.get(Database).client.storedFile.count({ where: { storageKey: { contains: id } } });
/** Uploads that have this piece and are not finished. Other tests use the same database. */
const unfinishedWith = (content: Buffer<ArrayBuffer>): Promise<number> =>
  app
    .get(Database)
    .client.storedFile.count({ where: { storageKey: null, pieces: { some: { content } } } });

it("both processes keep photos in the database", () => {
  expect(app.get(FileStorage)).toBeInstanceOf(DatabaseFileStorage);
  expect(worker.get(FileStorage)).toBeInstanceOf(DatabaseFileStorage);
});

it("a photo goes from upload to copies, and leaves nothing when it is deleted", async () => {
  // Noise does not compress, so the photo has several pieces.
  const noise = { type: "gaussian" as const, mean: 128, sigma: 60 };
  const file = await sharp({
    create: { width: 1600, height: 1200, channels: 3, background: "white", noise },
  })
    .jpeg({ quality: 100 })
    .toBuffer();
  expect(file.length).toBeGreaterThan(2 * 1024 * 1024);
  const { image, upload } = await create(file.length);
  expect((await put(upload.url, file)).status).toBe(204);
  await complete(image.id);
  const ready = await vi.waitFor(
    async () => {
      const found = await call(imageSchema, "GET", `/${image.id}`);
      expect(found.status).toBe("ready");
      return found;
    },
    { timeout: 15_000, interval: 50 },
  );

  expect((await loadOriginal(image.id)).equals(file)).toBe(true);
  for (const [url, width] of [
    [ready.display_url, 1600],
    [ready.thumbnail_url, 400],
  ] as const) {
    const response = await fetch(`${baseUrl}${url}`);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    const copy = Buffer.from(await response.arrayBuffer());
    expect(response.headers.get("content-length")).toBe(String(copy.length));
    expect((await sharp(copy).metadata()).width).toBe(width);
  }

  expect(await filesOf(image.id)).toBe(4);
  await call(z.undefined(), "DELETE", `/${image.id}`);
  expect(await filesOf(image.id)).toBe(0);
  expect((await fetch(`${baseUrl}${ready.display_url}`)).status).toBe(404);
}, 30_000);

it("an upload is not kept if another request completes the photo halfway", async () => {
  const { image, upload } = await create(10);
  await put(upload.url, "first");
  let sendRest = (): void => undefined;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(Buffer.from("late "));
      sendRest = () => {
        controller.enqueue(Buffer.from("rest"));
        controller.close();
      };
    },
  });
  const saveUpload = vi.spyOn(DatabaseFileStorage.prototype, "saveUpload");
  const late = put(upload.url, body);
  await vi.waitFor(() => {
    expect(saveUpload).toHaveBeenCalled();
  });
  saveUpload.mockRestore();
  await complete(image.id);
  sendRest();
  expect((await late).status).toBe(409);
  expect((await loadOriginal(image.id)).toString()).toBe("first");
  expect(await unfinishedWith(Buffer.from("late rest"))).toBe(0);
});

it("an upload that is too large or stops halfway leaves nothing behind", async () => {
  const piece = Buffer.alloc(1024 * 1024, randomUUID());
  const { image, upload } = await create(2 * piece.length);
  expect((await put(upload.url, Buffer.concat([piece, piece, piece]))).status).toBe(413);
  expect(await unfinishedWith(piece)).toBe(0);

  const request = httpRequest(baseUrl + upload.url, {
    method: "PUT",
    headers: { "content-length": 2 * piece.length },
  });
  request.on("error", () => undefined);
  request.write(piece);
  await vi.waitFor(async () => {
    expect(await unfinishedWith(piece)).toBe(1);
  }, BUSY_COMPUTER);
  request.destroy();
  await vi.waitFor(async () => {
    expect(await unfinishedWith(piece)).toBe(0);
  }, BUSY_COMPUTER);
  expect(await filesOf(image.id)).toBe(0);
});
