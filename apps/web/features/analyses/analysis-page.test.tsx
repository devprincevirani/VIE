import type { Analysis, Image } from "@vie/contracts";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnalysisPage } from "./analysis-page";
import { ASK_AGAIN_AFTER_MS } from "./follow-analysis";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const ID = "0199a3c2-5b1e-7c44-9d0a-3f6e2b7a1c01";
const IMAGE_ID = "0199a3c1-2222-7aaa-8bbb-000000000002";
const EXECUTION_ID = "0199a3c3-3333-7aaa-8bbb-000000000003";
const START = "2026-12-26T10:00:00.000Z";

function image(changes: Partial<Image> = {}): Image {
  return {
    id: IMAGE_ID,
    status: "ready",
    file_name: "kitchen.jpg",
    width: 1200,
    height: 800,
    rejected_reason: null,
    display_url: "/files/copies/kitchen/display.jpg",
    thumbnail_url: "/files/copies/kitchen/thumbnail.jpg",
    created_at: START,
    ...changes,
  };
}

function object(label: string, x: number, attributes = {}): Analysis["images"][0]["objects"][0] {
  return {
    id: crypto.randomUUID(),
    label,
    attributes,
    box: { x, y: 0.1, width: 0.2, height: 0.3 },
    outline: null,
    confidence: null,
    execution_id: EXECUTION_ID,
  };
}

function analysis(changes: Partial<Analysis> = {}, objects = [object("sink", 0.5)]): Analysis {
  return {
    contract_version: "1.0",
    id: ID,
    status: "completed",
    ai: "local",
    profile: { id: IMAGE_ID, version: 1 },
    images: [{ id: IMAGE_ID, classifications: [], objects, texts: [] }],
    data: null,
    executions: [
      {
        id: EXECUTION_ID,
        task: "detect",
        model: "LFM3-VL-2B",
        revision: null,
        status: "completed",
        used_fallback: false,
        latency_ms: 65_000,
      },
    ],
    validation: { schema_valid: true, rule_violations: [] },
    review: { status: "not_required", reasons: [] },
    error: null,
    created_at: START,
    started_at: START,
    finished_at: "2026-12-26T10:01:05.000Z",
    ...changes,
  };
}

const problem = (status: number, code: string, detail: string) =>
  Response.json(
    { type: "about:blank", title: "Problem", status, code, detail, request_id: "test" },
    { status },
  );

const parse = (text: string): unknown => JSON.parse(text);

/** What each address answers. A test changes these. */
let answers: { analysis: () => Response; image: () => Response; create: () => Response };
const requests: { path: string; method: string; body: unknown }[] = [];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(START) });
  answers = {
    analysis: () => Response.json(analysis()),
    image: () => Response.json(image()),
    create: () => Response.json(analysis({ id: IMAGE_ID }), { status: 202 }),
  };
  vi.stubGlobal("fetch", (path: string, options: RequestInit = {}) => {
    const { method = "GET", body } = options;
    requests.push({
      path,
      method,
      body: typeof body === "string" ? parse(body) : undefined,
    });
    if (method === "POST") return Promise.resolve(answers.create());
    return Promise.resolve(path.includes("/images/") ? answers.image() : answers.analysis());
  });
});

afterEach(() => {
  cleanup();
  requests.length = 0;
  push.mockClear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function open() {
  render(<AnalysisPage id={ID} />);
  await wait(0);
}

const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const listed = () => screen.getAllByRole("listitem").map(({ textContent }) => textContent);
const boxes = () => [...document.querySelectorAll<HTMLElement>("[data-box]")];

describe("a finished analysis", () => {
  it("lists every object, with the same number as its box on the photo", async () => {
    const objects = [
      object("window", 0.6),
      object("ceiling_light", 0.4, { condition: "good" }),
      object("window", 0.1),
    ];
    answers.analysis = () => Response.json(analysis({}, objects));
    await open();

    expect(title()).toBe("3 objects found");
    expect(listed()).toEqual(["1Ceiling lightCondition: Good", "2Window", "3Window"]);
    // The windows are numbered from left to right.
    const left = boxes().map((box) => `${box.dataset["box"]}: ${box.style.left}`);
    expect(left.toSorted()).toEqual(["1: 40%", "2: 10%", "3: 60%"]);
    expect(screen.getByRole("img").getAttribute("src")).toBe("/files/copies/kitchen/display.jpg");
  });

  it("shows only the chosen box, and all of them again after a second press", async () => {
    answers.analysis = () =>
      Response.json(analysis({}, [object("door", 0.1), object("sink", 0.5)]));
    await open();
    const faded = () => boxes().filter((box) => box.classList.contains("opacity-25")).length;
    const sink = screen.getByRole("button", { name: /Sink/ });

    fireEvent.click(sink);
    expect(sink.getAttribute("aria-pressed")).toBe("true");
    expect(faded()).toBe(1);
    fireEvent.click(sink);
    expect(faded()).toBe(0);
  });

  it("says which AI looked at the photo and how long it took", async () => {
    await open();
    expect(screen.getByText("Local AI")).toBeTruthy();
    expect(screen.getByText("LFM3-VL-2B")).toBeTruthy();
    expect(screen.getByText("1 min 5 s")).toBeTruthy();
  });

  it("says so when nothing was found, and stops asking", async () => {
    answers.analysis = () => Response.json(analysis({}, []));
    await open();
    expect(title()).toBe("Nothing found");
    const before = requests.length;
    await wait(ASK_AGAIN_AFTER_MS * 5);
    expect(requests.length).toBe(before);
  });
});

describe("a running analysis", () => {
  it("shows the photo and the time, then the result", async () => {
    answers.analysis = () =>
      Response.json(analysis({ status: "running", finished_at: null, executions: [] }, []));
    await open();
    expect(title()).toBe("Looking at the photo");
    expect(screen.getByRole("img")).toBeTruthy();
    await wait(3_000);
    expect(screen.getByText("Time so far: 3 s")).toBeTruthy();

    answers.analysis = () => Response.json(analysis());
    await wait(ASK_AGAIN_AFTER_MS);
    expect(title()).toBe("1 object found");
    expect(screen.queryByText(/Time so far/)).toBeNull();
  });

  it("keeps what it shows while VIE does not answer, and goes on afterwards", async () => {
    answers.analysis = () =>
      Response.json(analysis({ status: "running", finished_at: null, executions: [] }, []));
    await open();
    answers.analysis = () => problem(503, "service_unavailable", "The service cannot answer now.");
    await wait(ASK_AGAIN_AFTER_MS);
    expect(title()).toBe("Looking at the photo");
    expect(screen.getByRole("alert").textContent).toContain("The service cannot answer now.");

    answers.analysis = () => Response.json(analysis());
    await wait(ASK_AGAIN_AFTER_MS);
    expect(title()).toBe("1 object found");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a failed analysis", () => {
  const failed = (code: "provider_unavailable" | "image_rejected", detail: string) => () =>
    Response.json(analysis({ status: "failed", error: { code, detail } }, []));

  it("shows the reason, and tries again with the same photo and the same AI", async () => {
    answers.analysis = failed("provider_unavailable", "The local AI is not running.");
    await open();
    expect(title()).toBe("The analysis failed");
    expect(screen.getByText("The local AI is not running.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Try again with Local AI" }));
    fireEvent.click(screen.getByRole("button"));
    await wait(0);
    const sent = requests.filter(({ method }) => method === "POST");
    expect(sent).toEqual([
      {
        path: "/api/v1/analyses",
        method: "POST",
        body: { image_ids: [IMAGE_ID], ai: "local" },
      },
    ]);
    expect(push).toHaveBeenCalledWith(`/analyses/${IMAGE_ID}`);
  });

  it("does not offer to try again with a photo that cannot be used", async () => {
    answers.analysis = failed("image_rejected", "The photo is damaged.");
    answers.image = () =>
      Response.json(image({ status: "rejected", display_url: null, rejected_reason: "damaged" }));
    await open();
    expect(screen.getByText("The photo is damaged.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "Analyze another photo" })).toBeTruthy();
  });
});

it("says when the analysis does not exist, and stops asking", async () => {
  answers.analysis = () => problem(404, "not_found", "There is no such analysis.");
  await open();
  expect(title()).toBe("Analysis not found");
  await wait(ASK_AGAIN_AFTER_MS * 5);
  expect(requests).toHaveLength(1);
});
