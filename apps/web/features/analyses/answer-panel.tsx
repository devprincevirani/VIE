import type { AnswerData } from "@vie/contracts";
import { useState } from "react";
import { Card } from "../../ui/card";
import { Choice } from "../../ui/choice";
import { AnswerView } from "./answer-view";
import { CopyAndSave, SaveJson } from "./copy-and-save";

const PARTS = [
  ["answer", "Answer"],
  ["json", "JSON"],
] as const;

/** Keeps what gets the focus out from under the photo and the menu, which stay in view on a phone. */
const STAYS_IN_VIEW =
  "max-lg:**:scroll-mb-20 max-lg:[@media(min-height:36rem)]:**:scroll-mt-[calc(min(50svh,20rem)+4rem)] lg:**:scroll-mt-12";

/** The answer to a template without any place on the photo, such as a receipt. */
export function AnswerPanel({
  data,
  fileName,
  className = "",
}: {
  data: AnswerData;
  /** Without its ending. */
  fileName: string;
  className?: string;
}) {
  const [part, setPart] = useState<(typeof PARTS)[number][0]>("answer");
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
            role="region"
            aria-label="Answer in words"
            // It has no buttons, and the arrow keys must still scroll it.
            tabIndex={0}
            className="min-h-0 flex-1 p-4 -outline-offset-3 lg:overflow-y-auto"
          >
            <AnswerView data={data} />
          </div>
        ) : (
          <CopyAndSave label="Answer as JSON" json={json}>
            <SaveJson json={json} fileName={fileName} />
          </CopyAndSave>
        )}
      </Card>
    </section>
  );
}
