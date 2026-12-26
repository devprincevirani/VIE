import { type PartState } from "./describe-status";

/** Each state has its own word and shape, so the color is never needed to read it. */
const STATES: Record<PartState, { word: string; color: string; shape: React.ReactNode }> = {
  working: {
    word: "Working",
    color: "text-ok",
    shape: (
      <>
        <circle cx="10" cy="10" r="9" fill="currentColor" />
        <path d="m5.75 10.25 3 3 5.5-6.25" className="stroke-ground" />
      </>
    ),
  },
  failed: {
    word: "Not working",
    color: "text-bad",
    shape: (
      <>
        <path d="M6.5 1h7L19 6.5v7L13.5 19h-7L1 13.5v-7z" fill="currentColor" />
        <path d="m6.75 6.75 6.5 6.5m0-6.5-6.5 6.5" className="stroke-ground" />
      </>
    ),
  },
  unknown: {
    word: "Unknown",
    color: "text-ink-soft",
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
    color: "text-ink-soft",
    shape: <circle cx="10" cy="10" r="8" stroke="currentColor" strokeDasharray="2.4 3.88" />,
  },
};

export function StateLabel({ state }: { state: PartState }) {
  const { word, color, shape } = STATES[state];
  return (
    <span className={`inline-flex items-baseline gap-2 font-semibold whitespace-nowrap ${color}`}>
      <svg
        viewBox="0 0 20 20"
        className="size-5 shrink-0 self-center"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {shape}
      </svg>
      <span>{word}</span>
    </span>
  );
}
