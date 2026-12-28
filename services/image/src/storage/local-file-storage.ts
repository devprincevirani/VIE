import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, readdir, rename, rm, stat } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import type { Readable } from "node:stream";
import { FileStorage, type Upload } from "./file-storage.js";
import { limitSize } from "./limit-size.js";

function ignoreMissing(error: unknown): null {
  if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
  throw error;
}

/** Keeps files in a folder on this computer. */
export class LocalFileStorage extends FileStorage {
  readonly #folder: string;
  readonly #temporaryFolder: string;

  constructor(folder: string, linkSecret: string) {
    super(linkSecret);
    this.#folder = resolve(folder);
    this.#temporaryFolder = join(this.#folder, "temporary");
  }

  /** Writes to a temporary file first, which then gets its real name. */
  async saveUpload({ key, content, maxBytes, keep }: Upload): Promise<void> {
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

  protected async getSize(key: string): Promise<number | null> {
    const file = await stat(this.#path(key)).catch(ignoreMissing);
    return file && file.size;
  }

  async delete(key: string): Promise<void> {
    await rm(this.#path(key), { force: true });
  }

  async deleteInterruptedUploads(olderThanMs: number): Promise<void> {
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
    for await (const chunk of limitSize(content, maxBytes)) await file.appendFile(chunk);
    await file.sync();
  } finally {
    await file.close();
  }
}
