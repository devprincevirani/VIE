import { readFile } from "node:fs/promises";
import { crc32, deflateSync } from "node:zlib";
import type { ImageRejectedReason } from "@vie/contracts";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { colorAt, drawPhoto, isRed } from "../test-support.js";
import { type Photo, PhotoRejected, processPhoto } from "./index.js";

const testFile = (name: string): Promise<Buffer> =>
  readFile(new URL(`../../test-files/${name}`, import.meta.url));

function getCopy(photo: Photo, kind: Photo["copies"][number]["kind"]): Photo["copies"][number] {
  const copy = photo.copies.find((each) => each.kind === kind);
  if (!copy) throw new Error(`No ${kind} copy`);
  return copy;
}

const sizes = (photo: Photo): Record<string, number[]> =>
  Object.fromEntries(photo.copies.map(({ kind, width, height }) => [kind, [width, height]]));

async function reasonFor(file: Buffer): Promise<ImageRejectedReason> {
  const error: unknown = await processPhoto(file).then(
    () => null,
    (reason: unknown) => reason,
  );
  if (!(error instanceof PhotoRejected)) throw new Error("The photo was not rejected");
  return error.reason;
}

function pngPart(name: string, data: Buffer): Buffer {
  const content = Buffer.concat([Buffer.from(name, "latin1"), data]);
  const part = Buffer.alloc(content.length + 8);
  part.writeUInt32BE(data.length);
  content.copy(part, 4);
  part.writeUInt32BE(crc32(content), content.length + 4);
  return part;
}

/** A PNG of about 100 bytes that says it is this large. */
function tinyPng(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2], 8);
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    pngPart("IHDR", header),
    pngPart("IDAT", deflateSync(Buffer.alloc(1000))),
    pngPart("IEND", Buffer.alloc(0)),
  ]);
}

describe("a JPEG from a phone", () => {
  it("gives upright copies without the location or other hidden details", async () => {
    // Orientation 6: the phone was turned, so the top left corner belongs at the top right.
    const file = await drawPhoto(3000, 2400)
      .withExif({
        IFD0: { Make: "SecretPhone" },
        IFD3: { GPSLatitudeRef: "N", GPSLatitude: "52/1 22/1 0/1" },
      })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const before = await sharp(file).metadata();
    expect(before.orientation).toBe(6);
    expect(before.exif?.toString("latin1")).toContain("SecretPhone");

    const photo = await processPhoto(file);
    expect(photo).toMatchObject({ contentType: "image/jpeg", width: 2400, height: 3000 });
    expect(sizes(photo)).toEqual({
      model: [819, 1024],
      display: [1638, 2048],
      thumbnail: [320, 400],
    });
    for (const { data } of photo.copies) {
      expect(isRed(await colorAt(data, "top right"))).toBe(true);
      expect(isRed(await colorAt(data, "top left"))).toBe(false);
      const metadata = await sharp(data).metadata();
      expect(metadata).toMatchObject({ format: "jpeg", space: "srgb" });
      for (const hidden of ["exif", "icc", "iptc", "xmp", "orientation"] as const) {
        expect(metadata[hidden]).toBeUndefined();
      }
    }
  });
});

describe("other formats", () => {
  it("puts a transparent PNG on white, and never enlarges a small photo", async () => {
    const file = await sharp({
      create: { width: 300, height: 100, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();
    const photo = await processPhoto(file);
    expect(photo.contentType).toBe("image/png");
    expect(sizes(photo)).toEqual({ model: [300, 100], display: [300, 100], thumbnail: [300, 100] });
    expect(await colorAt(getCopy(photo, "display").data, "top left")).toEqual([255, 255, 255]);
  });

  it("uses the first picture of an animated WebP", async () => {
    const frames = Buffer.concat(
      await Promise.all(
        ["#ff0000", "#0000ff"].map((background) =>
          sharp({ create: { width: 60, height: 40, channels: 3, background } })
            .raw()
            .toBuffer(),
        ),
      ),
    );
    const file = await sharp(frames, {
      raw: { width: 60, height: 80, channels: 3, pageHeight: 40 },
    })
      .webp({ loop: 0, delay: [100, 100], lossless: true })
      .toBuffer();
    expect((await sharp(file).metadata()).pages).toBe(2);

    const photo = await processPhoto(file);
    expect(photo).toMatchObject({ contentType: "image/webp", width: 60, height: 40 });
    expect(isRed(await colorAt(getCopy(photo, "model").data, "bottom right"))).toBe(true);
  });

  it("turns a HEIC upright once", async () => {
    const photo = await processPhoto(await testFile("rotated.heic"));
    expect(photo).toMatchObject({ contentType: "image/heic", width: 240, height: 320 });
    const { data } = getCopy(photo, "display");
    expect(isRed(await colorAt(data, "top right"))).toBe(true);
    expect(isRed(await colorAt(data, "top left"))).toBe(false);
    expect((await sharp(data).metadata()).exif).toBeUndefined();
  });

  it("converts the colors of an iPhone photo to sRGB", async () => {
    // The file saves this red as about 234, 51, 35, because Display P3 has a stronger red.
    const photo = await processPhoto(await testFile("wide-color.heic"));
    expect(photo).toMatchObject({ width: 320, height: 240 });
    expect(isRed(await colorAt(getCopy(photo, "display").data, "top left"))).toBe(true);
  });
});

describe("a file that is not a usable photo", () => {
  it("is not accepted because of its name or its container", async () => {
    expect(await reasonFor(Buffer.from("This is a text file named photo.jpg"))).toBe(
      "unsupported_format",
    );
    const avif = await drawPhoto(64, 64).avif().toBuffer();
    expect(await reasonFor(avif)).toBe("unsupported_format");
    expect(await reasonFor(Buffer.alloc(0))).toBe("unsupported_format");
  });

  it("is damaged when a part is missing", async () => {
    const jpeg = await drawPhoto(800, 600).jpeg().toBuffer();
    expect(await reasonFor(jpeg.subarray(0, jpeg.length / 2))).toBe("damaged");
    expect(await reasonFor(jpeg.subarray(0, 10))).toBe("damaged");
    const heic = await testFile("rotated.heic");
    expect(await reasonFor(heic.subarray(0, heic.length / 2))).toBe("damaged");
    expect(await reasonFor(heic.subarray(0, 40))).toBe("damaged");
  });

  it("is refused before it is opened when it claims more than 50 megapixels", async () => {
    expect(await reasonFor(tinyPng(50_000, 50_000))).toBe("too_many_pixels");
    // Just below the limit, so only the missing pixels are wrong.
    expect(await reasonFor(tinyPng(7_000, 7_000))).toBe("damaged");
  });

  it("is refused when it is extremely long, because that needs far more memory", async () => {
    expect(await reasonFor(tinyPng(9_900_000, 5))).toBe("too_many_pixels");
    expect(await reasonFor(tinyPng(1, 50_000_000))).toBe("too_many_pixels");
    expect(await reasonFor(tinyPng(30_000, 1_600))).toBe("damaged");
  });
});
