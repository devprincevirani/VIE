import { Badge, type Tone } from "../../ui/notice";
import { type PartState } from "./describe-status";

/** Each state has its own word and shape, so the color is never needed to read it. */
const STATES: Record<PartState, { word: string; tone: Tone; shape: React.ReactNode }> = {
  working: {
    word: "Working",
    tone: "ok",
    shape: (
      <>
        <circle cx="10" cy="10" r="9" fill="currentColor" />
        <path d="m5.75 10.25 3 3 5.5-6.25" className="stroke-ok-band" />
      </>
    ),
  },
  failed: {
    word: "Not working",
    tone: "bad",
    shape: (
      <>
        <path d="M6.5 1h7L19 6.5v7L13.5 19h-7L1 13.5v-7z" fill="currentColor" />
        <path d="m6.75 6.75 6.5 6.5m0-6.5-6.5 6.5" className="stroke-bad-band" />
      </>
    ),
  },
  unknown: {
    word: "Unknown",
    tone: "idle",
    shape: (
      <>
        <circle cx="10" cy="10" r="8" stroke="currentColor" />
        <path
          d="M7.6 7.9a2.4 2.4 0 1 1 3.5 2.1c-.8.4-1.1.8-1.1 1.6M10 13.9v.1"
          stroke="currentColor"
        />
      </>
    ),
  },
  checking: {
    word: "Checking",
    tone: "idle",
    shape: <circle cx="10" cy="10" r="8" stroke="currentColor" strokeDasharray="2.4 3.88" />,
  },
};

export function StateLabel({ state }: { state: PartState }) {
  const { word, tone, shape } = STATES[state];
  return (
    <Badge tone={tone}>
      <svg
        viewBox="0 0 20 20"
        className="size-4 shrink-0"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {shape}
      </svg>
      <span>{word}</span>
    </Badge>
  );
}
