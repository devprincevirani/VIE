import { randomUUID } from "node:crypto";
import { readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import type { INestApplicationContext } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  type CreateImageResponse,
  createImageResponseSchema,
  type Image,
  imageSchema,
  type MessageOf,
  modelCopyLinksResponseSchema,
  problemSchema,
} from "@vie/contracts";
import { InternalCallError, InternalClient, signInternalToken } from "@vie/infrastructure";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createApp, createWorker } from "../../app.js";
import type { AppOptions } from "../../app.module.js";
import { Database } from "../../infrastructure/index.js";
import { FileStorage, LocalFileStorage } from "../../storage/index.js";
import { cleanUp, colorAt, createTestOptions, drawPhoto, isRed } from "../../test-support.js";
import { DeleteLeftOvers } from "./use-cases/delete-left-overs.js";
import { ProcessImage } from "./use-cases/process-image.js";
import { RequeueForgotten } from "./use-cases/requeue-forgotten.js";

let options: AppOptions;
let app: NestExpressApplication;
let worker: INestApplicationContext | undefined;
let baseUrl: string;
let client: InternalClient;
const organizationId: string = randomUUID();

beforeAll(async () => {
  options = await createTestOptions();
  app = await createApp(options);
  await app.listen(0, "127.0.0.1");
  baseUrl = await app.getUrl();
  client = new InternalClient({
    from: "core",
    to: "image",
    baseUrl,
    secret: options.INTERNAL_AUTH_SECRET,
  });
});

afterEach(async () => {
  vi.useRealTimers();
  await worker?.close();
  worker = undefined;
});

afterAll(async () => {
  await app.close();
  await cleanUp(options);
});

async function startWorker(): Promise<INestApplicationContext> {
  worker = await createWorker(options);
  return worker;
}

function call<T>(
  schema: z.ZodType<T>,
  path: string,
  body?: unknown,
  as = organizationId,
): Promise<T> {
  return client.request(schema, `/images${path}`, {
    method: body === undefined ? "GET" : "POST",
    organizationId: as,
    requestId: "test-1",
    ...(body !== undefined && { body }),
  });
}

const create = (sizeBytes: number, as?: string): Promise<CreateImageResponse> =>
  call(createImageResponseSchema, "", { file_name: "Kitchen.jpg", size_bytes: sizeBytes }, as);
const get = (id: string, as?: string): Promise<Image> => call(imageSchema, `/${id}`, undefined, as);
const complete = (id: string, as?: string): Promise<Image> =>
  call(imageSchema, `/${id}/complete`, {}, as);

const deletePhoto = (id: string, as = organizationId): Promise<void> =>
  client.request(z.undefined(), `/images/${id}`, {
    method: "DELETE",
    organizationId: as,
    requestId: "test-1",
  });

const put = (url: string, body: NonNullable<RequestInit["body"]>): Promise<Response> =>
  fetch(baseUrl + url, {
    method: "PUT",
    body,
    headers: { "content-type": "application/octet-stream" },
  });

/** Creates a photo, uploads the file and marks the upload complete. */
async function upload(file: Buffer, as?: string): Promise<string> {
  const { image, upload } = await create(file.length, as);
  expect((await put(upload.url, file)).status).toBe(204);
  await complete(image.id, as);
  return image.id;
}

async function waitUntilDone(id: string): Promise<Image> {
  return vi.waitFor(
    async () => {
      const image = await get(id);
      expect(["ready", "rejected"]).toContain(image.status);
      return image;
    },
    { timeout: 10_000, interval: 50 },
  );
}

/** Messages about one photo, sent or not. */
async function messagesAbout(id: string): Promise<{ name: string; payload: unknown }[]> {
  const rows = await app.get(Database).client.outboxMessage.findMany({
    where: { message: { path: ["payload", "image_id"], equals: id } },
  });
  return rows.map(({ message }) => {
    const { name, payload } = message as unknown as MessageOf<"core.image-ready.v1">;
    return { name, payload };
  });
}

async function codeOf(response: Response): Promise<[number, string]> {
  return [response.status, problemSchema.parse(await response.json()).code];
}

async function problemOf(work: Promise<unknown>): Promise<string | undefined> {
  const error: unknown = await work.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof InternalCallError)) throw new Error("The call did not fail");
  return error.problem?.code;
}

/** Every file of one photo, wherever it is. */
async function filesOf(id: string): Promise<string[]> {
  const files = await readdir(options.IMAGE_STORAGE_DIR, { recursive: true, withFileTypes: true });
  return files
    .filter((file) => file.isFile())
    .map((file) => join(file.parentPath, file.name))
    .filter((path) => path.includes(id));
}

const temporaryFiles = (): Promise<string[]> =>
  readdir(join(options.IMAGE_STORAGE_DIR, "temporary")).catch(() => []);

describe("a photo", () => {
  it("goes from upload to copies that everyone can load", async () => {
    await startWorker();
    const file = await drawPhoto(1600, 1200).jpeg().toBuffer();
    const { image, upload } = await create(file.length);
    expect(image).toMatchObject({ status: "waiting_for_upload", file_name: "Kitchen.jpg" });
    expect((await put(upload.url, file)).status).toBe(204);
    expect(await complete(image.id)).toMatchObject({ status: "processing", display_url: null });

    const ready = await waitUntilDone(image.id);
    expect(ready).toMatchObject({ status: "ready", width: 1600, height: 1200 });
    for (const [url, width] of [
      [ready.display_url, 1600],
      [ready.thumbnail_url, 400],
    ] as const) {
      const response = await fetch(`${baseUrl}${url}`);
      expect(response.status).toBe(200);
      expect(Object.fromEntries(response.headers)).toMatchObject({
        "content-type": "image/jpeg",
        "x-content-type-options": "nosniff",
        "cache-control": expect.stringMatching(/^private, max-age=[34]\d{3}, immutable$/) as string,
      });
      const copy = Buffer.from(await response.arrayBuffer());
      expect((await sharp(copy).metadata()).width).toBe(width);
      expect(isRed(await colorAt(copy, "top left"))).toBe(true);
    }

    const { links } = await call(modelCopyLinksResponseSchema, "/links", { image_ids: [image.id] });
    expect(links).toMatchObject([{ image_id: image.id, width: 1024, height: 768 }]);
    expect((await fetch(`${baseUrl}${links[0]?.url}`)).status).toBe(200);

    const original = join(options.IMAGE_STORAGE_DIR, "originals", organizationId, image.id);
    expect((await readFile(original)).equals(file)).toBe(true);
    expect(await messagesAbout(image.id)).toEqual([
      { name: "core.image-ready.v1", payload: { image_id: image.id, width: 1600, height: 1200 } },
    ]);
  }, 20_000);

  it("keeps the same link while a page polls, so the browser can cache it", async () => {
    await startWorker();
    const id = await upload(await drawPhoto(64, 64).png().toBuffer());
    await waitUntilDone(id);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-01-01T12:01:00Z") });
    const first = await get(id);
    vi.setSystemTime(new Date("2030-01-01T12:09:00Z"));
    expect((await get(id)).display_url).toBe(first.display_url);
  }, 20_000);

  it("is rejected with a reason when it is not a photo", async () => {
    await startWorker();
    const id = await upload(Buffer.from("Just text, named Kitchen.jpg"));
    expect(await waitUntilDone(id)).toMatchObject({
      status: "rejected",
      rejected_reason: "unsupported_format",
      display_url: null,
    });
    expect(await messagesAbout(id)).toEqual([
      { name: "core.image-rejected.v1", payload: { image_id: id, reason: "unsupported_format" } },
    ]);
    expect(await problemOf(call(modelCopyLinksResponseSchema, "/links", { image_ids: [id] }))).toBe(
      "conflict",
    );
  }, 20_000);

  it("gives one result when two jobs process it at the same time", async () => {
    const id = await upload(await drawPhoto(200, 100).jpeg().toBuffer());
    // The worker's own queue also has a job for this photo.
    const context = await startWorker();
    const processImage = context.get(ProcessImage, { strict: false });
    const job = { imageId: id, organizationId, requestId: "test-1" };
    await Promise.all([processImage.run(job), processImage.run(job)]);
    await processImage.run(job);
    expect((await waitUntilDone(id)).status).toBe("ready");
    expect(await messagesAbout(id)).toHaveLength(1);
  }, 20_000);

  it("is not rejected when the disk fails, and is ready when the disk works again", async () => {
    const write = vi
      .spyOn(LocalFileStorage.prototype, "write")
      .mockRejectedValueOnce(new Error("No space left"));
    await startWorker();
    const id = await upload(await drawPhoto(200, 100).jpeg().toBuffer());
    expect((await waitUntilDone(id)).status).toBe("ready");
    expect(write).toHaveBeenCalledTimes(4);
    write.mockRestore();
    expect(await messagesAbout(id)).toHaveLength(1);
  }, 20_000);
});

describe("complete", () => {
  it("needs an uploaded file, and gives the same answer twice", async () => {
    const { image, upload } = await create(3);
    expect(await problemOf(complete(image.id))).toBe("conflict");
    await put(upload.url, "abc");
    const first = await complete(image.id);
    expect(first.status).toBe("processing");
    expect(await complete(image.id)).toEqual(first);
  });

  it("works while Redis is down, and the worker finds the photo later", async () => {
    // Nothing listens on port 1.
    const other = await createApp({ ...options, REDIS_URL: "redis://127.0.0.1:1" });
    await other.listen(0, "127.0.0.1");
    const file = await drawPhoto(200, 100).jpeg().toBuffer();
    const { image, upload } = await create(file.length);
    await put(upload.url, file);
    try {
      const token = signInternalToken(options.INTERNAL_AUTH_SECRET, {
        from: "core",
        to: "image",
        organizationId,
      });
      const startedAt = performance.now();
      const response = await fetch(
        `${await other.getUrl()}/internal/v1/images/${image.id}/complete`,
        { method: "POST", headers: { "x-internal-token": token } },
      );
      expect(imageSchema.parse(await response.json()).status).toBe("processing");
      expect(performance.now() - startedAt).toBeLessThan(1_000);
    } finally {
      await other.close();
    }

    await app.get(Database).asOrganization(organizationId, (tx) =>
      tx.image.update({
        where: { id: image.id },
        data: { updatedAt: new Date(Date.now() - 120_000) },
      }),
    );
    const context = await startWorker();
    await context.get(RequeueForgotten, { strict: false }).run();
    expect((await waitUntilDone(image.id)).status).toBe("ready");
  }, 20_000);
});

describe("another organization", () => {
  it("cannot see, complete or link a photo", async () => {
    const { image, upload } = await create(3);
    await put(upload.url, "abc");
    const stranger = randomUUID();
    expect(await problemOf(get(image.id, stranger))).toBe("not_found");
    expect(await problemOf(complete(image.id, stranger))).toBe("not_found");
    const links = call(modelCopyLinksResponseSchema, "/links", { image_ids: [image.id] }, stranger);
    expect(await problemOf(links)).toBe("not_found");
    expect((await get(image.id)).status).toBe("waiting_for_upload");
  });

  it("gets nothing without a token from another service", async () => {
    const response = await fetch(`${baseUrl}/internal/v1/images/${randomUUID()}`);
    expect(await codeOf(response)).toEqual([401, "unauthorized"]);
  });
});

describe("a link", () => {
  const change = (url: string, edit: (parsed: URL) => void): string => {
    const parsed = new URL(url, baseUrl);
    edit(parsed);
    return parsed.pathname + parsed.search;
  };

  it("does not work after any change", async () => {
    const { image, upload } = await create(3);
    const { image: other } = await create(3);
    for (const url of [
      change(upload.url, (u) => (u.pathname = u.pathname.replace(image.id, other.id))),
      change(upload.url, (u) => {
        u.searchParams.set("max_bytes", "999999");
      }),
      change(upload.url, (u) => {
        u.searchParams.delete("max_bytes");
      }),
      change(upload.url, (u) => {
        u.searchParams.set("expires", String(Number(u.searchParams.get("expires")) + 1));
      }),
      change(upload.url, (u) => {
        u.searchParams.set("signature", "A".repeat(43));
      }),
      change(upload.url, (u) => {
        u.search = "";
      }),
    ]) {
      expect(await codeOf(await put(url, "abc"))).toEqual([401, "unauthorized"]);
    }
    expect(await problemOf(complete(image.id))).toBe("conflict");
    expect(await problemOf(complete(other.id))).toBe("conflict");
  });

  it("works only for its own method and time", async () => {
    const { upload } = await create(3);
    expect(await codeOf(await fetch(baseUrl + upload.url))).toEqual([401, "unauthorized"]);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(Date.now() + 11 * 60_000) });
    expect(await codeOf(await put(upload.url, "abc"))).toEqual([401, "unauthorized"]);
  });

  it("never leads out of the storage folder", async () => {
    const name = `vie-outside-${randomUUID()}.txt`;
    const outside = join(options.IMAGE_STORAGE_DIR, "..", name);
    await writeFile(outside, "secret");
    const linkTo = (key: string): string =>
      app.get(FileStorage).createDownloadUrl({ key, expiresInSeconds: 60 });
    const { search } = new URL(linkTo("copies/a.jpg"), baseUrl);
    try {
      for (const path of [
        `/files/../${name}${search}`,
        `/files/%2e%2e/${name}${search}`,
        // Even with a correct signature.
        linkTo(`../${name}`),
        linkTo(outside),
      ]) {
        // fetch() removes the dots before it sends the request, so use the plain HTTP client.
        const [status, body] = await new Promise<[number | undefined, string]>(
          (resolve, reject) => {
            httpRequest(baseUrl, { path }, (response) => {
              text(response).then((body) => {
                resolve([response.statusCode, body]);
              }, reject);
            })
              .on("error", reject)
              .end();
          },
        );
        expect(status).toBeGreaterThanOrEqual(400);
        expect(body).not.toContain("secret");
      }
    } finally {
      await rm(outside);
    }
  });

  it("answers 404 when the file does not exist", async () => {
    const url = app.get(FileStorage).createDownloadUrl({
      key: `copies/${organizationId}/none/display.jpg`,
      expiresInSeconds: 60,
    });
    expect(await codeOf(await fetch(baseUrl + url))).toEqual([404, "not_found"]);
  });
});

describe("an upload", () => {
  it("can be sent again until it is complete, and never after that", async () => {
    const { image, upload } = await create(10);
    expect((await put(upload.url, "first")).status).toBe(204);
    expect((await put(upload.url, "second")).status).toBe(204);
    await complete(image.id);
    expect(await codeOf(await put(upload.url, "third"))).toEqual([409, "conflict"]);
    const path = join(options.IMAGE_STORAGE_DIR, "originals", organizationId, image.id);
    expect(await readFile(path, "utf8")).toBe("second");
  });

  it("is not kept if another request completes it halfway", async () => {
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
    const late = fetch(baseUrl + upload.url, { method: "PUT", body, duplex: "half" });
    await vi.waitFor(async () => {
      expect(await temporaryFiles()).toHaveLength(1);
    });
    await complete(image.id);
    sendRest();
    expect(await codeOf(await late)).toEqual([409, "conflict"]);
    const path = join(options.IMAGE_STORAGE_DIR, "originals", organizationId, image.id);
    expect(await readFile(path, "utf8")).toBe("first");
    expect(await temporaryFiles()).toEqual([]);
  });

  it("stops when it is larger than announced", async () => {
    const { image, upload } = await create(1_000_000);
    expect(await codeOf(await put(upload.url, Buffer.alloc(3_000_000)))).toEqual([
      413,
      "payload_too_large",
    ]);
    expect(await temporaryFiles()).toEqual([]);
    expect(await problemOf(complete(image.id))).toBe("conflict");
    // The exact size is allowed, with any content type.
    const response = await fetch(baseUrl + upload.url, {
      method: "PUT",
      body: Buffer.alloc(1_000_000),
      headers: { "content-type": "application/json" },
    });
    expect(response.status).toBe(204);
  });

  it("cannot be announced larger than 20 MB", async () => {
    expect(await problemOf(create(20 * 1024 * 1024 + 1))).toBe("invalid_request");
  });

  it("leaves nothing behind when it stops halfway", async () => {
    const { image, upload } = await create(1_000_000);
    const { hostname, port } = new URL(baseUrl);
    const request = httpRequest({
      hostname,
      port,
      path: upload.url,
      method: "PUT",
      headers: { "content-length": 1_000_000 },
    });
    request.on("error", () => undefined);
    request.write(Buffer.alloc(200_000));
    await vi.waitFor(async () => {
      const [name = "none"] = await temporaryFiles();
      const { size } = await stat(join(options.IMAGE_STORAGE_DIR, "temporary", name));
      expect(size).toBeGreaterThan(0);
    });
    request.destroy();
    await vi.waitFor(async () => {
      expect(await temporaryFiles()).toEqual([]);
    });
    expect(await problemOf(complete(image.id))).toBe("conflict");
  });
});

describe("a deleted photo", () => {
  it("is gone with all its files and links", async () => {
    await startWorker();
    const id = await upload(await drawPhoto(200, 100).jpeg().toBuffer());
    const { display_url } = await waitUntilDone(id);
    expect(await filesOf(id)).toHaveLength(4);

    expect(await problemOf(deletePhoto(id, randomUUID()))).toBe("not_found");
    expect(await filesOf(id)).toHaveLength(4);

    await deletePhoto(id);
    expect(await filesOf(id)).toEqual([]);
    expect(await problemOf(get(id))).toBe("not_found");
    expect((await fetch(`${baseUrl}${display_url}`)).status).toBe(404);
    expect(await problemOf(deletePhoto(id))).toBe("not_found");
  }, 20_000);

  it("leaves no copies when it is deleted while a job works on it", async () => {
    const file = await drawPhoto(200, 100).jpeg().toBuffer();
    const id = await upload(file);
    const read = vi.spyOn(LocalFileStorage.prototype, "read").mockImplementation(async () => {
      await deletePhoto(id).catch(() => undefined);
      return Readable.from([file]);
    });
    try {
      const processImage = (await startWorker()).get(ProcessImage, { strict: false });
      await processImage.run({ imageId: id, organizationId, requestId: "test-1" });
      expect(read).toHaveBeenCalled();
    } finally {
      read.mockRestore();
    }
    expect(await filesOf(id)).toEqual([]);
    expect(await messagesAbout(id)).toEqual([]);
  }, 20_000);

  it("does not come back through its upload link", async () => {
    const { image, upload } = await create(10);
    await put(upload.url, "first");
    await deletePhoto(image.id);
    expect(await codeOf(await put(upload.url, "second"))).toEqual([409, "conflict"]);
    expect(await filesOf(image.id)).toEqual([]);
  });
});

describe("the regular cleaning", () => {
  it("deletes only old photos without a file, photos past their time, and old temporary files", async () => {
    const { client } = app.get(Database);
    const change = (id: string, sql: string): Promise<number> =>
      client.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.organization_id', ${organizationId}, true)`;
        return tx.$executeRawUnsafe(`UPDATE images SET ${sql} WHERE id = $1::uuid`, id);
      });
    const [abandoned, justCreated, expired, kept] = await Promise.all([
      create(10).then(({ image }) => image.id),
      create(10).then(({ image }) => image.id),
      upload(Buffer.from("expired")),
      upload(Buffer.from("kept")),
    ]);
    await change(abandoned, "created_at = now() - interval '25 hours'");
    await change(expired, "delete_after = now() - interval '1 minute'");
    await change(kept, "created_at = now() - interval '25 hours'");
    const temporary = join(options.IMAGE_STORAGE_DIR, "temporary");
    await writeFile(join(temporary, "old"), "");
    await utimes(join(temporary, "old"), 0, 0);
    await writeFile(join(temporary, "new"), "");

    const cleaning = (await startWorker()).get(DeleteLeftOvers, { strict: false });
    await Promise.all([cleaning.run(), cleaning.run()]);

    const missing = await Promise.all(
      [abandoned, justCreated, expired, kept].map((id) =>
        get(id).then(
          () => false,
          () => true,
        ),
      ),
    );
    expect(missing).toEqual([true, false, true, false]);
    expect(await temporaryFiles()).toEqual(["new"]);
    await rm(join(temporary, "new"));
  });
});

describe("health", () => {
  it("is ready only with the database", async () => {
    expect((await fetch(`${baseUrl}/health/live`)).status).toBe(200);
    expect((await fetch(`${baseUrl}/health/ready`)).status).toBe(200);
    const other = await createApp({
      ...options,
      IMAGE_DATABASE_URL: "postgresql://nobody@127.0.0.1:1/none",
    });
    await other.listen(0, "127.0.0.1");
    try {
      const url = await other.getUrl();
      expect((await fetch(`${url}/health/live`)).status).toBe(200);
      expect((await fetch(`${url}/health/ready`)).status).toBe(503);
    } finally {
      await other.close();
    }
  });
});
