import { Logger, type OnApplicationShutdown } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { inOrganization, timeLimit } from "@vie/infrastructure";
import { ProblemException } from "@vie/service-kit";
import { type Prisma, PrismaClient } from "../generated/prisma/client.js";

export type DatabaseTransaction = Prisma.TransactionClient;

/** Connects on first use, so Core can start while PostgreSQL is down. */
export class Database implements OnApplicationShutdown {
  readonly client: PrismaClient;
  readonly #logger = new Logger(Database.name);

  constructor(url: string, poolSize = 10) {
    this.client = new PrismaClient({
      adapter: new PrismaPg({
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
  async asOrganization<T>(
    organizationId: string,
    work: (tx: DatabaseTransaction) => Promise<T>,
  ): Promise<T> {
    const transaction = { hasStarted: false };
    try {
      return await inOrganization(this.client, organizationId, (tx: DatabaseTransaction) => {
        transaction.hasStarted = true;
        return work(tx);
      });
    } catch (error) {
      if (transaction.hasStarted) throw error;
      // The database is down, or all connections are busy. Nothing was changed.
      this.#logger.warn({ err: error }, "The database did not start a transaction");
      throw new ProblemException("service_unavailable");
    }
  }

  async ping(): Promise<void> {
    await this.client.$queryRaw`SELECT 1`;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.$disconnect();
  }
}
