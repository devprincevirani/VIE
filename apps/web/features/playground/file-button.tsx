import { useRef } from "react";
import { Button } from "../../ui/button";
import { ACCEPTED_FILES } from "./check-photo";

interface FileButtonProps extends Pick<
  React.ComponentProps<typeof Button>,
  "tone" | "size" | "icon" | "className"
> {
  label: string;
  /** Opens the camera of a phone. */
  capture?: boolean;
  disabled: boolean;
  onFiles: (files: FileList) => void;
}

/** A button that asks the device for a file. */
export function FileButton({
  label,
  capture = false,
  disabled,
  onFiles,
  ...look
}: FileButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button {...look} blocked={disabled} onClick={() => input.current?.click()}>
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        aria-label={label}
        accept={ACCEPTED_FILES}
        {...(capture && { capture: "environment" as const })}
        disabled={disabled}
        onChange={(event) => {
          if (event.target.files?.length) onFiles(event.target.files);
          // Choosing the same file again must also count as a change.
          event.target.value = "";
        }}
      />
    </>
  );
}
