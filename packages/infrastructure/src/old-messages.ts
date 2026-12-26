import type { Transaction, TransactionClient } from "./database.js";

/**
 * Deletes messages a week after they were sent, and the notes about received messages after 30
 * days. A receiver tries for about a day, so a note is never needed that long. One run deletes at
 * most 10,000 of each and stays short. The next run deletes the rest.
 */
export async function deleteOldMessages<Tx extends Transaction>(
  client: TransactionClient<Tx>,
): Promise<void> {
  await client.$transaction(
    (tx) => tx.$executeRaw`
      DELETE FROM outbox_messages WHERE id IN (
        SELECT id FROM outbox_messages WHERE sent_at < now() - interval '7 days'
        LIMIT 10000 FOR UPDATE SKIP LOCKED)`,
  );
  await client.$transaction(
    (tx) => tx.$executeRaw`
      DELETE FROM processed_messages WHERE id IN (
        SELECT id FROM processed_messages WHERE processed_at < now() - interval '30 days'
        LIMIT 10000 FOR UPDATE SKIP LOCKED)`,
  );
}
