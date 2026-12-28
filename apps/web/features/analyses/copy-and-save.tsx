import { useRef, useState } from "react";
import { Button } from "../../ui/button";
import type { NumberedObject } from "./describe-analysis";
import { makeCsv } from "./make-csv";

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
  const text = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState<"yes" | "refused" | null>(null);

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
        aria-label={label}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-auto p-4 text-small -outline-offset-3 max-lg:max-h-[60svh]"
      >
        {json}
      </pre>
      <div className="flex flex-wrap gap-2 border-t border-line p-3">
        <Button icon="copy" className="flex-1" onClick={() => void copy()}>
          {copied === "yes" ? "Copied" : "Copy"}
        </Button>
        {children}
        <p role="status" className={copied === "refused" ? "basis-full text-small" : "sr-only"}>
          {copied === "yes" && "Copied"}
          {copied === "refused" &&
            "This browser does not let VIE copy. The text is selected, so you can copy it yourself."}
        </p>
      </div>
    </>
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

export function SaveCsv({ objects, fileName }: { objects: NumberedObject[]; fileName: string }) {
  return (
    <Button
      icon="download"
      className="flex-1"
      onClick={() => {
        // The mark at the start tells Excel that the text is UTF-8.
        save(["\uFEFF", makeCsv(objects)], "text/csv", `${fileName}.csv`);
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
