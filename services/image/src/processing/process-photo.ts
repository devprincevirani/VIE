import { availableParallelism } from "node:os";
import { MAX_IMAGE_PIXELS } from "@vie/contracts";
import sharp, { type ResizeOptions } from "sharp";
import { detectFormat, type PhotoFormat } from "./detect-format.js";
import { convertHeic } from "./heic.js";
import { checkSize, PhotoRejected } from "./photo-rejected.js";

export { PhotoRejected };

// One photo is processed at a time, with at most four threads. A small server gets fewer, so that it
// can also answer questions meanwhile.
sharp.concurrency(Math.min(4, availableParallelism()));
// Every photo is different, so a cache only takes memory.
sharp.cache(false);

/** Longest side of each copy. */
const LONGEST_SIDES = { model: 1024, display: 2048, thumbnail: 400 };
type CopyKind = keyof typeof LONGEST_SIDES;
const COPY_KINDS = Object.keys(LONGEST_SIDES) as CopyKind[];

export interface Photo {
  contentType: PhotoFormat;
  /** Size of the upright original. */
  width: number;
  height: number;
  copies: { kind: CopyKind; data: Buffer; width: number; height: number }[];
}

/**
 * Checks a photo and makes its copies: upright, sRGB, JPEG, and without hidden details such as the
 * location. Throws PhotoRejected if the photo cannot be used.
 */
export async function processPhoto(file: Buffer): Promise<Photo> {
  const contentType = detectFormat(file);
  if (!contentType) throw new PhotoRejected("unsupported_format");
  try {
    const { input, width, height } =
      contentType === "image/heic"
        ? await convertHeic(file, LONGEST_SIDES.display)
        : { input: file, ...(await readSize(file)) };

    // The large photo is opened once. Raw pixels have no place for hidden details.
    const { data, info } = await sharp(input, {
      failOn: "error",
      limitInputPixels: MAX_IMAGE_PIXELS,
      autoOrient: true,
    })
      .resize(within(LONGEST_SIDES.display))
      .flatten({ background: "white" })
      .toColourspace("srgb")
      .raw()
      .toBuffer({ resolveWithObject: true });

    const copies = await Promise.all(
      COPY_KINDS.map(async (kind) => {
        const copy = await sharp(data, { raw: info })
          .resize(within(LONGEST_SIDES[kind]))
          .jpeg({ quality: 85 })
          .toBuffer({ resolveWithObject: true });
        return { kind, data: copy.data, width: copy.info.width, height: copy.info.height };
      }),
    );
    return { contentType, width, height, copies };
  } catch (error) {
    if (error instanceof PhotoRejected) throw error;
    // Nothing here uses the disk or the network, so the file is the reason.
    throw new PhotoRejected("damaged");
  }
}

/** Reads only the start of the file, so a small file cannot claim a huge photo and fill the memory. */
async function readSize(file: Buffer): Promise<{ width: number; height: number }> {
  const { autoOrient } = await sharp(file, { limitInputPixels: false }).metadata();
  const { width, height } = autoOrient;
  checkSize(width, height);
  return { width, height };
}

const within = (longestSide: number): ResizeOptions => ({
  width: longestSide,
  height: longestSide,
  fit: "inside",
  withoutEnlargement: true,
});
