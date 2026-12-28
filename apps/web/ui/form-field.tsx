import { useId } from "react";

export const INPUT =
  "min-h-11 w-full rounded-control border border-edge bg-card px-3 aria-invalid:border-2 aria-invalid:border-bad disabled:opacity-60";

interface FormFieldProps {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error: string | undefined;
  children: (control: {
    id: string;
    "aria-describedby": string;
    "aria-invalid": boolean;
  }) => React.ReactNode;
}

/** Connects a control with its label, its help and its error, so a screen reader reads all three. */
export function FormField({ label, hint, error, children }: FormFieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block pb-1 font-semibold">
        {label}
      </label>
      {children({
        id,
        "aria-describedby": `${id}-error ${id}-hint`,
        "aria-invalid": error !== undefined,
      })}
      <p id={`${id}-error`} className="font-semibold text-bad wrap-anywhere">
        {error}
      </p>
      <div id={`${id}-hint`} className="pt-1.5 text-small text-ink-soft wrap-anywhere">
        {hint}
      </div>
    </div>
  );
}
