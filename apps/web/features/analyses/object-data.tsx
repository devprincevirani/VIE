import type { AnalysisObject } from "@vie/contracts";
import { CopyAndSave, SaveCsv } from "./copy-and-save";
import type { NumberedObject } from "./describe-analysis";

/** The objects as other software gets them. */
export function ObjectData({
  objects,
  fileName,
}: {
  objects: NumberedObject[];
  /** For the file, without its ending. */
  fileName: string;
}) {
  const json = JSON.stringify(
    objects.map(({ object }): AnalysisObject => object),
    null,
    2,
  );
  return (
    <CopyAndSave label="Objects as JSON" json={json}>
      <SaveCsv objects={objects} fileName={fileName} />
    </CopyAndSave>
  );
}
