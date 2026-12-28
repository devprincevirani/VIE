"use client";

import { useId, useRef, useState } from "react";
import { ApiError, type Schema, sendJson } from "../lib/api";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { FormField, INPUT } from "../ui/form-field";
import { Notice } from "../ui/notice";
import { announceChange } from "./changes";

/** A schema that also says what is wrong with each field. */
export interface FormSchema {
  safeParse: (value: unknown) =>
    | { success: true; data: unknown }
    | {
        success: false;
        error: { issues: { path: PropertyKey[]; message: string }[] };
      };
}

export interface FormOptions {
  title: string;
  /** Where the form goes. A list on the same page that shows this address loads again. */
  to: string;
  method?: "POST" | "PUT" | "PATCH";
  /** Checks what a person filled in, and the answer. Both come from @vie/contracts. */
  body: FormSchema;
  answer: Schema<unknown>;
  /** The names are the names in the API. */
  fields: Record<
    string,
    {
      label: string;
      hint?: string;
      /** A secret, such as a key. */
      secret?: boolean;
      /** Makes it a list to choose from. */
      options?: Record<string, string>;
    }
  >;
  button: string;
  /** Said after it worked. */
  done: string;
}

export function FormBlock({
  title,
  to,
  method = "POST",
  body,
  answer,
  fields,
  button,
  done,
}: FormOptions) {
  const form = useRef<HTMLFormElement>(null);
  const titleId = useId();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);
  const [isSending, setIsSending] = useState(false);

  /** Puts each problem at its field, or the general text under the form when no field has one. */
  const showErrors = (found: { field: string; message: string }[], general: string) => {
    // Only the first problem of a field, because the others often go away with it.
    setErrors(Object.fromEntries(found.toReversed().map(({ field, message }) => [field, message])));
    const first = Object.keys(fields).find((name) => found.some(({ field }) => field === name));
    if (first === undefined) setFailure(general);
    else form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  };

  const send = async () => {
    if (isSending || !form.current) return;
    setFailure(null);
    setIsDone(false);
    const checked = body.safeParse(Object.fromEntries(new FormData(form.current)));
    if (!checked.success) {
      showErrors(
        checked.error.issues.map(({ path, message }) => ({ field: String(path[0]), message })),
        checked.error.issues[0]?.message ?? "This is not valid.",
      );
      return;
    }
    setErrors({});
    setIsSending(true);
    try {
      await sendJson(to, answer, { method, body: checked.data });
      form.current.reset();
      setIsDone(true);
      announceChange(to);
    } catch (error) {
      const known = error instanceof ApiError ? error : null;
      showErrors(
        (known?.errors ?? []).map(({ path, message }) => ({ field: path, message })),
        known?.message ?? "VIE did not answer.",
      );
    }
    setIsSending(false);
  };

  return (
    <Card>
      <form
        ref={form}
        noValidate
        aria-labelledby={titleId}
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <h2 id={titleId} className="pb-4 text-title font-bold">
          {title}
        </h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-4">
          {Object.entries(fields).map(([name, { label, hint, secret, options }]) => (
            <FormField key={name} label={label} hint={hint} error={errors[name]}>
              {(control) =>
                options ? (
                  <select {...control} name={name} className={INPUT}>
                    {Object.entries(options).map(([value, text]) => (
                      <option key={value} value={value}>
                        {text}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    {...control}
                    name={name}
                    type={secret ? "password" : "text"}
                    autoComplete="off"
                    className={INPUT}
                  />
                )
              }
            </FormField>
          ))}
        </div>
        <Button type="submit" tone="solid" blocked={isSending} className="mt-4">
          {isSending ? "Saving…" : button}
        </Button>
        <div role="status">
          {isDone && (
            <Notice tone="ok" className="mt-4">
              {done}
            </Notice>
          )}
        </div>
        <div role="alert">
          {failure !== null && (
            <Notice tone="bad" className="mt-4">
              {failure}
            </Notice>
          )}
        </div>
      </form>
    </Card>
  );
}
