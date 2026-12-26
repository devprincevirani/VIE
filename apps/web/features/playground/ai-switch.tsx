import { type AiChoice } from "@vie/contracts";
import { type AiState } from "./use-ai-state";

interface AiSwitchProps {
  ai: AiChoice;
  state: AiState;
  disabled: boolean;
  onChange: (ai: AiChoice) => void;
}

/** Says where the photo goes, and why the chosen AI cannot work. */
export function AiSwitch({ ai, state, disabled, onChange }: AiSwitchProps) {
  const isLocal = ai === "local";
  return (
    <div>
      <div className="flex min-h-11 flex-wrap items-center gap-x-4">
        <label htmlFor="local-ai" className="flex-1 cursor-pointer py-2 text-title font-bold">
          Local AI
        </label>
        <span aria-hidden="true" className="text-small text-ink-soft">
          {isLocal ? "On" : "Off"}
        </span>
        <button
          id="local-ai"
          type="button"
          role="switch"
          aria-checked={isLocal}
          aria-describedby="local-ai-meaning"
          aria-disabled={disabled}
          onClick={() => {
            if (!disabled) onChange(isLocal ? "online" : "local");
          }}
          className="group flex h-11 w-14 cursor-pointer items-center rounded-control aria-disabled:cursor-default aria-disabled:opacity-60"
        >
          <span className="flex h-8 w-14 items-center rounded-full border border-transparent bg-ink-soft p-1 transition-colors duration-150 group-aria-checked:bg-ok">
            <span className="size-5.5 rounded-full border border-transparent bg-ground transition-transform duration-150 group-aria-checked:translate-x-6" />
          </span>
        </button>
      </div>
      <p id="local-ai-meaning" className="text-ink-soft">
        {isLocal
          ? "Runs on this computer. The photo is not sent to anyone."
          : "Sends the photo to Google Gemini."}
      </p>
      <div role="status">
        {state.name === "problem" && (
          <p className="mt-4 rounded-control bg-warn-band p-4 text-warn-ink wrap-anywhere">
            <strong className="font-semibold">{state.title}</strong> {state.advice}
          </p>
        )}
      </div>
    </div>
  );
}
