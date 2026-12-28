/** What this package needs from a Prisma transaction. Each service has its own Prisma client. */
export interface Transaction {
  $executeRaw(query: TemplateStringsArray, ...values: unknown[]): Promise<number>;
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
}

export interface TransactionClient<Tx extends Transaction> {
  $transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
}

/** Runs work in one transaction that can only see and change rows of this organization. */
export function inOrganization<Tx extends Transaction, T>(
  client: TransactionClient<Tx>,
  organizationId: string,
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  return client.$transaction(async (tx) => {
    await setOrganization(tx, organizationId);
    return work(tx);
  });
}

export async function setOrganization(tx: Transaction, organizationId: string): Promise<void> {
  await tx.$executeRaw`SELECT set_config('app.organization_id', ${organizationId}, true)`;
}
