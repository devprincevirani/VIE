import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Redis } from "ioredis";
import sharp, { type Sharp } from "sharp";
import type { AppOptions } from "./app.module.js";
import { testSettings } from "./test-settings.js";

export interface TestOptions extends AppOptions {
  IMAGE_STORAGE_DIR: string;
}

/** Its own folder and queues, so a test never touches the running service. */
export async function createTestOptions(): Promise<TestOptions> {
  return {
    LOG_LEVEL: "silent",
    IMAGE_DATABASE_URL: testSettings.IMAGE_TEST_DATABASE_URL,
    IMAGE_DATABASE_POOL_SIZE: 5,
    REDIS_URL: testSettings.REDIS_URL,
    IMAGE_STORAGE: "disk",
    IMAGE_STORAGE_DIR: await mkdtemp(join(tmpdir(), "vie-image-test-")),
    IMAGE_LINK_SECRET: randomBytes(32).toString("base64url"),
    INTERNAL_AUTH_SECRET: randomBytes(32).toString("base64url"),
    queuePrefix: `vie-test-${randomUUID()}`,
  };
}

/** Removes the files and queues that the tests made. */
export async function cleanUp({
  IMAGE_STORAGE_DIR,
  REDIS_URL,
  queuePrefix,
}: TestOptions): Promise<void> {
  await rm(IMAGE_STORAGE_DIR, { recursive: true });
  const redis = new Redis(REDIS_URL);
  const keys = await redis.keys(`${queuePrefix}:*`);
  if (keys.length > 0) await redis.del(keys);
  await redis.quit();
}

/** A green picture with a red rectangle in its top left corner. */
export function drawPhoto(width: number, height: number): Sharp {
  const corner = { width: Math.round(width / 4), height: Math.round(height / 4) };
  return sharp({ create: { width, height, channels: 3, background: "#00a000" } }).composite([
    { input: { create: { ...corner, channels: 3, background: "#ff0000" } }, left: 0, top: 0 },
  ]);
}

export type Corner = "top left" | "top right" | "bottom left" | "bottom right";

/** The color a few pixels inside a corner, as [red, green, blue]. */
export async function colorAt(photo: Buffer, corner: Corner): Promise<number[]> {
  const { data, info } = await sharp(photo).raw().toBuffer({ resolveWithObject: true });
  const x = corner.endsWith("left") ? 5 : info.width - 6;
  const y = corner.startsWith("top") ? 5 : info.height - 6;
  const start = (y * info.width + x) * info.channels;
  return [...data.subarray(start, start + 3)];
}

/** Compression changes a color a little. */
export const isRed = ([red = 0, green = 0, blue = 0]: number[]): boolean =>
  red > 245 && green < 15 && blue < 15;
