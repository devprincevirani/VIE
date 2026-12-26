import type { OnApplicationShutdown } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

/** Connects on first use, so Core can start while PostgreSQL is down. */
export class Database implements OnApplicationShutdown {
  readonly client: PrismaClient;

  constructor(url: string) {
    this.client = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: url,
        connectionTimeoutMillis: 1_500,
        // Also drops a connection that has gone silent, so it cannot block the pool.
        query_timeout: 10_000,
      }),
      errorFormat: "minimal",
    });
  }

  async ping(): Promise<void> {
    await this.client.$queryRaw`SELECT 1`;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.$disconnect();
  }
}
