import { useId, useState } from "react";
import { FormField, INPUT } from "./form-field";

interface ModelFieldProps {
  model: string;
  /** What the platform offers, null until the person asked for it. */
  models: string[] | null;
  suggested: string | null;
  error: string | undefined;
  onChange: (model: string) => void;
}

/**
 * A name to type, with the models of the platform below it. Typing makes the list shorter, because
 * some platforms have hundreds. A name that is not in the list is also fine.
 */
export function ModelField({ model, models, suggested, error, onChange }: ModelFieldProps) {
  const group = useId();
  // Only typing filters. The list must not jump when the person chooses from it.
  const [typed, setTyped] = useState("");
  const search = typed.trim().toLowerCase();
  const matches = models?.filter((name) => name.toLowerCase().includes(search)) ?? [];

  return (
    <div>
      <FormField
        label="Model"
        error={error}
        hint={
          models?.length
            ? "Choose one from the list, or type a name."
            : "Find the models first, or type a name."
        }
      >
        {(control) => (
          <input
            {...control}
            type="text"
            value={model}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className={INPUT}
            onChange={(event) => {
              setTyped(event.target.value);
              onChange(event.target.value);
            }}
          />
        )}
      </FormField>
      {matches.length > 0 && (
        <fieldset className="mt-3 min-w-0">
          <legend className="sr-only">Models</legend>
          <div className="max-h-72 overflow-y-auto overscroll-contain rounded-control border border-line">
            {matches.map((name) => (
              <label
                key={name}
                className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-line px-3 py-2 last:border-b-0 hover:bg-idle-band has-checked:bg-idle-band"
              >
                <input
                  type="radio"
                  name={group}
                  checked={name === model}
                  onChange={() => {
                    onChange(name);
                  }}
                  className="size-5 shrink-0 accent-ok"
                />
                <span className="min-w-0 flex-1 wrap-anywhere">{name}</span>
                {name === suggested && (
                  <span className="text-small font-semibold text-ok">Suggested</span>
                )}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {models?.length !== 0 && models !== null && matches.length === 0 && (
        <p className="pt-3 text-small">
          No model in the list has this name. You can still save it if the name is right.
        </p>
      )}
    </div>
  );
}
