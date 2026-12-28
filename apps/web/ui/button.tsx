import Link from "next/link";
import { Icon, type IconName } from "./icon";

const TONES = {
  /** The one main action of a page or a card. */
  solid:
    "border-transparent bg-signal text-on-signal not-aria-disabled:hover:bg-signal-press aria-disabled:bg-idle-band aria-disabled:text-idle-ink",
  outline:
    "border-edge bg-card text-ink not-aria-disabled:hover:border-ink aria-disabled:text-ink-soft",
  /** For small actions next to others. */
  quiet:
    "border-transparent text-ink not-aria-disabled:hover:bg-idle-band aria-disabled:text-ink-soft",
  /** Deletes something for good. */
  danger: "border-transparent bg-bad-band text-bad-ink aria-disabled:opacity-60",
};
const SIZES = {
  normal: "min-h-11 px-4",
  large: "min-h-13 px-[min(1.5rem,6vw)] text-lead",
  /** Only an icon. Give the button an aria-label. */
  icon: "size-11",
};

interface Look {
  tone?: keyof typeof TONES;
  size?: keyof typeof SIZES;
  icon?: IconName;
}

function style({ tone = "outline", size = "normal" }: Look, more = ""): string {
  return `inline-flex cursor-pointer items-center justify-center gap-2 rounded-control border font-semibold transition-[background-color,border-color,translate] duration-150 not-aria-disabled:active:translate-y-px aria-disabled:cursor-default ${TONES[tone]} ${SIZES[size]} ${more}`;
}

interface ButtonProps extends Look, Omit<React.ComponentProps<"button">, "disabled"> {
  /** It cannot be used now. It keeps the focus, so a person with a keyboard does not lose their place. */
  blocked?: boolean;
}

export function Button({
  tone,
  size,
  icon,
  blocked = false,
  className,
  children,
  onClick,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      {...(blocked && { "aria-disabled": true })}
      onClick={(event) => {
        if (blocked) event.preventDefault();
        else onClick?.(event);
      }}
      className={style({ ...(tone && { tone }), ...(size && { size }) }, className)}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function ButtonLink({
  tone,
  size,
  icon,
  className,
  children,
  ...props
}: Look & React.ComponentProps<typeof Link>) {
  return (
    <Link {...props} className={style({ ...(tone && { tone }), ...(size && { size }) }, className)}>
      {icon && <Icon name={icon} />}
      {children}
    </Link>
  );
}

/** A link between other words or controls. */
export const TEXT_LINK =
  "inline-flex min-h-11 items-center rounded-code font-semibold underline decoration-1 underline-offset-4 hover:decoration-2";
