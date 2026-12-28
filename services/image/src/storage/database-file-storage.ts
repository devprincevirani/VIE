/* eslint-disable no-restricted-syntax -- These two tables belong to the storage, not to a module. */
import { Readable } from "node:stream";
import type { OnApplicationShutdown } from "@nestjs/common";
import type { Database } from "../infrastructure/database.js";
import { FileStorage, type Upload } from "./file-storage.js";
import { limitSize } from "./limit-size.js";

/** A photo can have 20 MB, and a small server has no memory for several whole ones. */
const PIECE_BYTES = 1024 * 1024;

/**
 * Keeps files in PostgreSQL, for a server that loses its disk at every restart.
 *
 * It needs its own connections. Some callers use a file while they hold a transaction, and if all
 * connections were theirs, they would wait for each other.
 */
export class DatabaseFileStorage extends FileStorage implements OnApplicationShutdown {
  readonly #database: Database;

  constructor(database: Database, linkSecret: string) {
    super(linkSecret);
    this.#database = database;
  }

  /** Saves the pieces of a file without a key first. No transaction is open while they arrive. */
  async saveUpload({ key, content, maxBytes, keep }: Upload): Promise<void> {
    const { storedFile, storedFilePiece } = this.#database.client;
    const { id } = await storedFile.create({ data: {} });
    try {
      let sizeBytes = 0;
      let number = 0;
      for await (const piece of inPieces(limitSize(content, maxBytes))) {
        await storedFilePiece.create({
          data: { fileId: id, number, content: piece },
          select: { number: true },
        });
        sizeBytes += piece.length;
        number += 1;
      }
      await keep(() => this.#setKey(id, key, sizeBytes));
    } catch (error) {
      // If this fails too, the regular cleaning deletes it. The first error says more.
      await storedFile.deleteMany({ where: { id, storageKey: null } }).catch(() => undefined);
      throw error;
    }
  }

  /** Readers see the old file or the new one, and never none. */
  async #setKey(id: string, storageKey: string, sizeBytes: number): Promise<void> {
    const { client } = this.#database;
    await client.$transaction([
      // Two files for the same key come one after the other, so the last one stays.
      client.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${storageKey}, 0))`,
      client.storedFile.deleteMany({ where: { storageKey } }),
      client.storedFile.update({ where: { id }, data: { storageKey, sizeBytes } }),
    ]);
  }

  async read(key: string): Promise<Readable> {
    const file = await this.#database.client.storedFile.findUnique({ where: { storageKey: key } });
    if (!file) throw new Error("There is no such file");
    return Readable.from(this.#readPieces(file));
  }

  /**
   * Each piece is its own query, so a slow browser holds no connection. A new file for the same key
   * has another ID, so pieces of two files never mix.
   */
  async *#readPieces({ id, sizeBytes }: { id: string; sizeBytes: number }): AsyncGenerator<Buffer> {
    let left = sizeBytes;
    for (let number = 0; left > 0; number += 1) {
      // As base64, because Prisma needs more than twice the time for bytes.
      const [row] = await this.#database.client.$queryRaw<{ content: string }[]>`
        SELECT encode(content, 'base64') AS content FROM stored_file_pieces
        WHERE file_id = ${id}::uuid AND number = ${number}`;
      if (!row) throw new Error("The file was replaced or deleted before it was read completely");
      const piece = Buffer.from(row.content, "base64");
      left -= piece.length;
      yield piece;
    }
  }

  protected async getSize(key: string): Promise<number | null> {
    const file = await this.#database.client.storedFile.findUnique({ where: { storageKey: key } });
    return file && file.sizeBytes;
  }

  /** The database deletes the pieces of a file together with its row. */
  async delete(key: string): Promise<void> {
    await this.#database.client.storedFile.deleteMany({ where: { storageKey: key } });
  }

  async deleteInterruptedUploads(olderThanMs: number): Promise<void> {
    await this.#database.client.storedFile.deleteMany({
      where: { storageKey: null, createdAt: { lt: new Date(Date.now() - olderThanMs) } },
    });
  }

  onApplicationShutdown(): Promise<void> {
    return this.#database.onApplicationShutdown();
  }
}

/** Every piece uses the same memory, so the caller must be done with one before it asks for the next. */
async function* inPieces(chunks: AsyncIterable<Buffer>): AsyncGenerator<Buffer<ArrayBuffer>> {
  const piece = Buffer.allocUnsafe(PIECE_BYTES);
  let filled = 0;
  for await (const chunk of chunks) {
    for (let used = 0; used < chunk.length;) {
      const copied = chunk.copy(piece, filled, used);
      used += copied;
      filled += copied;
      if (filled === PIECE_BYTES) {
        yield piece;
        filled = 0;
      }
    }
  }
  if (filled > 0) yield piece.subarray(0, filled);
}
