import type { Analysis, AnalysisObject } from "@vie/contracts";
import { useState } from "react";
import { Card } from "../../ui/card";
import { Choice } from "../../ui/choice";
import { CopyAndSave, SaveCsv, SaveJson } from "./copy-and-save";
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
  analysis: Analysis;
  /** The answer to a template, exactly as the person designed it. null shows the objects. */
  answerJson: string | null;
}

/** The objects for a person, for a file, and for other software. It needs the width of the page. */
export function ObjectData({ objects, checks, fileName, analysis, answerJson }: ObjectDataProps) {
  const [form, setForm] = useState<(typeof FORMS)[number][0]>("table");
  const saveCsv = <SaveCsv objects={objects} checks={checks} fileName={fileName} />;
  return (
    <Card className="flex flex-col overflow-clip">
      <div className="border-b border-line p-3.5">
        <Choice label="Data as" options={FORMS} value={form} onChange={setForm} />
      </div>
      {form === "table" && (
        <>
          <DataTable objects={objects} checks={checks} />
          <div className="flex flex-wrap border-t border-line p-3 sm:*:flex-none">{saveCsv}</div>
        </>
      )}
      {form === "json" && (
        // The answer of the AI itself. What a person checked is not in it.
        <CopyAndSave
          label={answerJson === null ? "Objects as JSON" : "Answer as JSON"}
          json={
            answerJson ??
            JSON.stringify(
              objects.map(({ object }): AnalysisObject => object),
              null,
              2,
            )
          }
        >
          {answerJson !== null && <SaveJson json={answerJson} fileName={fileName} />}
          {saveCsv}
        </CopyAndSave>
      )}
      {form === "software" && (
        <UseInSoftware
          analysis={analysis}
          fileName={fileName}
          hasChecks={objects.some(({ object }) => checks.has(object.id))}
        />
      )}
    </Card>
  );
}
