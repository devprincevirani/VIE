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
  photo,
}: {
  analysis: AnalysisSummary;
  /** For a list that does not show the day in another place. */
  withDay?: boolean;
  /** Leave it out, and the card loads the photo itself. */
  photo?: React.ReactNode;
}) {
  return (
    <PhotoCard
      href={`/analyses/${analysis.id}`}
      photo={photo ?? <Thumbnail key={String(isFinished(analysis))} imageId={analysis.image_id} />}
      title={describeSummary(analysis)}
      detail={<WhenAndWho analysis={analysis} withDay={withDay} />}
    />
  );
}

/** Such as "10:26 AM, Groq", and the template when it is not the one that comes with VIE. */
export function WhenAndWho({
  analysis: { created_at, ai_name, task, profile_name },
  withDay = false,
}: {
  analysis: Pick<AnalysisSummary, "created_at" | "ai_name" | "task" | "profile_name">;
  withDay?: boolean;
}) {
  const clock = withDay ? dayAndTime : time;
  return (
    <>
      <time dateTime={created_at}>{clock.format(new Date(created_at))}</time>, {ai_name}
      {/* The title already says what the template that comes with VIE did. */}
      {task !== "detect" && `, ${profile_name}`}
    </>
  );
}

export function describeSummary({ status, object_count, task }: AnalysisSummary): string {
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

  return <Picture image={image} />;
}

/** undefined until the photo is known, null when it was deleted. */
export function Picture({ image }: { image: Image | null | undefined }) {
  if (image === null) return "Photo deleted";
  if (!image?.thumbnail_url) return null;
  // eslint-disable-next-line @next/next/no-img-element -- The Image service already made this small copy.
  return <img src={image.thumbnail_url} alt={image.file_name} />;
}
