import { deleteAt } from "../lib/api";
import { ConfirmButton } from "./confirm-button";

interface DeleteButtonProps {
  /** What it deletes, such as "photo". */
  thing: string;
  /** Tells buttons for the same thing apart. Only a screen reader needs it. */
  name?: string;
  path: string;
  /** What is lost and what stays. */
  children: React.ReactNode;
  tone?: "outline" | "quiet";
  onDeleted: () => void;
}

/** Asks first, because nothing that is deleted can come back. */
export function DeleteButton({
  thing,
  name,
  path,
  children,
  tone = "outline",
  onDeleted,
}: DeleteButtonProps) {
  return (
    <ConfirmButton
      action={`Delete ${thing}`}
      name={name}
      tone={tone}
      // A quiet button stands in a row with others, where a phone has no space for an icon.
      {...(tone === "outline" && { icon: "trash" as const })}
      question={`Delete this ${thing}?`}
      no={`Keep ${thing}`}
      busy="Deleting…"
      isDanger
      onConfirm={() => deleteAt(path)}
      onDone={onDeleted}
    >
      {children}
    </ConfirmButton>
  );
}
