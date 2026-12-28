import type { AnswerData } from "@vie/contracts";
import { useState } from "react";
import { Card } from "../../ui/card";
import { Choice } from "../../ui/choice";
import { AnswerView } from "./answer-view";
import { CopyAndSave, SaveCsv, SaveJson } from "./copy-and-save";
import type { NumberedObject } from "./describe-analysis";
import type { Places } from "./find-places";
import { STAYS_IN_VIEW, useChosenRow } from "./use-chosen-row";

const PARTS = [
  ["answer", "Answer"],
  ["json", "JSON"],
] as const;

/** The answer to a person's own template, in words and exactly as they designed it. */
export function AnswerPanel({
  data,
  objects,
  places,
  selected,
  onSelect,
  fileName,
  className = "",
}: {
  data: AnswerData;
  /** Every box in the answer. Can be empty. */
  objects: NumberedObject[];
  places: Places;
  selected: number | null;
  /** null when there is no photo to show a box on. */
  onSelect: ((number: number | null) => void) | null;
  /** Without its ending. */
  fileName: string;
  className?: string;
}) {
  const [part, setPart] = useState<(typeof PARTS)[number][0]>("answer");
  const list = useChosenRow(selected);
  const json = JSON.stringify(data, null, 2);

  return (
    <section aria-labelledby="answer" className={className}>
      <Card className={`flex flex-col overflow-clip lg:h-full ${STAYS_IN_VIEW}`}>
        <h2 id="answer" className="sr-only">
          What the AI answered
        </h2>
        <div className="border-b border-line p-3.5">
          <Choice wide label="Show as" options={PARTS} value={part} onChange={setPart} />
        </div>
        {part === "answer" ? (
          <div
            ref={list}
            role="region"
            aria-label="Answer in words"
            // An answer without places has no buttons, and the arrow keys must still scroll it.
            tabIndex={0}
            className="min-h-0 flex-1 p-4 -outline-offset-3 lg:overflow-y-auto"
          >
            <AnswerView data={data} places={places} selected={selected} onSelect={onSelect} />
          </div>
        ) : (
          <CopyAndSave label="Answer as JSON" json={json}>
            <SaveJson json={json} fileName={fileName} />
            {objects.length > 0 && <SaveCsv objects={objects} fileName={fileName} />}
          </CopyAndSave>
        )}
      </Card>
    </section>
  );
}
