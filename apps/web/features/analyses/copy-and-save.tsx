import { Button } from "../../ui/button";
import type { NumberedObject } from "./describe-analysis";
import { makeCsv } from "./make-csv";
import type { Checks } from "./use-checks";
import { useCopy } from "./use-copy";

/** Data as other software gets it, with buttons to take it along. */
export function CopyAndSave({
  label,
  json,
  children,
}: {
  /** Tells a screen reader what the text is. */
  label: string;
  json: string;
  /** Buttons that save a file. */
  children: React.ReactNode;
}) {
  const { element, ...copying } = useCopy<HTMLPreElement>(json);
  return (
    <>
      <pre
        ref={element}
        role="region"
        aria-label={label}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-auto p-4 text-small -outline-offset-3 max-lg:max-h-[60svh]"
      >
        {json}
      </pre>
      <CopyBar {...copying}>{children}</CopyBar>
    </>
  );
}

/** The button for useCopy, and how it went. */
export function CopyBar({
  copied,
  copy,
  children,
}: Omit<ReturnType<typeof useCopy>, "element"> & {
  /** More buttons. */
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap gap-2 border-t border-line p-3">
      <Button icon="copy" className="flex-1" onClick={() => void copy()}>
        {copied === "yes" ? "Copied" : "Copy"}
      </Button>
      {children}
      {/* It is always there, because a screen reader only reads a change. */}
      <p role="status" className={copied === "refused" ? "basis-full text-small" : "sr-only"}>
        {copied === "yes" && "Copied"}
        {copied === "refused" &&
          "This browser does not let VIE copy. The text is selected, so you can copy it yourself."}
      </p>
    </div>
  );
}

export function SaveJson({ json, fileName }: { json: string; fileName: string }) {
  return (
    <Button
      icon="download"
      className="flex-1"
      onClick={() => {
        save([json], "application/json", `${fileName}.json`);
      }}
    >
      Save JSON
    </Button>
  );
}

export function SaveCsv({
  objects,
  checks,
  fileName,
}: {
  objects: NumberedObject[];
  /** What a person said about the objects. */
  checks?: Checks;
  fileName: string;
}) {
  return (
    <Button
      icon="download"
      className="flex-1"
      onClick={() => {
        // The mark at the start tells Excel that the text is UTF-8.
        save(["\uFEFF", makeCsv(objects, checks)], "text/csv", `${fileName}.csv`);
      }}
    >
      Save CSV
    </Button>
  );
}

function save(content: string[], type: string, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(content, { type }));
  link.download = name;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(link.href);
  }, 1_000);
}
