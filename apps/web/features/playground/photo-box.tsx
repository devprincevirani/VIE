import { useEffect, useRef, useState } from "react";
import { ACCEPTED_FILES, describeSize, isHeic } from "./check-photo";

interface PhotoBoxProps {
  photo: File | null;
  isDragging: boolean;
  disabled: boolean;
  onFiles: (files: FileList) => void;
}

/** Shows the chosen photo, or how to choose one. */
export function PhotoBox({ photo, isDragging, disabled, onFiles }: PhotoBoxProps) {
  return (
    <div
      className={`grid min-h-72 grid-cols-1 content-center gap-5 rounded-control bg-idle-band p-5 text-idle-ink outline-offset-4 sm:p-8 lg:min-h-112 ${isDragging && !disabled ? "outline-3 outline-focus outline-dashed" : ""}`}
    >
      <div role="status">
        {photo ? (
          // A new file starts again with a new picture.
          <Preview key={`${photo.name} ${photo.size} ${photo.lastModified}`} photo={photo} />
        ) : (
          <div className="text-center">
            <p className="text-title font-bold text-balance">
              <span className="pointer-coarse:hidden">Drop a photo here, or paste it</span>
              <span className="not-pointer-coarse:hidden">Add a photo</span>
            </p>
            <p className="pt-1 text-balance">JPEG, PNG, WebP or HEIC, up to 20&nbsp;MB</p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <FileButton
          label={photo ? "Change photo" : "Choose photo"}
          disabled={disabled}
          onFiles={onFiles}
        />
        {/* Some Android phones offer only the gallery on the first button. */}
        <div className="not-pointer-coarse:hidden">
          <FileButton label="Take photo" capture disabled={disabled} onFiles={onFiles} />
        </div>
      </div>
    </div>
  );
}

function Preview({ photo }: { photo: File }) {
  const image = useRef<HTMLImageElement>(null);
  const [isShown, setIsShown] = useState(true);

  useEffect(() => {
    if (!image.current) return;
    const url = URL.createObjectURL(photo);
    image.current.src = url;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [photo]);

  return (
    <figure className="grid grid-cols-1 gap-3 text-center">
      {isShown ? (
        // eslint-disable-next-line @next/next/no-img-element -- The photo is still on this device.
        <img
          ref={image}
          alt="The photo you chose"
          className="mx-auto max-h-[50vh] max-w-full rounded-code object-contain"
          onError={() => {
            setIsShown(false);
          }}
        />
      ) : (
        <p className="text-title font-bold text-balance">
          {isHeic(photo)
            ? "The preview comes after the upload"
            : "This browser cannot open the photo. It may be damaged."}
        </p>
      )}
      <figcaption className="text-small wrap-anywhere">
        {photo.name}, {describeSize(photo.size)}
      </figcaption>
    </figure>
  );
}

interface FileButtonProps {
  label: string;
  /** Opens the camera of a phone. */
  capture?: boolean;
  disabled: boolean;
  onFiles: (files: FileList) => void;
}

function FileButton({ label, capture = false, disabled, onFiles }: FileButtonProps) {
  return (
    <label className="relative inline-flex min-h-11 cursor-pointer items-center rounded-control border border-idle-ink px-4 font-semibold outline-offset-2 transition-colors duration-150 hover:bg-ground has-focus-visible:outline-3 has-focus-visible:outline-focus has-disabled:cursor-default has-disabled:opacity-60 has-disabled:hover:bg-transparent">
      {label}
      <input
        type="file"
        accept={ACCEPTED_FILES}
        {...(capture && { capture: "environment" as const })}
        disabled={disabled}
        className="sr-only"
        onChange={(event) => {
          if (event.target.files?.length) onFiles(event.target.files);
          // Choosing the same file again must also count as a change.
          event.target.value = "";
        }}
      />
    </label>
  );
}
