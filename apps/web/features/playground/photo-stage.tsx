import { useEffect, useRef, useState } from "react";
import { Stage } from "../../ui/stage";
import { isHeic } from "./check-photo";

/** The person's own photo. It lies flat until it is open, and then turns into 3D. */
export function PhotoStage({ photo }: { photo: File }) {
  const image = useRef<HTMLImageElement>(null);
  const [ratio, setRatio] = useState<number | null>(null);
  const [isShown, setIsShown] = useState(true);

  useEffect(() => {
    if (!image.current) return;
    const url = URL.createObjectURL(photo);
    image.current.src = url;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [photo]);

  if (!isShown) {
    return (
      <div className="grid h-full place-items-center px-5 text-center md:px-8">
        <p className="text-title font-bold text-balance">
          {isHeic(photo)
            ? "The preview comes after the upload"
            : "This browser cannot open the photo. It may be damaged."}
        </p>
      </div>
    );
  }
  return (
    <Stage
      bare
      canTurn={false}
      label=""
      ratio={ratio ?? 4 / 3}
      mode={ratio === null ? "flat" : "3d"}
      start={{ x: 9, y: -20 }}
      scale={0.88}
      shift="0px"
      className="h-full"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- The photo is still on this device. */}
      <img
        ref={image}
        alt="The photo you chose"
        draggable={false}
        className={`stage-layer inset-0 size-full rounded-code shadow-lift ${ratio === null ? "opacity-0" : ""}`}
        onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
          setRatio(naturalWidth / naturalHeight);
        }}
        onError={() => {
          setIsShown(false);
        }}
      />
    </Stage>
  );
}
