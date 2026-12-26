import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Where a key may be sent. It is part of the lock, so a key moved to another address stays shut. */
export interface KeyPlace {
  platform: string;
  endpoint: string | null;
}

/** Locks and opens the keys of platforms. */
export class KeyLock {
  readonly #secret: Buffer;

  constructor(secret: string) {
    this.#secret = Buffer.from(hkdfSync("sha256", secret, "", "vie platform keys", 32));
  }

  lock(key: string, place: KeyPlace): Uint8Array<ArrayBuffer> {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.#secret, iv).setAAD(describe(place));
    const locked = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
    return Uint8Array.from(Buffer.concat([iv, cipher.getAuthTag(), locked]));
  }

  /** null when the secret or the place is another one than before. */
  open(locked: Uint8Array, place: KeyPlace): string | null {
    const bytes = Buffer.from(locked);
    try {
      const decipher = createDecipheriv(ALGORITHM, this.#secret, bytes.subarray(0, IV_BYTES), {
        authTagLength: TAG_BYTES,
      })
        .setAAD(describe(place))
        .setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      const text = decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES));
      return Buffer.concat([text, decipher.final()]).toString("utf8");
    } catch {
      return null;
    }
  }
}

const describe = ({ platform, endpoint }: KeyPlace): Buffer =>
  Buffer.from(JSON.stringify([platform, endpoint]));
