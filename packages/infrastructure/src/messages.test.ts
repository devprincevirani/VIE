import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { type Message, messageSchema } from "@vie/contracts";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Transaction, TransactionClient } from "./database.js";
import {
  type MessageHandlers,
  MessageReceiver,
  type NewMessage,
  OutboxSender,
  saveMessage,
} from "./messages.js";
import {
  collectLogs,
  createPrefix,
  createRedisProxy,
  readEvents,
  removeKeys,
  TestDatabase,
  testSettings,
} from "./test-support.js";

vi.setConfig({ testTimeout: 15_000 });
const patient = { timeout: 4_000 };
const organizationId = "0199a000-0000-7000-8000-000000000001";
const redis = new Redis(testSettings.REDIS_URL);
const database = new TestDatabase();
const logs = collectLogs();
const running: { onApplicationShutdown(): Promise<void> }[] = [];
let prefix: string;

beforeAll(() => database.create());
afterAll(async () => {
  await database.drop();
  redis.disconnect();
});

beforeEach(() => {
  prefix = createPrefix();
  logs.length = 0;
});
afterEach(async () => {
  await Promise.all(running.splice(0).map((each) => each.onApplicationShutdown()));
  await removeKeys(redis, prefix);
  await database.query("TRUNCATE outbox_messages, processed_messages, changes");
});

const imageReady = (): NewMessage<"core.image-ready.v1"> => ({
  name: "core.image-ready.v1",
  organizationId,
  requestId: "test",
  payload: { image_id: randomUUID(), width: 800, height: 600 },
});

const save = (count = 1): Promise<void> =>
  database.$transaction(async (tx) => {
    for (let index = 0; index < count; index++) await saveMessage(tx, imageReady());
  });

async function countUnsent(): Promise<number> {
  const [row] = await database.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM outbox_messages WHERE sent_at IS NULL",
  );
  return row?.count ?? 0;
}

function createSender({
  client = database,
  redisUrl = testSettings.REDIS_URL,
}: { client?: TransactionClient<Transaction>; redisUrl?: string } = {}): OutboxSender<Transaction> {
  const sender = new OutboxSender({ client, redisUrl, prefix, intervalMs: 50 });
  running.push(sender);
  return sender;
}

describe("saveMessage", () => {
  it("saves a message in the format that the receiver checks", async () => {
    const message = imageReady();
    await database.$transaction((tx) => saveMessage(tx, message));

    const [row] = await database.query<{ id: string; name: string; message: unknown }>(
      "SELECT * FROM outbox_messages",
    );
    const saved = messageSchema.parse(row?.message);
    expect(saved).toMatchObject({
      id: row?.id,
      name: row?.name,
      organization_id: organizationId,
      request_id: "test",
      payload: message.payload,
    });
  });

  it("disappears with the change it reports", async () => {
    const failing = database.$transaction(async (tx) => {
      await saveMessage(tx, imageReady());
      throw new Error("The change failed");
    });
    await expect(failing).rejects.toThrow("The change failed");
    await expect(countUnsent()).resolves.toBe(0);
  });

  it("refuses a payload with a wrong format", async () => {
    const message = imageReady();
    message.payload.width = -1;
    await expect(database.$transaction((tx) => saveMessage(tx, message))).rejects.toThrow(/width/);
    await expect(countUnsent()).resolves.toBe(0);
  });
});

describe("OutboxSender", () => {
  const readCoreEvents = () => readEvents(redis, prefix, "core-messages");

  it("sends each message once while two senders run", async () => {
    await save(200);
    createSender().onModuleInit();
    createSender().onModuleInit();

    await vi.waitFor(() => expect(countUnsent()).resolves.toBe(0), patient);
    const events = await readCoreEvents();
    expect(events.filter((event) => event === "added")).toHaveLength(200);
    expect(events).not.toContain("duplicated");
    // Both started before their connection was ready, which is not a problem to report.
    expect(logs).toEqual([]);
  });

  it("deletes old messages, but never one that was not sent", async () => {
    const id = (number: number): string => `00000000-0000-7000-8000-00000000000${number}`;
    await database.query(`
      INSERT INTO outbox_messages (id, name, message, created_at, sent_at) VALUES
        ('${id(1)}', 'x', '{}', now() - interval '9 days', now() - interval '8 days'),
        ('${id(2)}', 'x', '{}', now() - interval '9 days', now() - interval '6 days');
      INSERT INTO processed_messages (id, processed_at) VALUES
        ('${id(3)}', now() - interval '31 days'), ('${id(4)}', now() - interval '29 days');`);
    await save();
    await database.query(
      "UPDATE outbox_messages SET created_at = now() - interval '1 year' WHERE sent_at IS NULL",
    );
    createSender().onModuleInit();
    await vi.waitFor(async () => {
      expect(await database.query("SELECT id FROM processed_messages")).toEqual([{ id: id(4) }]);
    }, patient);
    expect(await database.query("SELECT id FROM outbox_messages WHERE name = 'x'")).toEqual([
      { id: id(2) },
    ]);
    // The unsent one was sent first, and is kept for a week from now.
    expect(await database.query("SELECT 1 FROM outbox_messages")).toHaveLength(2);
  });

  it("adds no second job when it crashed after sending and before noting it", async () => {
    await save();
    const crashing: TransactionClient<Transaction> = {
      $transaction: (work) =>
        database.$transaction((tx) =>
          work({
            $queryRaw: (query, ...values) => tx.$queryRaw(query, ...values),
            $executeRaw: () => Promise.reject(new Error("The process stopped")),
          }),
        ),
    };
    await expect(createSender({ client: crashing }).sendPending()).rejects.toThrow("stopped");
    await expect(countUnsent()).resolves.toBe(1);

    await expect(createSender().sendPending()).resolves.toBe(1);
    await expect(countUnsent()).resolves.toBe(0);
    await expect(redis.llen(`${prefix}:core-messages:wait`)).resolves.toBe(1);
  });

  it("keeps messages while Redis is down from the start, and sends them when it is back", async () => {
    const proxy = await createRedisProxy();
    await proxy.stop();
    database.slowestMs = 0;
    await save();
    createSender({ redisUrl: proxy.url }).onModuleInit();
    await delay(1_000);
    await expect(countUnsent()).resolves.toBe(1);
    expect(database.slowestMs).toBeLessThan(1_500);

    await proxy.start();
    await vi.waitFor(() => expect(countUnsent()).resolves.toBe(0), patient);
    await vi.waitFor(() => {
      expect(logs.map(({ text }) => text)).toEqual([
        "Sending messages failed. Trying again.",
        "Sending messages works again.",
      ]);
    }, patient);
    await proxy.stop();
  });

  it("keeps messages while Redis does not answer, and never blocks a transaction for long", async () => {
    const proxy = await createRedisProxy();
    createSender({ redisUrl: proxy.url }).onModuleInit();
    await save();
    await vi.waitFor(() => expect(countUnsent()).resolves.toBe(0), patient);

    proxy.freeze();
    database.slowestMs = 0;
    await save();
    await vi.waitFor(() => {
      expect(logs).toHaveLength(1);
    }, patient);
    await expect(countUnsent()).resolves.toBe(1);
    expect(database.slowestMs).toBeLessThan(4_000);

    proxy.thaw();
    await vi.waitFor(() => expect(countUnsent()).resolves.toBe(0), patient);
    await proxy.stop();
  });
});

describe("MessageReceiver", () => {
  const createMessage = (): Message =>
    messageSchema.parse({
      id: randomUUID(),
      name: "core.image-ready.v1",
      occurred_at: new Date().toISOString(),
      organization_id: organizationId,
      request_id: "test",
      payload: { image_id: randomUUID(), width: 800, height: 600 },
    });

  const addChange = (message: Message, tx: Transaction) => tx.$executeRaw`
    INSERT INTO changes (message_id, organization_id)
    VALUES (${message.id}::uuid, current_setting('app.organization_id', true))`;

  function startReceiver(handlers: MessageHandlers<Transaction>): Queue {
    const receiver = new MessageReceiver({
      service: "core",
      client: database,
      redisUrl: testSettings.REDIS_URL,
      prefix,
      handlers,
    });
    receiver.onModuleInit();
    const queue = new Queue("core-messages", {
      prefix,
      connection: { url: testSettings.REDIS_URL },
    });
    running.push(receiver, { onApplicationShutdown: () => queue.close() });
    return queue;
  }

  it("changes the database once when a message arrives twice", async () => {
    const queue = startReceiver({
      "core.image-ready.v1": async (message, tx) => {
        await addChange(message, tx);
      },
    });
    const message = createMessage();
    await queue.add(message.name, message, { jobId: "first", removeOnComplete: true });
    await queue.add(message.name, message, { jobId: "second", removeOnComplete: true });

    await vi.waitFor(async () => {
      const events = await readEvents(redis, prefix, "core-messages");
      expect(events.filter((event) => event === "completed")).toHaveLength(2);
    }, patient);
    // The handler ran inside the organization of the message.
    await expect(database.query("SELECT * FROM changes")).resolves.toEqual([
      { message_id: message.id, organization_id: organizationId },
    ]);
  });

  it("undoes everything when a handler fails, and tries again with the attempts of the sender", async () => {
    let calls = 0;
    startReceiver({
      "core.image-ready.v1": async (message, tx) => {
        await addChange(message, tx);
        calls += 1;
        if (calls === 1) throw new Error("Not now");
      },
    });
    await save();
    createSender().onModuleInit();

    await vi.waitFor(() => {
      expect(logs.map(({ text }) => text)).toEqual(["Message failed"]);
    }, patient);
    await expect(database.query("SELECT * FROM changes")).resolves.toEqual([]);
    await expect(database.query("SELECT * FROM processed_messages")).resolves.toEqual([]);

    await vi.waitFor(async () => {
      expect(await database.query("SELECT * FROM changes")).toHaveLength(1);
    }, patient);
    expect(calls).toBe(2);
  });

  it.each([
    ["has a wrong format", { name: "core.image-ready.v1", payload: {} }, /wrong format/],
    ["has no handler", createMessage(), /No handler/],
  ])("does not try again when a message %s", async (_case, data, reason) => {
    const queue = startReceiver({});
    const job = await queue.add("core.image-ready.v1", data, { attempts: 5, backoff: 1 });
    await vi.waitFor(async () => {
      expect(await queue.getFailedCount()).toBe(1);
    }, patient);
    const failed = await queue.getJob(job.id ?? "");
    expect(failed?.failedReason).toMatch(reason);
    expect(failed?.attemptsMade).toBe(1);
  });
});
