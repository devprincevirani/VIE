import { type AiModel } from "@vie/contracts";
import { ButtonLink } from "../../ui/button";
import { Notice } from "../../ui/notice";
import { EmptyState } from "../../ui/page";
import { describeLoading, whereThePhotoGoes } from "../ai-models/describe-ai";
import { ChoiceCard, ChoiceSection } from "./choice-cards";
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
  const loading = chosen && describeLoading(chosen);
  return (
    <ChoiceSection
      id={id}
      title="AI for your photos"
      link={{ href: "/ai-models", name: "Add or change AI" }}
      disabled={disabled}
      cardsClassName={state.name === "empty" ? "" : "min-h-34"}
      cards={items?.map(({ id, ai, platform_name, model_name, note }) => (
        <ChoiceCard
          key={id}
          group="ai"
          icon={ai === "local" ? "laptop" : "cloud"}
          title={platform_name}
          isChosen={id === chosen?.id}
          onChoose={() => {
            onChoose(id);
          }}
        >
          <span className="block text-small text-ink-soft">{model_name}</span>{" "}
          {note !== null && <span className="block pt-1 text-small">{note}</span>}{" "}
          <span className="block pt-1 text-small">{whereThePhotoGoes(ai, platform_name)}</span>
        </ChoiceCard>
      ))}
    >
      <div role="status">
        {state.name === "empty" && (
          <EmptyState text="VIE has no AI yet. Add one, and it can look at your photos.">
            <ButtonLink href="/ai-models" icon="plus">
              Add AI
            </ButtonLink>
          </EmptyState>
        )}
        {state.name === "checking" && <p className="pt-3 text-ink-soft">Looking for your AIs…</p>}
        {state.name === "ready" && loading !== null && (
          <p className="pt-3 text-ink-soft">{loading}</p>
        )}
        {state.name === "problem" && (
          <Notice tone="warn" className="mt-3">
            <strong className="font-semibold">{state.title}</strong> {state.advice}
          </Notice>
        )}
      </div>
    </ChoiceSection>
  );
}
