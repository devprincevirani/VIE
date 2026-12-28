import { type Tone, TONES } from "./notice";

/** The space for one page. The menu is outside of it. */
export function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-page px-4 pt-2 pb-10 sm:px-8 sm:pt-6">{children}</main>
  );
}

export function PageTitle({
  title,
  intro,
  tone,
  live = false,
  children,
}: {
  title: string;
  intro?: React.ReactNode;
  /** Shows the title as a band in this color, for example when something failed. */
  tone?: Tone | undefined;
  /** True when the title can change. A screen reader then says the new one. */
  live?: boolean;
  /** Buttons for the whole page. */
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`flex flex-wrap items-end justify-between gap-x-8 gap-y-3 ${tone ? `mb-5 rounded-panel p-5 sm:p-8 ${TONES[tone]}` : "pb-5"}`}
    >
      <div className="min-w-0" {...(live && { role: "status", "aria-atomic": true })}>
        <h1 className="text-page font-bold text-balance wrap-break-word">{title}</h1>
        {intro !== undefined && (
          <p
            className={`max-w-[62ch] pt-1.5 text-pretty wrap-anywhere ${tone ? "" : "text-ink-soft"}`}
          >
            {intro}
          </p>
        )}
      </div>
      {children && <div className="flex flex-wrap gap-2.5">{children}</div>}
    </div>
  );
}

/** Names with their values, such as "Total time, 11 s". */
export function Facts({
  facts,
  big = false,
}: {
  facts: (readonly [name: string, value: React.ReactNode])[];
  /** For a few important numbers. */
  big?: boolean;
}) {
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-4">
      {facts.map(([name, value]) => (
        <div key={name}>
          <dt className="text-small text-ink-soft">{name}</dt>
          <dd className={big ? "text-page font-bold tabular-nums" : "font-semibold wrap-anywhere"}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Shown when there is nothing yet, with what to do next. */
export function EmptyState({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <div className="grid justify-items-center gap-4 rounded-panel bg-card px-5 py-12 text-center">
      <p className="text-lead text-balance">{text}</p>
      {children}
    </div>
  );
}

/** Gray lines in the place of something that still loads. */
export function Loading({ lines = 3 }: { lines?: number }) {
  return (
    <div role="status" className="grid gap-3.5 rounded-panel bg-card p-5">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: lines }, (_, line) => (
        <span
          key={line}
          aria-hidden="true"
          className="h-4 rounded-code bg-idle-band"
          style={{ width: `${90 - ((line * 25) % 60)}%` }}
        />
      ))}
    </div>
  );
}
