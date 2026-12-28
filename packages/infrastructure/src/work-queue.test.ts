import { setTimeout as delay } from "node:timers/promises";
import { ProblemException } from "@vie/service-kit";
import { Redis } from "ioredis";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  collectLogs,
  createPrefix,
  createRedisProxy,
  removeKeys,
  testSettings,
} from "./test-support.js";
import { type Attempt, RetryLater, WorkQueue, type WorkQueueOptions } from "./work-queue.js";

const redis = new Redis(testSettings.REDIS_URL);
const logs = collectLogs();
const running: WorkQueue<string>[] = [];
let prefix: string;

beforeEach(() => {
  prefix = createPrefix();
  logs.length = 0;
});
afterEach(async () => {
  await Promise.all(running.splice(0).map((queue) => queue.onApplicationShutdown()));
  await removeKeys(redis, prefix);
});
afterAll(() => {
  redis.disconnect();
});

/** One process that works on the queue "test". */
function createQueue(
  run: WorkQueueOptions<string>["run"],
  options: Partial<WorkQueueOptions<string>> = {},
): WorkQueue<string> {
  const queue = new WorkQueue<string>({
    name: "test",
    redisUrl: testSettings.REDIS_URL,
    prefix,
    concurrency: 1,
    backoffMs: 100,
    run,
    ...options,
  });
  running.push(queue);
  return queue;
}

/** Waits until the process stops, as a call to a model does. */
const untilStopped = (_data: string, { signal }: Attempt): Promise<void> =>
  new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => {
      reject(new Error("Stopped"));
    });
  });

async function stop(queue: WorkQueue<string>): Promise<number> {
  running.splice(running.indexOf(queue), 1);
  const start = performance.now();
  await queue.onApplicationShutdown();
  return performance.now() - start;
}

// The computer can be busy. Less than the 5 seconds after which BullMQ would find a forgotten job.
vi.setConfig({ testTimeout: 15_000 });
const patient = { timeout: 4_000 };

/** Until a job runs in this process. */
const untilActive = () =>
  vi.waitFor(async () => {
    expect(await redis.llen(`${prefix}:test:active`)).toBe(1);
  }, patient);

describe("attempts", () => {
  it("wait longer each time and say which one is the last", async () => {
    const attempts: { number: number; isLast: boolean; at: number }[] = [];
    const queue = createQueue((_data, { number, isLast }) => {
      attempts.push({ number, isLast, at: Date.now() });
      return Promise.reject(new Error("Not possible"));
    });
    queue.start();
    await queue.add("one", "photo");

    await vi.waitFor(() => {
      expect(logs.filter(({ text }) => text === "Job failed")).toHaveLength(3);
    }, patient);
    expect(attempts.map(({ number, isLast }) => [number, isLast])).toEqual([
      [1, false],
      [2, false],
      [3, true],
    ]);
    const [first, second, third] = attempts.map(({ at }) => at) as [number, number, number];
    expect(second - first).toBeGreaterThanOrEqual(100);
    expect(third - second).toBeGreaterThanOrEqual(200);

    // A job that failed for good does not stop the same ID from being added again.
    await queue.add("one", "photo");
    await vi.waitFor(() => {
      expect(attempts[3]?.number).toBe(1);
    }, patient);
  });

  it("run once when the same ID is added twice", async () => {
    const ran: string[] = [];
    const run = async (data: string) => {
      ran.push(data);
      await delay(100);
    };
    const queue = createQueue(run, { concurrency: 5 });
    await Promise.all([queue.add("one", "first"), queue.add("one", "second")]);
    queue.start();
    await vi.waitFor(() => {
      expect(ran).toHaveLength(1);
    }, patient);
    // While it runs.
    await queue.add("one", "third");
    await queue.add("two", "other");
    await vi.waitFor(() => {
      expect(ran).toHaveLength(2);
    }, patient);
    expect(ran[1]).toBe("other");
  });
});

describe("limits", () => {
  it("stop the whole queue after RetryLater, and use no attempt", async () => {
    const starts: { data: string; number: number; at: number }[] = [];
    const run = (data: string, { number }: Attempt) => {
      starts.push({ data, number, at: Date.now() });
      return starts.length === 1 ? Promise.reject(new RetryLater(700)) : Promise.resolve();
    };
    const queues = [createQueue(run), createQueue(run)];
    await queues[0]?.add("one", "photo");
    for (const queue of queues) queue.start();
    await vi.waitFor(() => {
      expect(starts).toHaveLength(1);
    }, patient);
    // The other process has nothing to do, but must not take this job.
    await queues[1]?.add("two", "other");

    await vi.waitFor(() => {
      expect(starts).toHaveLength(3);
    }, patient);
    const [first, ...later] = starts;
    for (const { at, number } of later) {
      expect(at - (first?.at ?? 0)).toBeGreaterThanOrEqual(690);
      expect(number).toBe(1);
    }
    expect(logs).toEqual([]);
  });

  it("count the jobs of all processes together", async () => {
    const starts: number[] = [];
    const run = () => {
      starts.push(Date.now());
      return Promise.resolve();
    };
    const options = { concurrency: 5, limit: { max: 2, durationMs: 400 } };
    const queues = [createQueue(run, options), createQueue(run, options)];
    for (let index = 0; index < 6; index++) await queues[0]?.add(`job-${index}`, "photo");
    for (const queue of queues) queue.start();

    await vi.waitFor(() => {
      expect(starts).toHaveLength(6);
    }, patient);
    // Two start at once, two after 400 ms and two after 800 ms.
    expect((starts[2] ?? 0) - (starts[0] ?? 0)).toBeGreaterThanOrEqual(350);
    expect((starts[4] ?? 0) - (starts[0] ?? 0)).toBeGreaterThanOrEqual(750);
  });
});

describe("stopping", () => {
  it("gives the current job to another process, without using an attempt", async () => {
    const first = createQueue(untilStopped);
    first.start();
    await first.add("one", "photo");
    await untilActive();
    expect(await stop(first)).toBeLessThan(2_500);

    const ran: number[] = [];
    createQueue((_data, { number }) => {
      ran.push(number);
      return Promise.resolve();
    }).start();
    await vi.waitFor(() => {
      expect(ran).toEqual([1]);
    }, patient);
  });

  it("starts no job that arrives while it stops", async () => {
    for (let waitMs = 0; waitMs < 20; waitMs += 2) {
      const started: boolean[] = [];
      const queue = createQueue((data, attempt) => {
        started.push(attempt.signal.aborted);
        return untilStopped(data, attempt);
      });
      await queue.add("one", "photo");
      queue.start();
      await delay(waitMs);
      expect(await stop(queue)).toBeLessThan(2_500);
      expect(started).not.toContain(true);
    }
  });

  it("takes less than 5 seconds when a job does not end, and another process runs it", async () => {
    const first = createQueue(() => delay(20_000, undefined, { ref: false }), {
      stalledAfterMs: 500,
    });
    first.start();
    await first.add("one", "photo");
    await untilActive();
    expect(await stop(first)).toBeLessThan(5_000);

    const ran: number[] = [];
    const second = createQueue(
      (_data, { number }) => {
        ran.push(number);
        return Promise.resolve();
      },
      { stalledAfterMs: 500 },
    );
    second.start();
    await vi.waitFor(() => {
      expect(ran).toEqual([1]);
    }, patient);
  });

  it("takes less than 5 seconds while Redis is down", async () => {
    const proxy = await createRedisProxy();
    const connected = createQueue(untilStopped, { redisUrl: proxy.url });
    connected.start();
    await connected.add("one", "photo");
    await untilActive();
    await proxy.stop();
    const neverConnected = createQueue(untilStopped, { redisUrl: proxy.url });
    neverConnected.start();

    const times = await Promise.all([stop(connected), stop(neverConnected)]);
    expect(Math.max(...times)).toBeLessThan(5_000);
  });
});

describe("problems", () => {
  it("of a process that dies let another one take its job", async () => {
    const proxy = await createRedisProxy();
    const ran: string[] = [];
    const start = (name: string, redisUrl: string): WorkQueue<string> => {
      const queue = createQueue(
        async (_data, attempt) => {
          ran.push(name);
          if (name === "first") await untilStopped("", attempt);
        },
        { redisUrl, stalledAfterMs: 1_000 },
      );
      queue.start();
      return queue;
    };
    const first = start("first", proxy.url);
    await first.add("one", "photo");
    await vi.waitFor(() => {
      expect(ran).toEqual(["first"]);
    }, patient);
    start("second", testSettings.REDIS_URL);
    await delay(1_200);
    // The first process is still alive, so its job stays with it.
    expect(ran).toEqual(["first"]);

    await proxy.stop();
    await vi.waitFor(() => {
      expect(ran).toEqual(["first", "second"]);
    }, patient);
  });

  it("with Redis are reported once, and the queue works again afterwards", async () => {
    const proxy = await createRedisProxy();
    await proxy.stop();
    const ran: string[] = [];
    const queue = createQueue(
      (data) => {
        ran.push(data);
        return Promise.resolve();
      },
      { redisUrl: proxy.url },
    );
    queue.start();

    for (let outage = 1; outage <= 2; outage++) {
      const start = performance.now();
      const error: unknown = await queue.add("one", "photo").catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(ProblemException);
      expect((error as ProblemException).code).toBe("service_unavailable");
      expect(performance.now() - start).toBeLessThan(4_000);

      await proxy.start();
      await vi.waitFor(() => queue.add("one", "photo"), patient);
      await vi.waitFor(() => {
        expect(ran).toHaveLength(outage);
      }, patient);
      if (outage === 1) {
        // Both connections are back before Redis goes away again.
        await delay(500);
        await proxy.stop();
      }
    }
    expect(logs.map(({ text }) => text)).toEqual([
      "The queue test failed. Trying again.",
      "The queue test works again.",
      "The queue test failed. Trying again.",
      "The queue test works again.",
    ]);
    await proxy.stop();
  });
});
