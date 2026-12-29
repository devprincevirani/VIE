import { type RecognitionProfile } from "@vie/contracts";
import { useState } from "react";
import { Button } from "../../ui/button";
import { Notice } from "../../ui/notice";
import { useIsAdmin } from "../accounts/account";
import { ChoiceCard, ChoiceSection } from "./choice-cards";
import { type TemplateState } from "./use-chosen-template";

/** More of them would push the choice of AI far down. */
const FEW = 6;

interface TemplatePickerProps {
  /** For a link that brings a person here. */
  id: string;
  /** null until the first answer. */
  items: RecognitionProfile[] | null;
  chosen: RecognitionProfile | null;
  state: TemplateState;
  /** The address of the page names a template that does not exist. */
  isLinkWrong: boolean;
  /** Something that helps with this choice, or null. */
  hint: string | null;
  disabled: boolean;
  onChoose: (id: string) => void;
}

/** Says what VIE looks for in the photo. */
export function TemplatePicker({
  id,
  items,
  chosen,
  state,
  isLinkWrong,
  hint,
  disabled,
  onChoose,
}: TemplatePickerProps) {
  const isAdmin = useIsAdmin();
  const [showsAll, setShowsAll] = useState(false);
  // The chosen one is always there, so nobody has to search for it.
  const shown = items?.filter((item, index) => showsAll || index < FEW || item === chosen);
  return (
    <ChoiceSection
      id={id}
      title="What should VIE look for?"
      link={{
        href: "/templates",
        name: isAdmin ? "Make or change templates" : "See all templates",
      }}
      disabled={disabled}
      cardsClassName="min-h-20"
      cards={shown?.map((item) => (
        <ChoiceCard
          key={item.id}
          group="template"
          icon={item.task.type === "detect" ? "photo" : "blocks"}
          title={item.name}
          isChosen={item === chosen}
          onChoose={() => {
            onChoose(item.id);
          }}
        >
          <span className="block truncate text-small text-ink-soft">{item.description}</span>
        </ChoiceCard>
      ))}
    >
      {items && items.length > FEW && (
        <Button
          tone="quiet"
          className="-mx-4 mt-1"
          onClick={() => {
            setShowsAll(!showsAll);
          }}
        >
          {showsAll ? "Show fewer" : `Show all ${items.length} templates`}
        </Button>
      )}
      <div role="status">
        {state.name === "checking" && (
          <p className="pt-3 text-ink-soft">Looking for your templates…</p>
        )}
        {state.name === "problem" && (
          <Notice tone="warn" className="mt-3">
            <strong className="font-semibold">{state.title}</strong> {state.advice}
          </Notice>
        )}
        {isLinkWrong && chosen && (
          <Notice className="mt-3">
            {`The template in this link does not exist. VIE chose ${chosen.name}.`}
          </Notice>
        )}
        {hint !== null && <p className="pt-3 text-small text-ink-soft">{hint}</p>}
      </div>
    </ChoiceSection>
  );
}
