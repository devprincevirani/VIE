import { IS_HOSTED } from "../../lib/where-vie-runs";
import { CopyBar } from "./copy-and-save";
import { useCopy } from "./use-copy";

const CODE = "rounded-code bg-idle-band p-3 text-small wrap-anywhere whitespace-pre-wrap";

/** How other software gets this result. It opens after a press, so there is always a browser. */
export function UseInSoftware({
  analysisId,
  hasChecks,
}: {
  analysisId: string;
  hasChecks: boolean;
}) {
  const address = `${window.location.origin}/api/v1/analyses/${analysisId}`;
  // curl then asks for the password. Any user name is fine.
  const example = IS_HOSTED ? `curl --user vie ${address}` : `curl ${address}`;
  const { element, ...copying } = useCopy<HTMLElement>(example);
  return (
    <>
      <div
        role="region"
        aria-label="Use in software"
        tabIndex={0}
        className="grid min-h-0 flex-1 content-start gap-3 overflow-auto p-4 -outline-offset-3"
      >
        <p>Your software can get this result from VIE as JSON. This is its address:</p>
        <code className={CODE}>{address}</code>
        <p>Try it in Terminal:</p>
        <code ref={element} className={CODE}>
          {example}
        </code>
        <p className="text-small text-ink-soft">
          {IS_HOSTED
            ? "It asks for the password of this VIE."
            : "For now, VIE answers only on this computer."}{" "}
          Keys for other companies come later.
          {hasChecks && " Your own checks are not in this answer yet. Save CSV has them."}
        </p>
      </div>
      <CopyBar {...copying} />
    </>
  );
}
