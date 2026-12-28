import type { OnApplicationShutdown } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { inOrganization, timeLimit } from "@vie/infrastructure";
import { type Prisma, PrismaClient } from "../generated/prisma/client.js";

export type Tx = Prisma.TransactionClient;

/**
 * Prisma remembers its last 100 queries with all values, for its error reports. When photos are
 * saved in the database, that is more than 100 MB of memory. So this forgets the values.
 */
export class ForgetfulPg extends PrismaPg {
  override async connect(): ReturnType<PrismaPg["connect"]> {
    const adapter = await super.connect();
    const queryRaw = adapter.queryRaw.bind(adapter);
    adapter.queryRaw = async (query) => {
      try {
        return await queryRaw(query);
      } finally {
        query.args = [];
      }
    };
    return adapter;
  }
}

/** Connects on first use, so the service can start while PostgreSQL is down. */
export class Database implements OnApplicationShutdown {
  readonly client: PrismaClient;

  constructor(url: string, poolSize = 10) {
    this.client = new PrismaClient({
      adapter: new ForgetfulPg({
        connectionString: url,
        max: poolSize,
        connectionTimeoutMillis: timeLimit(1_500),
        // Also drops a connection that has gone silent, so it cannot block the pool.
        query_timeout: timeLimit(5_000),
      }),
      transactionOptions: { maxWait: timeLimit(2_000) },
      errorFormat: "minimal",
    });
  }

  /** Runs work in one transaction that can only see and change rows of this organization. */
  asOrganization<T>(organizationId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
    return inOrganization<Tx, T>(this.client, organizationId, work);
  }

  async ping(): Promise<void> {
    await this.client.$queryRaw`SELECT 1`;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.$disconnect();
  }
}
