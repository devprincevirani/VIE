import { useId } from "react";
import { Icon, type IconName } from "./icon";

export interface DropdownOption {
  key: string;
  name: React.ReactNode;
  /** How many things it stands for. */
  count?: number;
  isOn: boolean;
  onChoose: () => void;
}

export interface DropdownGroup {
  /** null for options that belong to no group, such as "All". */
  title: string | null;
  options: DropdownOption[];
}

/** What a button opens: next to it, where there is more room. An old browser shows it in the middle. */
export const popupStyle = (align: "left" | "right"): string =>
  `${align === "left" ? "supports-[position-area:bottom]:[position-area:bottom_span-right]" : "supports-[position-area:bottom]:[position-area:bottom_span-left]"} m-auto max-h-[min(38rem,calc(100%-1.5rem))] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-panel border border-line bg-card p-1.5 text-ink shadow-lift supports-[position-area:bottom]:inset-auto supports-[position-area:bottom]:w-[anchor-size(width)] supports-[position-area:bottom]:min-w-60 supports-[position-area:bottom]:my-1.5 supports-[position-area:bottom]:mr-0 supports-[position-area:bottom]:ml-0 supports-[position-area:bottom]:[position-try:most-height_flip-block]`;

/**
 * A button that opens a list of options, for choices that would fill the page as buttons. The browser
 * itself closes it with Escape, with a press next to it and after a choice, and shows it above
 * everything else.
 */
export function Dropdown({
  icon,
  groups,
  isOn = false,
  align = "left",
  className = "",
  children,
}: {
  icon: IconName;
  groups: DropdownGroup[];
  /** Something other than the normal option is chosen. */
  isOn?: boolean;
  /** The side on which the button and the list start together. */
  align?: "left" | "right";
  className?: string;
  /** The words on the button. */
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        className={`flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-control border px-3 text-left font-semibold transition-colors duration-150 ${isOn ? "border-signal bg-signal-band text-signal-ink" : "border-edge bg-card hover:border-ink"} ${className}`}
      >
        <Icon name={icon} />
        <span className="min-w-0 flex-1 wrap-anywhere">{children}</span>
        <Icon name="chevron" className="size-4.5" />
      </button>
      <div id={id} popover="auto" className={popupStyle(align)}>
        {groups.map((group) => (
          <Options key={group.title} menuId={id} {...group} />
        ))}
      </div>
    </>
  );
}

function Options({ title, options, menuId }: DropdownGroup & { menuId: string }) {
  const titleId = useId();
  return (
    <div role="group" {...(title !== null && { "aria-labelledby": titleId })}>
      {title !== null && (
        <p id={titleId} className="px-2.5 pt-2.5 pb-1 text-small wrap-anywhere text-ink-soft">
          {title}
        </p>
      )}
      {options.map(({ key, name, count, isOn, onChoose }) => (
        <button
          key={key}
          type="button"
          aria-pressed={isOn}
          popoverTarget={menuId}
          popoverTargetAction="hide"
          onClick={onChoose}
          className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-control px-2.5 text-left font-semibold -outline-offset-2 hover:bg-idle-band aria-pressed:bg-signal-band aria-pressed:text-signal-ink pointer-fine:min-h-9"
        >
          <Icon name="check" className={`size-4.5 ${isOn ? "" : "invisible"}`} />
          <span className="min-w-0 flex-1 wrap-anywhere">{name}</span>{" "}
          {count !== undefined && <span className="font-normal tabular-nums">{count}</span>}
        </button>
      ))}
    </div>
  );
}
