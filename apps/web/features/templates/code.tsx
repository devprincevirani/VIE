/** A piece of JSON, or the name of a field, in a sentence or a list. */
export function Code({ children }: { children: string }) {
  return (
    <code className="rounded-code bg-idle-band box-decoration-clone px-1.5 py-0.5 font-mono text-small text-idle-ink wrap-anywhere">
      {children}
    </code>
  );
}
