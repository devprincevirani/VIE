import type { Server } from "node:http";
import { type BeforeApplicationShutdown, Injectable } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";

/** Docker stops a service by force after 10 seconds, and closing the database can take 5. */
const LIMIT_MS = 5_000;

/**
 * Gives current requests time to finish, then closes every connection. Without a limit, one client
 * that never finishes its request keeps the service from stopping.
 */
@Injectable()
export class ShutdownLimit implements BeforeApplicationShutdown {
  constructor(private readonly host: HttpAdapterHost) {}

  beforeApplicationShutdown(): void {
    const server = this.host.httpAdapter.getHttpServer() as Server;
    setTimeout(() => {
      server.closeAllConnections();
    }, LIMIT_MS).unref();
  }
}
