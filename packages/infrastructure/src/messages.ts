import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Logger, type OnApplicationShutdown, type OnModuleInit } from "@nestjs/common";
import {
  type Message,
  type MessageName,
  type MessageOf,
  messageSchema,
  receiverOf,
  type ServiceName,
} from "@vie/contracts";
import { type Job, Queue, UnrecoverableError, type Worker } from "bullmq";
import { setOrganization, type Transaction, type TransactionClient } from "./database.js";
import { deleteOldMessages } from "./old-messages.js";
import { ProblemLog } from "./problem-log.js";
import { SendingConnection, startWorker, stopWorker } from "./redis.js";

const queueName = (receiver: ServiceName): string => `${receiver}-messages`;

/**
 * A receiver tries for about a day, at least once a minute, so a message survives a long problem
 * with its database, and a mistake in a handler can be repaired in time.
 */
const ATTEMPTS = 1_500;
const backoff = (attemptsMade: number): number => Math.min(250 * 2 ** attemptsMade, 60_000);

const CLEANING_INTERVAL_MS = 60 * 60 * 1000;

export interface NewMessage<Name extends MessageName> {
  name: Name;
  organizationId: string;
  requestId: string;
  payload: MessageOf<Name>["payload"];
}

/**
 * Saves a message in the same transaction as the change it reports, so neither can exist without
 * the other. OutboxSender sends it afterwards. Needs the table outbox_messages.
 */
export async function saveMessage<Name extends MessageName>(
  tx: Transaction,
  { name, organizationId, requestId, payload }: NewMessage<Name>,
): Promise<void> {
  const message = messageSchema.parse({
    id: randomUUID(),
    name,
    occurred_at: new Date().toISOString(),
    organization_id: organizationId,
    request_id: requestId,
    payload,
  });
  await tx.$executeRaw`
    INSERT INTO outbox_messages (id, name, message)
    VALUES (${message.id}::uuid, ${name}, ${JSON.stringify(message)}::jsonb)`;
}

export interface OutboxSenderOptions<Tx extends Transaction> {
  client: TransactionClient<Tx>;
  redisUrl: string;
  /** Start of every key in Redis. Tests use their own, so they never touch the running app. */
  prefix?: string | undefined;
  intervalMs?: number | undefined;
  batchSize?: number | undefined;
}

/**
 * Sends saved messages, and deletes old ones once an hour. Several copies can run at once, because
 * each one locks what it sends. Also needs the table processed_messages.
 */
export class OutboxSender<Tx extends Transaction> implements OnModuleInit, OnApplicationShutdown {
  readonly #client: TransactionClient<Tx>;
  readonly #prefix: string;
  readonly #intervalMs: number;
  readonly #batchSize: number;
  readonly #connection: SendingConnection;
  readonly #queues = new Map<ServiceName, Queue>();
  readonly #stopping = new AbortController();
  readonly #problems = new ProblemLog(new Logger("OutboxSender"), "Sending messages");
  #nextCleaning = 0;
  #loop = Promise.resolve();

  constructor({
    client,
    redisUrl,
    prefix = "vie",
    intervalMs = 500,
    batchSize = 100,
  }: OutboxSenderOptions<Tx>) {
    this.#client = client;
    this.#prefix = prefix;
    this.#intervalMs = intervalMs;
    this.#batchSize = batchSize;
    this.#connection = new SendingConnection(redisUrl);
  }

  onModuleInit(): void {
    this.#loop = this.#run();
  }

  async onApplicationShutdown(): Promise<void> {
    this.#stopping.abort();
    await this.#loop;
    await Promise.all([...this.#queues.values()].map((queue) => queue.close()));
    this.#connection.close();
  }

  async #run(): Promise<void> {
    const { signal } = this.#stopping;
    while (!signal.aborted) {
      let sent = 0;
      try {
        sent = await this.sendPending();
        if (Date.now() >= this.#nextCleaning) {
          this.#nextCleaning = Date.now() + CLEANING_INTERVAL_MS;
          await deleteOldMessages(this.#client);
        }
        this.#problems.worked();
      } catch (error) {
        if (!this.#stopping.signal.aborted) this.#problems.failed(error);
      }
      // A full batch means that more may be waiting.
      if (sent < this.#batchSize) {
        await delay(this.#intervalMs, undefined, { signal }).catch(() => undefined);
      }
    }
  }

  /** Sends one batch and returns its size. If Redis fails, the messages stay unsent. */
  async sendPending(): Promise<number> {
    // Before the transaction, so that no transaction stays open while Redis is down.
    await this.#connection.ready();
    return this.#client.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string; message: Message }[]>`
        SELECT id, message FROM outbox_messages WHERE sent_at IS NULL
        ORDER BY created_at, id LIMIT ${this.#batchSize} FOR UPDATE SKIP LOCKED`;
      if (rows.length === 0) return 0;

      const byReceiver = Map.groupBy(rows, ({ message }) => receiverOf(message.name));
      for (const [receiver, messages] of byReceiver) {
        await this.#queue(receiver).addBulk(
          messages.map(({ id, message }) => ({
            name: message.name,
            data: message,
            opts: { jobId: id },
          })),
        );
      }
      await tx.$executeRaw`
        UPDATE outbox_messages SET sent_at = now() WHERE id = ANY(${rows.map(({ id }) => id)}::uuid[])`;
      return rows.length;
    });
  }

  #queue(receiver: ServiceName): Queue {
    let queue = this.#queues.get(receiver);
    if (!queue) {
      queue = new Queue(queueName(receiver), {
        prefix: this.#prefix,
        connection: this.#connection.client,
        // The check runs only once. If the connection broke at that moment, the queue would stay broken.
        skipVersionCheck: true,
        defaultJobOptions: {
          attempts: ATTEMPTS,
          backoff: { type: "custom" },
          stackTraceLimit: 1,
          removeOnComplete: true,
        },
      });
      // sendPending() reports the problem.
      queue.on("error", () => undefined);
      this.#queues.set(receiver, queue);
    }
    return queue;
  }
}

export type MessageHandlers<Tx extends Transaction> = {
  [Name in MessageName]?: (message: MessageOf<Name>, tx: Tx) => Promise<void>;
};

export interface MessageReceiverOptions<Tx extends Transaction> {
  service: ServiceName;
  client: TransactionClient<Tx>;
  redisUrl: string;
  prefix?: string | undefined;
  concurrency?: number | undefined;
  /** How long a process must be silent before another one takes its messages. */
  stalledAfterMs?: number | undefined;
  handlers: MessageHandlers<Tx>;
}

/**
 * Gives each message to its handler. The handler and the note that the message was processed share
 * one transaction, so a message that arrives twice changes the database once. The transaction can
 * only see the message's organization. Needs the table processed_messages.
 */
export class MessageReceiver<Tx extends Transaction>
  implements OnModuleInit, OnApplicationShutdown
{
  readonly #options: MessageReceiverOptions<Tx>;
  readonly #logger = new Logger("MessageReceiver");
  readonly #problems = new ProblemLog(this.#logger, "Receiving messages");
  #worker?: Worker<unknown>;

  constructor(options: MessageReceiverOptions<Tx>) {
    this.#options = options;
  }

  onModuleInit(): void {
    const { service, redisUrl, prefix, concurrency = 5, stalledAfterMs } = this.#options;
    this.#worker = startWorker<unknown>(
      { name: queueName(service), redisUrl, prefix, concurrency, stalledAfterMs, backoff },
      (job) => this.#receive(job),
      this.#problems,
    );
    this.#worker.on("failed", (job, error) => {
      this.#logger.error({ err: error, message_id: job?.id, message: job?.name }, "Message failed");
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await stopWorker(this.#worker);
  }

  async #receive(job: Job<unknown>): Promise<void> {
    const parsed = messageSchema.safeParse(job.data);
    if (!parsed.success) throw new UnrecoverableError(`Message ${job.name} has a wrong format`);
    await this.handle(parsed.data);
  }

  /** Processes one message, unless it was processed before. */
  async handle(message: Message): Promise<void> {
    const handler = this.#options.handlers[message.name] as
      ((message: Message, tx: Tx) => Promise<void>) | undefined;
    if (!handler) throw new UnrecoverableError(`No handler for ${message.name}`);
    await this.#options.client.$transaction(async (tx) => {
      await setOrganization(tx, message.organization_id);
      const added = await tx.$executeRaw`
        INSERT INTO processed_messages (id) VALUES (${message.id}::uuid) ON CONFLICT DO NOTHING`;
      if (added > 0) await handler(message, tx);
    });
  }
}
