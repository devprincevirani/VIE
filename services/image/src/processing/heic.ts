import { crc32, deflateSync } from "node:zlib";
import { MAX_IMAGE_PIXELS } from "@vie/contracts";
import sharp from "sharp";
import { PhotoRejected } from "./photo-rejected.js";

interface Pixels {
  data: Buffer;
  width: number;
  height: number;
  colorProfile: Buffer | null;
}

/**
 * Sharp cannot open HEIC, because of the patents on its compression. This gives Sharp a PNG that is
 * upright and at most `longestSide` long, and the size of the original.
 */
export async function convertHeic(
  file: Buffer,
  longestSide: number,
): Promise<{ input: Buffer; width: number; height: number }> {
  const { data, width, height, colorProfile } = await decode(file);
  const png = await sharp(data, { raw: { width, height, channels: 4 } })
    .resize({ width: longestSide, height: longestSide, fit: "inside", withoutEnlargement: true })
    .png({ compressionLevel: 1 })
    .toBuffer();
  return { input: colorProfile ? addColorProfile(png, colorProfile) : png, width, height };
}

/** libheif already applies the rotation that is saved in the file. */
async function decode(file: Buffer): Promise<Pixels> {
  // Loaded for the first HEIC photo, because it takes time and memory.
  const { default: heif } = await import("libheif-js/wasm-bundle.js");
  const context = heif.heif_context_alloc();
  try {
    heif.heif_context_read_from_memory(context, file);
    const photo = heif.heif_js_context_get_primary_image_handle(context);
    if (!photo || photo.code !== undefined) throw new PhotoRejected("damaged");
    try {
      const width = heif.heif_image_handle_get_width(photo);
      const height = heif.heif_image_handle_get_height(photo);
      if (width * height > MAX_IMAGE_PIXELS) throw new PhotoRejected("too_many_pixels");

      const decoded = heif.heif_js_decode_image2(
        photo,
        heif.heif_colorspace.heif_colorspace_RGB,
        heif.heif_chroma.heif_chroma_interleaved_RGBA,
      );
      if (!decoded || decoded.code !== undefined) throw new PhotoRejected("damaged");
      try {
        const [{ stride, data: source, ...size }] = decoded.channels;
        // Copied out of the library's memory, which the next photo uses again.
        const data = Buffer.allocUnsafe(size.width * size.height * 4);
        for (let row = 0; row < size.height; row++) {
          const start = row * stride;
          data.set(source.subarray(start, start + size.width * 4), row * size.width * 4);
        }
        return { data, ...size, colorProfile: readColorProfile(photo.$$.ptr) };
      } finally {
        heif.heif_image_release(decoded.image);
      }
    } finally {
      heif.heif_image_handle_release(photo);
    }
  } finally {
    heif.heif_context_free(context);
  }

  function readColorProfile(photo: number): Buffer | null {
    const size = heif._heif_image_handle_get_raw_color_profile_size(photo);
    if (size === 0) return null;
    const output = heif._malloc(size);
    // libheif writes its error object here: two numbers and a pointer.
    const error = heif._malloc(12);
    heif._heif_image_handle_get_raw_color_profile(error, photo, output);
    const profile = Buffer.from(heif.HEAPU8.slice(output, output + size));
    heif._free(output);
    heif._free(error);
    return profile;
  }
}

/**
 * Photos from an iPhone use more colors than sRGB. Sharp converts them only if the profile is inside
 * the file, and it cannot add a profile to raw pixels.
 */
function addColorProfile(png: Buffer, profile: Buffer): Buffer {
  const content = Buffer.concat([Buffer.from("iCCPphoto\0\0", "latin1"), deflateSync(profile)]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(content.length - 4);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(content));
  // The signature and the header of a PNG always take 33 bytes.
  return Buffer.concat([png.subarray(0, 33), length, content, checksum, png.subarray(33)]);
}
