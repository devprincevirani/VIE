import type { AnalysisObject, AnalysisSummary } from "@vie/contracts";
import { useState } from "react";
import { Icon } from "../../ui/icon";
import { Stage } from "../../ui/stage";
import { readable } from "../analyses/describe-analysis";
import { useNewestResult } from "./use-newest-result";

const ROWS = 5;
/** The box of a floor or a wall would hide the others. */
const LARGEST_BOX = 0.2;
const TABLE_HEIGHT = 1.45;

const percent = (share: number) => `${share * 100}%`;

/**
 * Shows what VIE does as three layers: a photo, the boxes and the data. They come from the newest
 * result, and stay plain without one. A person can turn them like an object. A screen reader hears
 * only the name of the picture, because the words in it are an example.
 */
export function ExampleStage({ analyses }: { analyses: AnalysisSummary[] }) {
  const result = useNewestResult(analyses);
  const { width, height } = result?.image ?? {};
  return (
    <Stage
      bare
      canSpin
      label="A photo, the objects in it and the data, as layers in 3D. The arrow keys turn them."
      mode="3d"
      ratio={width && height ? width / height : 4 / 3}
      start={{ x: 3, y: -52 }}
      depth="25rem"
      pivot={TABLE_HEIGHT / 2}
      scale={0.68}
      shift="2cqw"
      tools={<p className="flex-1 text-right text-small">Drag to turn</p>}
      className="h-full"
    >
      <PhotoLayer key={result?.image.id} address={result?.image.display_url ?? null} />
      <div
        aria-hidden="true"
        className="stage-layer inset-0 border border-card"
        style={{ "--height": 0.72 } as React.CSSProperties}
      >
        {result?.objects
          .filter(({ box }) => box.width * box.height < LARGEST_BOX)
          .map(({ id, box }) => (
            <span
              key={id}
              className="absolute border-2 border-signal bg-signal/15"
              style={{
                left: percent(box.x),
                top: percent(box.y),
                width: percent(box.width),
                height: percent(box.height),
              }}
            />
          ))}
      </div>
      <Table rows={result ? countLabels(result.objects) : null} />
      <div
        aria-hidden="true"
        className="stage-back inset-0 rounded-code border border-edge bg-card"
        style={{ "--height": TABLE_HEIGHT } as React.CSSProperties}
      />
    </Stage>
  );
}

function PhotoLayer({ address }: { address: string | null }) {
  const [isBroken, setIsBroken] = useState(false);
  return (
    <div
      aria-hidden="true"
      className="stage-layer inset-0 grid place-items-center overflow-hidden rounded-code bg-idle-band text-ink-soft shadow-lift"
    >
      {address === null || isBroken ? (
        <Icon name="photo" className="size-1/4" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- The Image service already resized it.
        <img
          src={address}
          alt=""
          draggable={false}
          className="size-full"
          onError={() => {
            setIsBroken(true);
          }}
        />
      )}
    </div>
  );
}

/** Without rows it shows only the lines of a table. */
function Table({ rows }: { rows: [label: string, count: number][] | null }) {
  return (
    <div
      aria-hidden="true"
      className="stage-layer inset-0 grid auto-rows-fr overflow-hidden backface-hidden rounded-code border border-edge bg-card px-[6%] py-[3%] text-[length:clamp(0.75rem,4.2cqh,1.25rem)] leading-tight text-ink shadow-lift"
      style={{ "--height": TABLE_HEIGHT } as React.CSSProperties}
    >
      {(rows ?? Array.from({ length: ROWS }, () => null)).map((row, index) => (
        <div
          key={row?.[0] ?? index}
          className="flex items-center justify-between gap-3 border-t border-line first:border-t-0"
        >
          {row && (
            <>
              <span className="truncate font-semibold">{readable(row[0])}</span>
              <span className="tabular-nums">{row[1]}</span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/** The most common labels first. */
function countLabels(objects: AnalysisObject[]): [label: string, count: number][] {
  return [...Map.groupBy(objects, ({ label }) => label)]
    .map(([label, same]): [string, number] => [label, same.length])
    .toSorted(([a, some], [b, others]) => others - some || a.localeCompare(b))
    .slice(0, ROWS);
}
