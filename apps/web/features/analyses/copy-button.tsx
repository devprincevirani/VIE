import { Button } from "../../ui/button";
import type { useCopy } from "./use-copy";

type Copying = Pick<ReturnType<typeof useCopy>, "copied" | "copy">;

export function CopyButton({ copied, copy }: Copying) {
  return (
    <Button icon="copy" className="flex-1" onClick={() => void copy()}>
      {copied === "yes" ? "Copied" : "Copy"}
    </Button>
  );
}

/** Says how it went. It is always there, because a screen reader only reads a change. */
export function CopyAnswer({ copied }: Pick<Copying, "copied">) {
  return (
    <p role="status" className={copied === "refused" ? "basis-full text-small" : "sr-only"}>
      {copied === "yes" && "Copied"}
      {copied === "refused" &&
        "This browser does not let VIE copy. The text is selected, so you can copy it yourself."}
    </p>
  );
}
