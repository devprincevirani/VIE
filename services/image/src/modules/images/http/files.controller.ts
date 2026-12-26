import type { IncomingMessage, ServerResponse } from "node:http";
import { pipeline } from "node:stream/promises";
import { Controller, Get, HttpCode, Put, Req, Res } from "@nestjs/common";
import { ProblemException } from "@vie/service-kit";
import { type FileLink, LocalFileStorage } from "../../../storage/index.js";
import { SaveUpload } from "../use-cases/save-upload.js";

/** Answers the signed links. The browser reaches it through the web app, and the AI service directly. */
@Controller("files")
export class FilesController {
  constructor(
    private readonly storage: LocalFileStorage,
    private readonly saveUpload: SaveUpload,
  ) {}

  @Put("*key")
  @HttpCode(204)
  async upload(@Req() request: IncomingMessage): Promise<void> {
    const { key, maxBytes } = this.#readLink("PUT", request);
    try {
      await this.saveUpload.run(key, maxBytes ?? 0, request);
    } catch (error) {
      // The browser left in the middle of the upload, so nobody waits for an answer.
      const hasLeft = request.destroyed && !request.complete;
      if (!hasLeft) throw error;
    }
  }

  @Get("*key")
  async download(@Req() request: IncomingMessage, @Res() response: ServerResponse): Promise<void> {
    const { key, expiresAt } = this.#readLink("GET", request);
    const file = await this.storage.getInfo(key);
    if (!file) throw new ProblemException("not_found", "There is no such file.");
    response.writeHead(200, {
      "content-type": file.contentType,
      "content-length": file.sizeBytes,
      "cache-control": `private, max-age=${Math.floor(expiresAt - Date.now() / 1000)}, immutable`,
      "x-content-type-options": "nosniff",
    });
    try {
      await pipeline(await this.storage.read(key), response);
    } catch (error) {
      // The browser left before it had everything.
      if ((error as NodeJS.ErrnoException).code !== "ERR_STREAM_PREMATURE_CLOSE") throw error;
    }
  }

  #readLink(method: FileLink["method"], request: IncomingMessage): FileLink {
    const link = this.storage.readLink(method, request.url ?? "");
    if (!link) throw new ProblemException("unauthorized", "This link is not valid or has expired.");
    return link;
  }
}
