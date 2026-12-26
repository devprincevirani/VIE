import type { Readable } from "node:stream";

export interface UploadTarget {
  url: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresAt: Date;
}

/**
 * Where photos and their copies are kept. Only the Image service uses it. M7 adds a hosted version.
 * It is an abstract class, because Nest cannot inject an interface.
 */
export abstract class FileStorage {
  abstract createUploadTarget(input: {
    key: string;
    maxBytes: number;
    expiresInSeconds: number;
  }): UploadTarget;
  abstract createDownloadUrl(input: { key: string; expiresInSeconds: number }): string;
  abstract write(input: { key: string; content: Readable }): Promise<void>;
  abstract read(key: string): Promise<Readable>;
  /** null when there is no such file. */
  abstract getInfo(key: string): Promise<{ sizeBytes: number; contentType: string } | null>;
  /** No error when there is no such file. */
  abstract delete(key: string): Promise<void>;
}
