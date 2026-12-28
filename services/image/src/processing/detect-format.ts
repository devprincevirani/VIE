export type PhotoFormat = "image/jpeg" | "image/png" | "image/webp" | "image/heic";

const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const HEIC_BRANDS = ["heic", "heix", "heim", "heis"];

/** Looks at the first bytes only, because a name and a content type can say anything. */
export function detectFormat(file: Buffer): PhotoFormat | null {
  const text = (start: number, end: number): string => file.toString("latin1", start, end);
  if (text(0, 3) === "\xff\xd8\xff") return "image/jpeg";
  if (file.subarray(0, 8).equals(PNG_START)) return "image/png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (text(4, 8) === "ftyp") {
    // The main brand, then the ones it is compatible with. AVIF uses the same container.
    const brands = text(8, Math.min(file.readUInt32BE(0), 256)).match(/.{4}/gs) ?? [];
    if (brands.some((brand) => HEIC_BRANDS.includes(brand))) return "image/heic";
  }
  return null;
}
