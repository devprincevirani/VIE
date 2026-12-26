import { type AiModel } from "@vie/contracts";
import Link from "next/link";
import { TEXT_LINK } from "../../lib/buttons";
import { whereThePhotoGoes } from "../ai-models/describe-ai";
import { type AiState } from "./use-chosen-ai";

interface AiPickerProps {
  /** null until the first answer. */
  items: AiModel[] | null;
  chosen: AiModel | null;
  state: AiState;
  disabled: boolean;
  onChoose: (id: string) => void;
}

/** Says which AI looks at the photo, where the photo goes, and why that AI cannot work. */
export function AiPicker({ items, chosen, state, disabled, onChoose }: AiPickerProps) {
  return (
    <div>
      <fieldset disabled={disabled} className="min-w-0 disabled:opacity-60">
        <legend className="pb-2 text-title font-bold">AI for your photos</legend>
        {/* About the height of one AI, so the button below hardly moves when the list arrives. */}
        <div className="min-h-18 border-t border-line">
          {items?.map(({ id, platform_name, model_name }) => (
            <label
              key={id}
              className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-line py-2.5 hover:bg-idle-band has-checked:bg-idle-band has-disabled:cursor-default"
            >
              <input
                type="radio"
                name="ai"
                checked={id === chosen?.id}
                onChange={() => {
                  onChoose(id);
                }}
                className="ml-3 size-5 shrink-0 accent-ok"
              />
              <span className="min-w-0 flex-1 pr-3 wrap-anywhere">
                <span className="block font-semibold">{platform_name}</span>{" "}
                <span className="block text-small text-ink-soft">{model_name}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div role="status" className="pt-3">
        {state.name === "checking" && <p className="text-ink-soft">Looking for your AIs…</p>}
        {chosen && (
          <p className="text-ink-soft wrap-anywhere">
            {whereThePhotoGoes(chosen.ai, chosen.platform_name)}
          </p>
        )}
        {state.name === "problem" && (
          <p className="mt-3 rounded-control bg-warn-band p-4 text-warn-ink wrap-anywhere">
            <strong className="font-semibold">{state.title}</strong> {state.advice}
          </p>
        )}
      </div>
      <Link href="/ai-models" className={TEXT_LINK}>
        Add or change AI
      </Link>
    </div>
  );
}
