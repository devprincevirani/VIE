import type { AnalysisObject } from "@vie/contracts";
import { useRef, useState } from "react";
import { Button } from "../../ui/button";
import type { NumberedObject } from "./describe-analysis";
import { makeCsv } from "./make-csv";

/** The objects as other software gets them. */
export function ObjectData({
  objects,
  fileName,
}: {
  objects: NumberedObject[];
  /** For the file, without its ending. */
  fileName: string;
}) {
  const text = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState<"yes" | "refused" | null>(null);
  const json = JSON.stringify(
    objects.map(({ object }): AnalysisObject => object),
    null,
    2,
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json);
      setCopied("yes");
    } catch {
      // Also when the address of VIE is not a safe one. The browser then has no clipboard for it.
      if (text.current) window.getSelection()?.selectAllChildren(text.current);
      setCopied("refused");
    }
  };

  return (
    <>
      <pre
        ref={text}
        role="region"
        aria-label="Objects as JSON"
        tabIndex={0}
        className="min-h-0 flex-1 overflow-auto p-4 text-small -outline-offset-3 max-lg:max-h-[60svh]"
      >
        {json}
      </pre>
      <div className="flex flex-wrap gap-2 border-t border-line p-3">
        <Button icon="copy" className="flex-1" onClick={() => void copy()}>
          {copied === "yes" ? "Copied" : "Copy"}
        </Button>
        <Button
          icon="download"
          className="flex-1"
          onClick={() => {
            save(makeCsv(objects), `${fileName}.csv`);
          }}
        >
          Save CSV
        </Button>
        <p role="status" className={copied === "refused" ? "basis-full text-small" : "sr-only"}>
          {copied === "yes" && "Copied"}
          {copied === "refused" &&
            "This browser does not let VIE copy. The text is selected, so you can copy it yourself."}
        </p>
      </div>
    </>
  );
}

function save(csv: string, name: string) {
  const link = document.createElement("a");
  // The mark at the start tells Excel that the text is UTF-8.
  link.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv" }));
  link.download = name;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(link.href);
  }, 1_000);
}
