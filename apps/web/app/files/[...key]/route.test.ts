// @vitest-environment node
import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { buffer } from "node:stream/consumers";
import { MAX_IMAGE_BYTES, problemSchema } from "@vie/contracts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, PUT } from "./route";

const LINK = "http://vie/files/originals/a.jpg?expires=1&signature=secret";

let image: Server;
let received: { url?: string; length?: string; cookie?: string; body: Buffer } | null = null;

beforeEach(async () => {
  image = createServer((request, response) => {
    void buffer(request).then((body) => {
      const { "content-length": length, cookie } = request.headers;
      received = {
        body,
        ...(request.url !== undefined && { url: request.url }),
        ...(length !== undefined && { length }),
        ...(cookie !== undefined && { cookie }),
      };
      if (request.method === "PUT") response.writeHead(204).end();
      else response.writeHead(200, { "content-type": "image/jpeg", etag: "x" }).end("photo");
    });
  });
  await new Promise<void>((resolve) => image.listen(0, "127.0.0.1", resolve));
  const { port } = image.address() as AddressInfo;
  vi.stubEnv("IMAGE_ADDRESS", `http://127.0.0.1:${port}`);
});
afterEach(() => {
  image.close();
  vi.unstubAllEnvs();
});

it("passes on the largest photo without a change", async () => {
  const photo = randomBytes(MAX_IMAGE_BYTES);
  const request = new Request(LINK, {
    method: "PUT",
    body: new Blob([photo]).stream(),
    headers: { "content-length": String(photo.length), cookie: "private=1" },
    duplex: "half",
  } as RequestInit);

  expect((await PUT(request)).status).toBe(204);
  expect(received?.url).toBe("/files/originals/a.jpg?expires=1&signature=secret");
  expect(received?.length).toBe(String(photo.length));
  expect(received?.cookie).toBeUndefined();
  expect(received?.body.equals(photo)).toBe(true);
});

it("gives back the photo and its type", async () => {
  const answer = await GET(new Request(LINK));
  expect(answer.headers.get("content-type")).toBe("image/jpeg");
  expect(answer.headers.get("connection")).toBeNull();
  expect(await answer.text()).toBe("photo");
});

it("says that photos are not available, and prints no link, when Image is down", async () => {
  await new Promise((resolve) => image.close(resolve));
  const printed = vi.spyOn(console, "error");
  const answer = await GET(new Request(LINK));
  expect(answer.status).toBe(503);
  expect(problemSchema.parse(await answer.json()).code).toBe("service_unavailable");
  expect(printed).not.toHaveBeenCalled();
});
