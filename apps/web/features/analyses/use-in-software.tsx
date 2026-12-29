import type { Analysis } from "@vie/contracts";
import { CopyBar, SaveJson } from "./copy-and-save";
import { useCopy } from "./use-copy";

/** What other software will get for this result. It opens after a press, so there is always a browser. */
export function UseInSoftware({
  analysis,
  fileName,
  hasChecks,
}: {
  analysis: Analysis;
  /** For the file, without its ending. */
  fileName: string;
  hasChecks: boolean;
}) {
  const json = JSON.stringify(analysis, null, 2);
  const { element, ...copying } = useCopy<HTMLPreElement>(json);
  return (
    <>
      <div
        role="region"
        aria-label="Use in software"
        tabIndex={0}
        className="grid min-h-0 flex-1 content-start gap-3 overflow-auto p-4 -outline-offset-3 max-lg:max-h-[60svh]"
      >
        <p className="max-w-[62ch]">
          VIE asks for a login, so a program needs its own key to get this result. Keys for programs
          come later. Until then, copy or save the JSON here.
        </p>
        <p>This will be the address:</p>
        <code className="rounded-code bg-idle-band p-3 text-small wrap-anywhere">
          {`${window.location.origin}/api/v1/analyses/${analysis.id}`}
        </code>
        <p>
          And this will be the answer:
          {hasChecks && " Your own checks are not in it yet. Save CSV has them."}
        </p>
        <pre
          ref={element}
          className="rounded-code bg-idle-band p-3 text-small whitespace-pre-wrap wrap-anywhere"
        >
          {json}
        </pre>
      </div>
      <CopyBar {...copying}>
        <SaveJson json={json} fileName={fileName} />
      </CopyBar>
    </>
  );
}
