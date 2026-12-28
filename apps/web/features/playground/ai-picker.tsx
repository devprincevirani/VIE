import { type AiModel } from "@vie/contracts";
import { useId } from "react";
import { ButtonLink } from "../../ui/button";
import { Icon } from "../../ui/icon";
import { Notice } from "../../ui/notice";
import { whereThePhotoGoes } from "../ai-models/describe-ai";
import { type AiState } from "./use-chosen-ai";

interface AiPickerProps {
  /** For a link that brings a person here. */
  id: string;
  /** null until the first answer. */
  items: AiModel[] | null;
  chosen: AiModel | null;
  state: AiState;
  disabled: boolean;
  onChoose: (id: string) => void;
}

/** Says which AI looks at the photo, where the photo goes, and why that AI cannot work. */
export function AiPicker({ id, items, chosen, state, disabled, onChoose }: AiPickerProps) {
  const titleId = useId();
  return (
    <section id={id} tabIndex={-1} className="scroll-mt-4 outline-none">
      <div className="flex flex-wrap items-center justify-between gap-x-4 pb-2">
        <h2 id={titleId} className="text-title font-bold">
          AI for your photos
        </h2>
        <ButtonLink tone="quiet" href="/ai-models" className="-mx-4">
          Add or change AI
        </ButtonLink>
      </div>
      <fieldset
        disabled={disabled}
        aria-labelledby={titleId}
        // About the height of one AI, so what is below hardly moves when the list arrives.
        className="grid min-h-28 min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-3 disabled:opacity-60"
      >
        {items?.map(({ id, ai, platform_name, model_name }) => (
          <label
            key={id}
            className="group relative flex cursor-pointer flex-wrap items-start gap-x-4 gap-y-1 rounded-panel border-2 border-line bg-card px-4 py-3.5 transition-colors duration-150 hover:border-edge has-checked:border-signal has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus has-disabled:cursor-default"
          >
            {/* It covers the card, so a click or a finger anywhere on the card reaches it. */}
            <input
              type="radio"
              name="ai"
              checked={id === chosen?.id}
              onChange={() => {
                onChoose(id);
              }}
              className="absolute inset-0 size-full cursor-[inherit] opacity-0"
            />
            <Icon
              name={ai === "local" ? "laptop" : "cloud"}
              className="size-6 text-ink-soft group-has-checked:text-signal"
            />
            <span className="min-w-0 flex-1 basis-36 wrap-anywhere">
              <span className="block pr-8 font-semibold">{platform_name}</span>{" "}
              <span className="block text-small text-ink-soft">{model_name}</span>{" "}
              <span className="block pt-1 text-small">{whereThePhotoGoes(ai, platform_name)}</span>
            </span>
            <Icon
              name="check"
              className="absolute top-3.5 right-4 size-6 text-signal not-group-has-checked:invisible"
            />
          </label>
        ))}
      </fieldset>
      <div role="status">
        {state.name === "checking" && <p className="pt-3 text-ink-soft">Looking for your AIs…</p>}
        {state.name === "problem" && (
          <Notice tone="warn" className="mt-3">
            <strong className="font-semibold">{state.title}</strong> {state.advice}
          </Notice>
        )}
      </div>
    </section>
  );
}
