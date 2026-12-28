export const TONES = {
  idle: "bg-idle-band text-idle-ink",
  ok: "bg-ok-band text-ok-ink",
  warn: "bg-warn-band text-warn-ink",
  bad: "bg-bad-band text-bad-ink",
  signal: "bg-signal-band text-signal-ink",
};
export type Tone = keyof typeof TONES;

/** A message on the page. Put it in an element with a role when it can appear later. */
export function Notice({
  tone = "idle",
  className = "",
  ...props
}: { tone?: Tone } & React.ComponentProps<"p">) {
  return (
    <p {...props} className={`rounded-control p-4 wrap-anywhere ${TONES[tone]} ${className}`} />
  );
}

/** One or two words about the state of something. The words must be enough without the color. */
export function Badge({ tone = "idle", children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-code px-2 py-0.5 text-small font-semibold whitespace-nowrap ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

/** The answer of a whole page, such as "Everything is working". */
export function Band({
  tone,
  className = "",
  ...props
}: { tone: Tone } & React.ComponentProps<"div">) {
  return (
    <div
      {...props}
      className={`rounded-panel p-5 transition-colors duration-200 sm:p-8 ${TONES[tone]} ${className}`}
    />
  );
}
