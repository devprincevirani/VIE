import { useId } from "react";
import { ButtonLink } from "../../ui/button";
import { Icon, type IconName } from "../../ui/icon";

/** A question on the page Analyze, with a card for each answer and a page to change them. */
export function ChoiceSection({
  id,
  title,
  link,
  disabled,
  cardsClassName,
  cards,
  children,
}: {
  /** For a link that brings a person here. */
  id: string;
  title: string;
  /** null when this person can change nothing there. */
  link: { href: string; name: string } | null;
  disabled: boolean;
  /** Use a "min-h" of about one card, so what is below hardly moves when the list arrives. */
  cardsClassName: string;
  cards: React.ReactNode;
  /** What stands below the cards. */
  children: React.ReactNode;
}) {
  const titleId = useId();
  return (
    <section id={id} tabIndex={-1} className="scroll-mt-4 outline-none">
      <div className="flex flex-wrap items-center justify-between gap-x-4 pb-2">
        <h2 id={titleId} className="text-title font-bold">
          {title}
        </h2>
        {link && (
          <ButtonLink tone="quiet" href={link.href} className="-mx-4">
            {link.name}
          </ButtonLink>
        )}
      </div>
      <fieldset
        disabled={disabled}
        aria-labelledby={titleId}
        className={`grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-3 disabled:opacity-60 ${cardsClassName}`}
      >
        {cards}
      </fieldset>
      {children}
    </section>
  );
}

export function ChoiceCard({
  group,
  icon,
  title,
  isChosen,
  onChoose,
  children,
}: {
  /** The same for all cards of one question. */
  group: string;
  icon: IconName;
  title: string;
  isChosen: boolean;
  onChoose: () => void;
  children: React.ReactNode;
}) {
  return (
    <label className="group relative flex cursor-pointer flex-wrap items-start gap-x-4 gap-y-1 rounded-panel border-2 border-line bg-card px-4 py-3.5 transition-colors duration-150 hover:border-edge has-checked:border-signal has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus has-disabled:cursor-default">
      {/* It covers the card, so a click or a finger anywhere on the card reaches it. */}
      <input
        type="radio"
        name={group}
        checked={isChosen}
        onChange={onChoose}
        className="absolute inset-0 size-full cursor-[inherit] opacity-0"
      />
      <Icon name={icon} className="size-6 text-ink-soft group-has-checked:text-signal" />
      <span className="min-w-0 flex-1 basis-36 wrap-anywhere">
        <span className="block pr-8 font-semibold">{title}</span> {children}
      </span>
      <Icon
        name="check"
        className="absolute top-3.5 right-4 size-6 text-signal not-group-has-checked:invisible"
      />
    </label>
  );
}
