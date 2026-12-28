import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, readdir, rename, rm, stat } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import type { Readable } from "node:stream";
import { createFileLink, type FileLink, readFileLink } from "./file-links.js";
import type { FileStorage, UploadTarget } from "./file-storage.js";

export class FileTooLargeError extends Error {
  override readonly name = "FileTooLargeError";
}

function ignoreMissing(error: unknown): null {
  if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
  throw error;
}

const inSeconds = (seconds: number): number => Math.round(Date.now() / 1000 + seconds);

/** Keeps files in a folder on this computer. The Image service itself answers the links. */
export class LocalFileStorage implements FileStorage {
  readonly #folder: string;
  readonly #temporaryFolder: string;
  readonly #linkSecret: string;

  constructor(folder: string, linkSecret: string) {
    this.#folder = resolve(folder);
    this.#temporaryFolder = join(this.#folder, "temporary");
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
   * Writes to a temporary file first, so a file under its real name is always complete. `keep`
   * decides if the file gets that name: it calls `save`, or throws.
   */
  async saveUpload({
    key,
    content,
    maxBytes,
    keep,
  }: {
    key: string;
    content: Readable;
    maxBytes: number;
    keep: (save: () => Promise<void>) => Promise<void>;
  }): Promise<void> {
    const path = this.#path(key);
    const temporary = join(this.#temporaryFolder, randomUUID());
    await mkdir(this.#temporaryFolder, { recursive: true });
    try {
      await writeWithLimit(temporary, content, maxBytes);
      await keep(async () => {
        await mkdir(dirname(path), { recursive: true });
        await rename(temporary, path);
      });
    } finally {
      await rm(temporary, { force: true });
    }
  }

  read(key: string): Promise<Readable> {
    return Promise.resolve(createReadStream(this.#path(key)));
  }

  async getInfo(key: string): Promise<{ sizeBytes: number; contentType: string } | null> {
    const file = await stat(this.#path(key)).catch(ignoreMissing);
    if (!file) return null;
    // Every copy is a JPEG. An original has no known type, and never gets a download link.
    const contentType = key.endsWith(".jpg") ? "image/jpeg" : "application/octet-stream";
    return { sizeBytes: file.size, contentType };
  }

  async delete(key: string): Promise<void> {
    await rm(this.#path(key), { force: true });
  }

  /** A process that is killed during an upload leaves its temporary file behind. */
  async deleteOldTemporaryFiles(olderThanMs: number): Promise<void> {
    const names = await readdir(this.#temporaryFolder).catch(ignoreMissing);
    for (const name of names ?? []) {
      const path = join(this.#temporaryFolder, name);
      const file = await stat(path).catch(ignoreMissing);
      if (file && file.mtimeMs < Date.now() - olderThanMs) await rm(path, { force: true });
    }
  }

  #path(key: string): string {
    const path = resolve(this.#folder, key);
    if (!path.startsWith(this.#folder + sep)) throw new Error("A key left the storage folder");
    return path;
  }
}

async function writeWithLimit(path: string, content: Readable, maxBytes: number): Promise<void> {
  const file = await open(path, "wx");
  try {
    let size = 0;
    // Keeps the connection open after an error, so that the answer can still reach the browser.
    const chunks = content.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>;
    for await (const chunk of chunks) {
      size += chunk.length;
      if (size > maxBytes) throw new FileTooLargeError();
      await file.appendFile(chunk);
    }
    await file.sync();
  } finally {
    await file.close();
  }
}
