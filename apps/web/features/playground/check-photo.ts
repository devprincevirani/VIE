import { MAX_IMAGE_BYTES } from "@vie/contracts";

/** The endings are there because some browsers do not know HEIC. */
export const ACCEPTED_FILES =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif";

const PHOTO_TYPES = /^image\/(jpeg|png|webp|heic|heif)$/;
const PHOTO_ENDINGS = /\.(jpe?g|png|webp|heic|heif)$/i;
const HEIC = /^image\/hei[cf]$|\.hei[cf]$/i;

/** Says what is wrong with a file, or null when it can be sent. The Image service checks its content. */
export function findPhotoProblem(file: File): string | null {
  const known = file.type === "" ? PHOTO_ENDINGS.test(file.name) : PHOTO_TYPES.test(file.type);
  if (!known) return `${file.name} is not a JPEG, PNG, WebP or HEIC photo. Choose another file.`;
  if (file.size === 0) return `${file.name} is empty. Choose another file.`;
  if (file.size > MAX_IMAGE_BYTES) {
    return `${file.name} is ${describeSize(file.size)}. The limit is ${describeSize(MAX_IMAGE_BYTES)}. Choose a smaller photo.`;
  }
  return null;
}

export function isHeic(file: File): boolean {
  return HEIC.test(file.type) || HEIC.test(file.name);
}

/** Rounded up, so a file just over the limit never seems to be within it. */
export function describeSize(bytes: number): string {
  const megabytes = bytes / 1024 / 1024;
  if (megabytes < 0.1) return `${Math.ceil(bytes / 1024)} KB`;
  return `${Math.ceil(megabytes * 10) / 10} MB`;
}
