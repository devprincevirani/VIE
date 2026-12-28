import { useRef, useState } from "react";

/** Copies the text of one element. When the browser refuses, the text is selected instead. */
export function useCopy<Element extends HTMLElement>(text: string) {
  const element = useRef<Element>(null);
  const [copied, setCopied] = useState<"yes" | "refused" | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      // Also when the address of VIE is not a safe one. The browser then has no clipboard for it.
      if (element.current) window.getSelection()?.selectAllChildren(element.current);
      setCopied("refused");
    }
  };
  return { element, copied, copy };
}
