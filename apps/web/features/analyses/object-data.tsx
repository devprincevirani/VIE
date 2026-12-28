import type { AnalysisObject } from "@vie/contracts";
import { useState } from "react";
import { Choice } from "../../ui/choice";
import { CopyAndSave, SaveCsv } from "./copy-and-save";
import { DataTable } from "./data-table";
import type { NumberedObject } from "./describe-analysis";
import type { Checks } from "./use-checks";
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
  const saveCsv = <SaveCsv objects={objects} checks={checks} fileName={fileName} />;
  return (
    <>
      <div className="border-b border-line px-3.5 py-3">
        <Choice wide label="Data as" options={FORMS} value={form} onChange={setForm} />
      </div>
      {form === "table" && (
        <>
          <DataTable objects={objects} checks={checks} />
          <div className="flex border-t border-line p-3">{saveCsv}</div>
        </>
      )}
      {form === "json" && (
        // The answer of the AI itself. What a person checked is not in it.
        <CopyAndSave
          label="Objects as JSON"
          json={JSON.stringify(
            objects.map(({ object }): AnalysisObject => object),
            null,
            2,
          )}
        >
          {saveCsv}
        </CopyAndSave>
      )}
      {form === "software" && (
        <UseInSoftware
          analysisId={analysisId}
          hasChecks={objects.some(({ object }) => checks.has(object.id))}
        />
      )}
    </>
  );
}
