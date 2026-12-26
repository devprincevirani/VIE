import { type DependencyName } from "@vie/contracts";
import { type StatusResult, TIME_LIMIT_MS } from "./check-status";

export type Tone = "ok" | "warn" | "bad" | "idle";
export type PartState = "working" | "failed" | "unknown" | "checking";
type PartId = "web" | "core" | DependencyName;

export interface Step {
  text: string;
  /** Shown after the text, ready to copy. */
  command?: string;
}

export interface Part {
  id: PartId;
  name: string;
  purpose: string;
  state: PartState;
  /** null when it was not measured. */
  latencyMs: number | null;
}

export interface StatusView {
  tone: Tone;
  headline: string;
  detail: string;
  steps: Step[];
  parts: Part[];
  requestId: string | null;
}

const PARTS: Pick<Part, "id" | "name" | "purpose">[] = [
  { id: "web", name: "Web app", purpose: "The pages you use, including this one." },
  { id: "core", name: "Core", purpose: "Receives every request and saves the results." },
  { id: "image", name: "Image", purpose: "Checks, resizes and stores photos." },
  { id: "ai", name: "AI", purpose: "Asks the AI models what is in a photo." },
  { id: "local_ai", name: "Local AI", purpose: "The AI model that runs on this computer." },
  { id: "database", name: "PostgreSQL", purpose: "Stores VIE's data." },
  { id: "redis", name: "Redis", purpose: "Keeps the list of work waiting to be done." },
];

const START_VIE: Step = { text: "In Terminal, go to the VIE folder and run", command: "pnpm dev" };
const RESTART_VIE: Step = {
  text: "In Terminal, stop VIE with Control+C, then run",
  command: "pnpm dev",
};

/** Turns a result into words and states for the page. null means no check has finished yet. */
export function describeStatus(result: StatusResult | null): StatusView {
  if (result === null) {
    return {
      tone: "idle",
      headline: "Checking VIE",
      detail: "This usually takes less than a second.",
      steps: [],
      parts: listParts(everyPart("checking")),
      requestId: null,
    };
  }

  switch (result.outcome) {
    case "answered":
      return describeAnswer(result);
    case "core-stopped":
      return describeCoreProblem(
        "Core is not running",
        "The web app works, but it cannot reach Core. VIE cannot do anything without Core.",
        [
          { text: "If VIE has just started, wait a few seconds. This page keeps checking." },
          RESTART_VIE,
          {
            text: "If this stays, look in Terminal for an error in the lines that start with [core].",
          },
        ],
      );
    case "silent":
      return {
        tone: "bad",
        headline: "VIE is not answering",
        detail: `There was no reply within ${TIME_LIMIT_MS / 1000} seconds. VIE may still be starting.`,
        steps: [{ text: "Wait a minute. This page keeps checking." }, RESTART_VIE],
        // The web app or Core could be the one that is stuck.
        parts: listParts(everyPart("unknown")),
        requestId: null,
      };
    case "core-invalid":
      return describeCoreProblem(
        "Core is not answering correctly",
        "There was a reply, but it was an error or not a status report.",
        [RESTART_VIE, { text: "If this stays, show the messages in Terminal to a developer." }],
        result.requestId,
      );
    case "web-app-stopped":
      return {
        tone: "bad",
        headline: "The web app is not running",
        detail: "This page is still open, but the program behind it has stopped.",
        steps: [START_VIE, { text: "If it stops again, look there for an error message." }],
        parts: listParts({ ...everyPart("unknown"), web: "failed" }),
        requestId: null,
      };
    case "offline":
      return {
        tone: "idle",
        headline: "This device is offline",
        detail: "VIE may still be working. Reconnect to the network and this page checks again.",
        steps: [],
        parts: listParts(everyPart("unknown")),
        requestId: null,
      };
  }
}

function describeAnswer({ status }: Extract<StatusResult, { outcome: "answered" }>): StatusView {
  const states = everyPart("working");
  const latencies: Partial<Record<PartId, number | null>> = {};
  for (const check of status.checks) {
    if (check.status === "unavailable") states[check.name] = "failed";
    latencies[check.name] = check.latency_ms;
  }

  const shared = { parts: listParts(states, latencies), requestId: status.request_id };
  if (status.status === "working") {
    return {
      ...shared,
      tone: "ok",
      headline: "Everything is working",
      detail: "All parts of VIE are running and answering.",
      steps: [],
    };
  }
  return { ...shared, ...describeLoss(states), tone: "warn" };
}

const START_DATABASES: Step[] = [
  { text: "Open Docker Desktop and let it start." },
  { text: "In Terminal, go to the VIE folder and run", command: "pnpm infra:up" },
];

/** Names the cause first: Image and AI also stop working when PostgreSQL does. */
function describeLoss(
  states: Record<DependencyName, PartState>,
): Pick<StatusView, "headline" | "detail" | "steps"> {
  if (states.database === "failed" && states.redis === "failed") {
    return {
      headline: "PostgreSQL and Redis are not working",
      detail: "VIE cannot save data or do background work until they are back.",
      steps: START_DATABASES,
    };
  }
  if (states.database === "failed") {
    return {
      headline: "PostgreSQL is not working",
      detail: "VIE cannot save or find data until it is back.",
      steps: START_DATABASES,
    };
  }
  if (states.redis === "failed") {
    return {
      headline: "Redis is not working",
      detail: "VIE cannot do background work until it is back.",
      steps: START_DATABASES,
    };
  }
  if (states.image === "failed" && states.ai === "failed") {
    return {
      headline: "Image and AI are not working",
      detail: "VIE cannot read new photos until they are back.",
      steps: [RESTART_VIE],
    };
  }
  if (states.image === "failed") {
    return {
      headline: "Image is not working",
      detail: "VIE cannot receive or show photos until it is back.",
      steps: [RESTART_VIE],
    };
  }
  if (states.ai === "failed") {
    return {
      headline: "AI is not working",
      detail: "New analyses wait until it is back.",
      steps: [RESTART_VIE],
    };
  }
  return {
    headline: "The local AI is not ready",
    detail: "Until it is ready, VIE can only use Google Gemini.",
    steps: [
      { text: "If VIE has just started, wait a minute. This page keeps checking." },
      ...START_DATABASES,
    ],
  };
}

function describeCoreProblem(
  headline: string,
  detail: string,
  steps: Step[],
  requestId: string | null = null,
): StatusView {
  const states: Record<PartId, PartState> = {
    ...everyPart("unknown"),
    web: "working",
    core: "failed",
  };
  return { tone: "bad", headline, detail, steps, parts: listParts(states), requestId };
}

function everyPart(state: PartState): Record<PartId, PartState> {
  return {
    web: state,
    core: state,
    image: state,
    ai: state,
    local_ai: state,
    database: state,
    redis: state,
  };
}

function listParts(
  states: Record<PartId, PartState>,
  latencies: Partial<Record<PartId, number | null>> = {},
): Part[] {
  return PARTS.map((part) => ({
    ...part,
    state: states[part.id],
    latencyMs: latencies[part.id] ?? null,
  }));
}

/** Short words for a response time, such as "Answered in 3 ms". */
export function describeLatency(milliseconds: number): string {
  if (milliseconds < 1) return "Answered in under 1 ms";
  if (milliseconds < 1000) return `Answered in ${Math.round(milliseconds)} ms`;
  return `Answered in ${(milliseconds / 1000).toFixed(1)} seconds`;
}
