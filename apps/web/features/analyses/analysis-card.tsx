"use client";

import type { AnalysisSummary, Image } from "@vie/contracts";
import { useEffect, useState } from "react";
import { PhotoCard } from "../../ui/card";
import { isFinished } from "./describe-analysis";
import { getImage } from "./follow-analysis";

const time = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
const dayAndTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** One analysis in a list of photos. */
export function AnalysisCard({
  analysis,
  withDay = false,
}: {
  analysis: AnalysisSummary;
  /** For a list that does not show the day in another place. */
  withDay?: boolean;
}) {
  const clock = withDay ? dayAndTime : time;
  return (
    <PhotoCard
      href={`/analyses/${analysis.id}`}
      photo={<Thumbnail key={String(isFinished(analysis))} imageId={analysis.image_id} />}
      title={describeSummary(analysis)}
      detail={
        <>
          <time dateTime={analysis.created_at}>{clock.format(new Date(analysis.created_at))}</time>,{" "}
          {analysis.ai_name}
          {/* The title already says what the template that comes with VIE did. */}
          {analysis.task !== "detect" && `, ${analysis.profile_name}`}
        </>
      }
    />
  );
}

function describeSummary({ status, object_count, task }: AnalysisSummary): string {
  switch (status) {
    case "queued":
    case "running":
      return "Still working";
    case "completed":
      if (task === "extract") return "Answer ready";
      if (object_count === 0) return "Nothing found";
      return object_count === 1 ? "1 object found" : `${object_count} objects found`;
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
  }
}

function Thumbnail({ imageId }: { imageId: string }) {
  /** undefined until it is known, null when the photo was deleted. */
  const [image, setImage] = useState<Image | null>();
  useEffect(() => {
    const stop = new AbortController();
    getImage(imageId, stop.signal).then(
      setImage,
      // The list is useful without this picture.
      () => undefined,
    );
    return () => {
      stop.abort();
    };
  }, [imageId]);

  if (image === null) return "Photo deleted";
  if (!image?.thumbnail_url) return null;
  // eslint-disable-next-line @next/next/no-img-element -- The Image service already made this small copy.
  return <img src={image.thumbnail_url} alt={image.file_name} />;
}
