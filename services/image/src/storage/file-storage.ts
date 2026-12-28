import type { Readable } from "node:stream";
import { createFileLink, type FileLink, readFileLink } from "./file-links.js";

export interface UploadTarget {
  url: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresAt: Date;
}

export interface Upload {
  key: string;
  content: Readable;
  maxBytes: number;
  /** Decides if the file gets its key: it calls `save`, or throws. */
  keep: (save: () => Promise<void>) => Promise<void>;
}

const inSeconds = (seconds: number): number => Math.round(Date.now() / 1000 + seconds);

/**
 * Where photos and their copies are kept. Only the Image service uses it, and it answers the links
 * itself. It is an abstract class, because Nest cannot inject an interface.
 */
export abstract class FileStorage {
  readonly #linkSecret: string;

  constructor(linkSecret: string) {
    this.#linkSecret = linkSecret;
  }

  createUploadTarget({
    key,
    maxBytes,
    expiresInSeconds,
  }: {
    key: string;
    maxBytes: number;
    expiresInSeconds: number;
  }): UploadTarget {
    const expiresAt = inSeconds(expiresInSeconds);
    return {
      url: createFileLink(this.#linkSecret, { method: "PUT", key, expiresAt, maxBytes }),
      method: "PUT",
      headers: { "content-type": "application/octet-stream" },
      expiresAt: new Date(expiresAt * 1000),
    };
  }

  createDownloadUrl({ key, expiresInSeconds }: { key: string; expiresInSeconds: number }): string {
    const expiresAt = inSeconds(expiresInSeconds);
    return createFileLink(this.#linkSecret, { method: "GET", key, expiresAt, maxBytes: null });
  }

  /** For the address that answers the links. Returns null if the link is not valid. */
  readLink(method: FileLink["method"], url: string): FileLink | null {
    return readFileLink(this.#linkSecret, method, url);
  }

  write({ key, content }: { key: string; content: Readable }): Promise<void> {
    return this.saveUpload({ key, content, maxBytes: Infinity, keep: (save) => save() });
  }

  /**
   * A file under its key is always complete, and replaces the file that was there. Throws
   * FileTooLargeError if there is more than `maxBytes`. After any error nothing is left.
   */
  abstract saveUpload(upload: Upload): Promise<void>;

  abstract read(key: string): Promise<Readable>;

  /** null when there is no such file. */
  async getInfo(key: string): Promise<{ sizeBytes: number; contentType: string } | null> {
    const sizeBytes = await this.getSize(key);
    if (sizeBytes === null) return null;
    // Every copy is a JPEG. An original has no known type, and never gets a download link.
    const contentType = key.endsWith(".jpg") ? "image/jpeg" : "application/octet-stream";
    return { sizeBytes, contentType };
  }

  protected abstract getSize(key: string): Promise<number | null>;

  /** No error when there is no such file. */
  abstract delete(key: string): Promise<void>;

  /** A process that is killed during an upload leaves the part that it had behind. */
  abstract deleteInterruptedUploads(olderThanMs: number): Promise<void>;
}
