import type { Readable } from "node:stream";

export class FileTooLargeError extends Error {
  override readonly name = "FileTooLargeError";
}

/** Passes on what it reads, and throws as soon as that is more than allowed. */
export async function* limitSize(content: Readable, maxBytes: number): AsyncGenerator<Buffer> {
  let size = 0;
  // Keeps the connection open after an error, so that the answer can still reach the browser.
  const chunks = content.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>;
  for await (const chunk of chunks) {
    size += chunk.length;
    if (size > maxBytes) throw new FileTooLargeError();
    yield chunk;
  }
}
