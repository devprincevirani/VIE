import { type DependencyName, type StatusResponse } from "@vie/contracts";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TIME_LIMIT_MS } from "./check-status";
import { type Tone } from "./describe-status";
import { REPEAT_AFTER_MS } from "./status-checks";
import { SystemStatus } from "./system-status";

type Reply = () => Promise<Response>;

const NEVER_ANSWERS: Reply = () => new Promise(() => undefined);
const NO_CONNECTION: Reply = () => Promise.reject(new TypeError("Failed to fetch"));

let reply: Reply;
let running: number;
let mostAtOnce: number;
let hidden: boolean;

const fetchMock = vi.fn((_path: string, { signal }: { signal: AbortSignal }) => {
  running += 1;
  mostAtOnce = Math.max(mostAtOnce, running);
  const stopped = new Promise<never>((_resolve, reject) => {
    signal.addEventListener("abort", () => {
      reject(signal.reason as Error);
    });
  });
  return Promise.race([reply(), stopped]).finally(() => {
    running -= 1;
  });
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  reply = json(answer());
  running = 0;
  mostAtOnce = 0;
  hidden = false;
});

afterEach(() => {
  cleanup();
  fetchMock.mockClear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("what the page shows", () => {
  it("says it is checking before the first answer", () => {
    reply = NEVER_ANSWERS;
    render(<SystemStatus />);

    expectVerdict("Checking VIE");
    expectParts("Checking");
    expect(screen.getByText("First check is running")).toBeTruthy();
  });

  it("shows that everything works, with times and the request ID", async () => {
    await open();

    expectVerdict("Everything is working", "ok");
    expectParts("Working");
    expect(within(part("PostgreSQL")).getByText("Answered in 3 ms")).toBeTruthy();
    expect(within(part("Redis")).getByText("Answered in under 1 ms")).toBeTruthy();
    // Core measures the parts that it uses.
    expect(within(part("Core")).queryByText(/^Answered in/)).toBeNull();
    expect(within(part("Web app")).queryByText(/^Answered in/)).toBeNull();
    expect(screen.getByText("req-1")).toBeTruthy();
    expect(screen.getByText(/^Last checked/).querySelector("time")).not.toBeNull();
    expect(screen.queryByRole("heading", { name: "What to do" })).toBeNull();
  });

  it.each<[DependencyName[], string, string]>([
    [["database"], "PostgreSQL is not working", "pnpm infra:up"],
    [["redis"], "Redis is not working", "pnpm infra:up"],
    [["database", "redis"], "PostgreSQL and Redis are not working", "pnpm infra:up"],
    // Image and AI need PostgreSQL, so the page names PostgreSQL as the cause.
    [["database", "image", "ai", "local_ai"], "PostgreSQL is not working", "pnpm infra:up"],
    [["image"], "Image is not working", "pnpm dev"],
    [["ai", "local_ai"], "AI is not working", "pnpm dev"],
    [["image", "ai", "local_ai"], "Image and AI are not working", "pnpm dev"],
    [["local_ai"], "The local AI is not ready", "pnpm infra:up"],
  ])("names what stopped and how to start it: %s", async (stopped, headline, command) => {
    reply = json(answer(stopped));
    await open();

    expectVerdict(headline, "warn");
    expectParts("Working", Object.fromEntries(stopped.map((id) => [NAMES[id], "Not working"])));
    expect(screen.getByText(command)).toBeTruthy();
  });

  it.each<[string, Reply, string]>([
    ["Next.js cannot reach Core", text(500, "Internal Server Error"), "Core is not running"],
    ["the answer is not JSON", text(200, "<html></html>"), "Core is not answering correctly"],
    ["the answer has another shape", json({ ok: true }), "Core is not answering correctly"],
    [
      "a check is missing",
      json({ ...answer(), checks: answer().checks.slice(0, 1) }),
      "Core is not answering correctly",
    ],
    [
      "the summary and the checks disagree",
      json({ ...answer(["redis"]), status: "working" }),
      "Core is not answering correctly",
    ],
  ])("does not guess about the databases when %s", async (_reason, broken, headline) => {
    reply = broken;
    await open();

    expectVerdict(headline, "bad");
    expectParts("Unknown", { "Web app": "Working", Core: "Not working" });
    // The web app answered, so VIE still runs in Terminal and must stop before it starts again.
    expect(screen.getByText(/stop VIE with Control\+C, then run/)).toBeTruthy();
    expect(screen.getByText("pnpm dev")).toBeTruthy();
  });

  it("shows the request ID when Core answers with an error", async () => {
    reply = json(
      {
        type: "about:blank",
        title: "Internal error",
        status: 500,
        code: "internal_error",
        detail: "Something failed.",
        request_id: "req-9",
      },
      500,
    );
    await open();

    expectVerdict("Core is not answering correctly");
    expect(screen.getByText("req-9")).toBeTruthy();
  });

  it("gives up after the time limit, and does not guess which part is stuck", async () => {
    reply = NEVER_ANSWERS;
    await open();
    await wait(TIME_LIMIT_MS - 1);
    expectVerdict("Checking VIE", "idle");

    await wait(1);
    expectVerdict("VIE is not answering", "bad");
    expectParts("Unknown");
  });

  it("says the web app stopped when nothing answers", async () => {
    reply = NO_CONNECTION;
    await open();

    expectVerdict("The web app is not running", "bad");
    expectParts("Unknown", { "Web app": "Not working" });
  });

  it("says the device is offline, and checks at once when it is back", async () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    reply = NO_CONNECTION;
    await open();
    expectVerdict("This device is offline", "idle");
    expectParts("Unknown");

    onLine.mockReturnValue(true);
    reply = json(answer());
    fireEvent(window, new Event("online"));
    await wait(0);
    expectVerdict("Everything is working");
  });

  it("trusts an answer over the browser's offline sign, because VIE can run on this device", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await open();

    expectVerdict("Everything is working");
  });
});

describe("when it checks", () => {
  it("never accepts a saved answer", async () => {
    await open();
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ cache: "no-store" });
  });

  it("checks at once when the network is lost", async () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    await open();

    onLine.mockReturnValue(false);
    reply = NO_CONNECTION;
    fireEvent(window, new Event("offline"));
    await wait(0);
    expectVerdict("This device is offline", "idle");
  });

  it("repeats by itself, and shows a failure and the recovery", async () => {
    await open();
    reply = json(answer(["database"]));
    await wait(REPEAT_AFTER_MS - 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await wait(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expectVerdict("PostgreSQL is not working");

    reply = json(answer());
    await wait(REPEAT_AFTER_MS);
    expectVerdict("Everything is working");
  });

  it("keeps the last result on screen while it checks again", async () => {
    await open();
    reply = NEVER_ANSWERS;
    await wait(REPEAT_AFTER_MS + 1_000);

    expect(running).toBe(1);
    expectVerdict("Everything is working");
    expectParts("Working");
    expect(screen.getByRole("button", { name: "Check now" })).toBeTruthy();
  });

  it("never runs two checks at the same time", async () => {
    reply = NEVER_ANSWERS;
    await open();
    fireEvent.click(checkNowButton());
    fireEvent(window, new Event("online"));
    fireEvent(document, new Event("visibilitychange"));
    await wait(60_000);

    expect(fetchMock.mock.calls.length).toBeGreaterThan(3);
    expect(mostAtOnce).toBe(1);
  });

  it("pauses while the tab is hidden, and checks at once when it is shown", async () => {
    await open();
    setHidden(true);
    await wait(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    setHidden(false);
    await wait(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await wait(REPEAT_AFTER_MS);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not start again when a check ends after the tab was hidden", async () => {
    reply = () => new Promise((resolve) => setTimeout(resolve, 1_000)).then(json(answer()));
    await open();
    setHidden(true);
    await wait(60_000);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expectVerdict("Everything is working");
  });

  it("waits to be seen when it opens in a hidden tab", async () => {
    hidden = true;
    await open();
    expect(fetchMock).not.toHaveBeenCalled();

    setHidden(false);
    await wait(0);
    expectVerdict("Everything is working");
  });

  it("checks when the button is pressed, and starts the wait again", async () => {
    await open();
    await wait(REPEAT_AFTER_MS - 1_000);
    reply = json(answer(["redis"]));

    fireEvent.click(checkNowButton());
    await wait(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expectVerdict("Redis is not working");
    const busy = screen.getByRole("button", { name: "Checking…" });
    expect(busy.getAttribute("aria-disabled")).toBe("true");

    await wait(1_000);
    expect(checkNowButton().getAttribute("aria-disabled")).toBe("false");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops everything when the page closes", async () => {
    const { unmount } = await open();
    unmount();
    await wait(60_000);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("what a screen reader hears", () => {
  it("speaks when the result changes, and stays silent when it does not", async () => {
    let count = 0;
    // The request ID is new in every answer, as it is in real life.
    reply = () => json({ ...answer(), request_id: `req-${++count}` })();
    await open();
    expect(screen.getByRole("status").getAttribute("aria-atomic")).toBe("true");
    const changes = watchForChanges(screen.getByRole("status"));

    await wait(REPEAT_AFTER_MS * 3);
    expect(screen.getByText("req-4")).toBeTruthy();
    expect(changes()).toBe(0);

    reply = json(answer(["database"]));
    await wait(REPEAT_AFTER_MS);
    expect(changes()).toBeGreaterThan(0);

    await wait(REPEAT_AFTER_MS * 3);
    expect(changes()).toBe(0);
  });

  it("hears no clock time on the button that has focus", async () => {
    await open();
    expect(checkNowButton().hasAttribute("aria-describedby")).toBe(false);
  });
});

const NAMES: Record<DependencyName, string> = {
  image: "Image",
  ai: "AI",
  local_ai: "Local AI",
  database: "PostgreSQL",
  redis: "Redis",
};

/** An answer from Core, in which the named dependencies do not work. */
function answer(stopped: DependencyName[] = []): StatusResponse {
  const check = (name: DependencyName, latency: number) =>
    stopped.includes(name)
      ? { name, status: "unavailable" as const, latency_ms: null }
      : { name, status: "working" as const, latency_ms: latency };
  return {
    status: stopped.length === 0 ? "working" : "degraded",
    checked_at: "2026-12-26T10:00:00.000Z",
    request_id: "req-1",
    checks: [
      check("database", 3.2),
      check("redis", 0.4),
      check("image", 5),
      check("ai", 6),
      check("local_ai", 7),
    ],
  };
}

function text(status: number, body: string): Reply {
  return () => Promise.resolve(new Response(body, { status }));
}

function json(body: unknown, status = 200): Reply {
  return text(status, JSON.stringify(body));
}

async function open() {
  const page = render(<SystemStatus />);
  await wait(0);
  return page;
}

async function wait(milliseconds: number) {
  await act(() => vi.advanceTimersByTimeAsync(milliseconds));
}

function setHidden(value: boolean) {
  hidden = value;
  fireEvent(document, new Event("visibilitychange"));
}

function expectVerdict(headline: string, tone?: Tone) {
  const verdict = screen.getByRole("status");
  expect(within(verdict).getByRole("heading", { level: 2 }).textContent).toBe(headline);
  if (tone !== undefined) expect(verdict.closest(`.bg-${tone}-band`)).not.toBeNull();
}

/** Every part has the same state, except the ones that are named. */
function expectParts(state: string, others: Record<string, string> = {}) {
  for (const name of ["Web app", "Core", ...Object.values(NAMES)]) {
    const label = within(part(name)).getByText(/^(Working|Not working|Unknown|Checking)$/);
    expect(`${name}: ${label.textContent}`).toBe(`${name}: ${others[name] ?? state}`);
  }
}

function part(name: string): HTMLElement {
  const list = within(screen.getByRole("region", { name: "What was checked" }));
  const row = list
    .getAllByRole("listitem")
    .find((item) => within(item).queryByRole("heading", { name }) !== null);
  if (row === undefined) throw new Error(`There is no row for ${name}.`);
  return row;
}

function checkNowButton() {
  return screen.getByRole("button", { name: "Check now" });
}

/** Counts changes inside an element since the last time it was asked. */
function watchForChanges(element: HTMLElement) {
  let count = 0;
  new MutationObserver((records) => {
    count += records.length;
  }).observe(element, { childList: true, characterData: true, subtree: true });
  return () => {
    const changes = count;
    count = 0;
    return changes;
  };
}
