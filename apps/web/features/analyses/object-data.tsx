import type { AnalysisObject } from "@vie/contracts";
import { useState } from "react";
import { Button } from "../../ui/button";
import { Choice } from "../../ui/choice";
import { CopyAnswer, CopyButton } from "./copy-button";
import { DataTable } from "./data-table";
import type { NumberedObject } from "./describe-analysis";
import { makeCsv } from "./make-csv";
import type { Checks } from "./use-checks";
import { useCopy } from "./use-copy";
import { UseInSoftware } from "./use-in-software";

const FORMS = [
  ["table", "Table"],
  ["json", "JSON"],
  ["software", "Use in software"],
] as const;

interface ObjectDataProps {
  objects: NumberedObject[];
  /** What a person said about the objects. */
  checks: Checks;
  /** For the file, without its ending. */
  fileName: string;
  analysisId: string;
}

/** The objects for a person, for a file, and for other software. */
export function ObjectData({ objects, checks, fileName, analysisId }: ObjectDataProps) {
  const [form, setForm] = useState<(typeof FORMS)[number][0]>("table");
  const saveButton = (
    <Button
      icon="download"
      className="flex-1"
      onClick={() => {
        save(makeCsv(objects, checks), `${fileName}.csv`);
      }}
    >
      Save CSV
    </Button>
  );

  return (
    <>
      <div className="border-b border-line px-3.5 py-3">
        <Choice wide label="Data as" options={FORMS} value={form} onChange={setForm} />
      </div>
      {form === "table" && (
        <>
          <DataTable objects={objects} checks={checks} />
          <div className="flex border-t border-line p-3">{saveButton}</div>
        </>
      )}
      {form === "json" && <Json objects={objects}>{saveButton}</Json>}
      {form === "software" && (
        <UseInSoftware
          analysisId={analysisId}
          hasChecks={objects.some(({ object }) => checks.has(object.id))}
        />
      )}
    </>
  );
}

/** The answer of the AI itself, as other software gets it. */
function Json({ objects, children }: { objects: NumberedObject[]; children: React.ReactNode }) {
  const json = JSON.stringify(
    objects.map(({ object }): AnalysisObject => object),
    null,
    2,
  );
  const { element, copied, copy } = useCopy<HTMLPreElement>(json);
  return (
    <>
      <pre
        ref={element}
        role="region"
        aria-label="Objects as JSON"
        tabIndex={0}
        className="min-h-0 flex-1 overflow-auto p-4 text-small -outline-offset-3 max-lg:max-h-[60svh]"
      >
        {json}
      </pre>
      <div className="flex flex-wrap gap-2 border-t border-line p-3">
        <CopyButton copied={copied} copy={copy} />
        {children}
        <CopyAnswer copied={copied} />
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
