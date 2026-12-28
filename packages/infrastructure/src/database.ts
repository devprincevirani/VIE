import { timeLimit } from "./time-limits.js";

/** What this package needs from a Prisma transaction. Each service has its own Prisma client. */
export interface Transaction {
  $executeRaw(query: TemplateStringsArray, ...values: unknown[]): Promise<number>;
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
}

export interface TransactionClient<Tx extends Transaction> {
  $transaction<T>(
    work: (tx: Tx) => Promise<T>,
    options?: { maxWait: number; timeout: number },
  ): Promise<T>;
}

/**
 * A local AI can use the whole computer, and then a few quick queries take seconds. When the time is
 * over, the queries that are left run outside the transaction and find no rows of the organization.
 */
const TRANSACTION_TIMEOUT_MS = 20_000;
/** For a free connection. */
const MAX_WAIT_MS = timeLimit(2_000);

/** Runs work in one transaction that can only see and change rows of this organization. */
export function inOrganization<Tx extends Transaction, T>(
  client: TransactionClient<Tx>,
  organizationId: string,
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  return client.$transaction(
    async (tx) => {
      await setOrganization(tx, organizationId);
      return work(tx);
    },
    { maxWait: MAX_WAIT_MS, timeout: TRANSACTION_TIMEOUT_MS },
  );
}

export async function setOrganization(tx: Transaction, organizationId: string): Promise<void> {
  await tx.$executeRaw`SELECT set_config('app.organization_id', ${organizationId}, true)`;
}
