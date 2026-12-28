import {
  type CreateRecognitionProfileRequest,
  createRecognitionProfileRequestSchema,
  type RecognitionProfile,
  recognitionProfileSchema,
} from "@vie/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, sendJson } from "../../lib/api";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { FormField, INPUT } from "../../ui/form-field";
import { Notice } from "../../ui/notice";
import type { TemplateText } from "./copy-template";
import { ExampleHelp } from "./example-help";
import { FieldPreview } from "./field-preview";
import { readStructure } from "./read-structure";

const PROMPT_EXAMPLE =
  "Example: Look at the car in this photo. List every damaged part, how bad the damage is, and where it is.";
const TEXT_AREA = `${INPUT} block resize-y py-2.5`;

type Field = keyof TemplateText;
/** "form" is for what belongs to no field. */
type Errors = Partial<Record<Field | "form", string | undefined>>;
interface Problem {
  /** Such as "task.instructions". */
  path: string;
  message: string;
}

interface TemplateEditorProps {
  /** The text when the editor opens. A later change of it does nothing. */
  start: TemplateText;
  /** The saved template to change, or null for a new one. */
  id: string | null;
  /** After "Save". After "Save and try on a photo" the photo page opens. */
  onSaved: (template: RecognitionProfile) => void;
  onUnsaved?: (hasUnsaved: boolean) => void;
}

export function TemplateEditor({ start, id, onSaved, onUnsaved }: TemplateEditorProps) {
  const router = useRouter();
  const [text, setText] = useState(start);
  const [saved, setSaved] = useState(start);
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const hasUnsaved = changedFields(saved, text).length > 0;

  useEffect(() => {
    onUnsaved?.(hasUnsaved);
    if (!hasUnsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
    };
  }, [hasUnsaved, onUnsaved]);

  const change = (field: Field, value: string) => {
    setText((before) => ({ ...before, [field]: value }));
    setErrors((before) => ({ ...before, [field]: undefined, form: undefined }));
    setMessage(null);
  };

  /** The keyboard goes to the first field that is wrong. */
  const showErrors = (next: Errors) => {
    flushSync(() => {
      setErrors(next);
      setIsSaving(false);
    });
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  };

  const save = async (goesToPhoto: boolean) => {
    if (isSaving) return;
    setMessage(null);
    const checked = check(text);
    if (checked.body === null) {
      showErrors(sortErrors(checked.problems));
      return;
    }
    const changed = changedFields(saved, text);
    if (id !== null && changed.length === 0) {
      if (goesToPhoto) router.push(photoPageWith(id));
      else setMessage("Nothing changed, so there is nothing to save.");
      return;
    }
    setErrors({});
    setIsSaving(true);
    let template: RecognitionProfile;
    try {
      template = await send(id, checked.body, changed);
    } catch (error) {
      const known = error instanceof ApiError ? error : null;
      showErrors(
        known && known.errors.length > 0
          ? sortErrors(known.errors)
          : { form: known?.message ?? "Something went wrong. Try again." },
      );
      return;
    }
    setSaved(text);
    if (goesToPhoto) {
      // The buttons stay blocked, so a second press does not save it twice.
      router.push(photoPageWith(template.id));
      return;
    }
    onSaved(template);
    if (id === null) return;
    setIsSaving(false);
    setMessage(
      changed.includes("instructions") || changed.includes("example")
        ? `Saved. New photos use version ${template.version}.`
        : "Saved.",
    );
  };

  return (
    <form
      ref={form}
      noValidate
      aria-label={id === null ? "New template" : "Change template"}
      className="grid grid-cols-1 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save(true);
      }}
    >
      <Card className="grid grid-cols-1 gap-5 p-5 sm:p-7 md:grid-cols-2">
        <FormField label="Name" error={errors.name}>
          {(control) => (
            <input
              {...control}
              value={text.name}
              autoComplete="off"
              className={INPUT}
              onChange={(event) => {
                change("name", event.target.value);
              }}
            />
          )}
        </FormField>
        <FormField label="Description (optional)" error={errors.description}>
          {(control) => (
            <input
              {...control}
              value={text.description}
              autoComplete="off"
              className={INPUT}
              onChange={(event) => {
                change("description", event.target.value);
              }}
            />
          )}
        </FormField>
      </Card>

      <Card className="p-5 sm:p-7">
        <FormField
          label="What should the AI do?"
          error={errors.instructions}
          hint={`Write it as you would say it to a person. ${text.instructions.length.toLocaleString("en")} of 4,000 characters.`}
        >
          {(control) => (
            <textarea
              {...control}
              rows={7}
              value={text.instructions}
              placeholder={PROMPT_EXAMPLE}
              className={`${TEXT_AREA} placeholder:text-ink-soft`}
              onChange={(event) => {
                change("instructions", event.target.value);
              }}
            />
          )}
        </FormField>
      </Card>

      <Card className="grid grid-cols-1 gap-x-8 gap-y-6 p-5 sm:p-7 lg:grid-cols-2">
        <div className="min-w-0">
          <FormField
            label="What should the answer look like?"
            error={errors.example}
            hint="Write an example in JSON. You get this back for every photo, filled in."
          >
            {(control) => (
              <textarea
                {...control}
                rows={14}
                value={text.example}
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className={`${TEXT_AREA} font-mono text-small`}
                onChange={(event) => {
                  change("example", event.target.value);
                }}
              />
            )}
          </FormField>
          <ExampleHelp />
        </div>
        <FieldPreview example={text.example} />
      </Card>

      <div>
        <div role="alert">
          {errors.form !== undefined && (
            <Notice tone="bad" className="mb-4">
              {errors.form}
            </Notice>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" tone="solid" blocked={isSaving}>
            {isSaving ? "Saving…" : "Save and try on a photo"}
          </Button>
          <Button blocked={isSaving} onClick={() => void save(false)}>
            Save
          </Button>
        </div>
        <div role="status">{message !== null && <p className="pt-3">{message}</p>}</div>
      </div>
    </form>
  );
}

const photoPageWith = (id: string) => `/?template=${id}`;

const changedFields = (before: TemplateText, after: TemplateText): Field[] =>
  (["name", "description", "instructions", "example"] as const).filter(
    (field) => before[field] !== after[field],
  );

/** Checks what the person typed with the same rules as Core. */
function check({
  name,
  description,
  instructions,
  example,
}: TemplateText):
  { body: CreateRecognitionProfileRequest; problems: null } | { body: null; problems: Problem[] } {
  const { shape, problem } = readStructure(example);
  const result = createRecognitionProfileRequestSchema.safeParse({
    name,
    description,
    task: { type: "extract", instructions, answer: shape },
  });
  if (result.success) return { body: result.data, problems: null };
  const problems = result.error.issues.map(({ path, message }) => ({
    path: path.join("."),
    message,
  }));
  // It says more than "this is not a shape".
  if (problem !== null) problems.unshift({ path: "task.answer", message: problem });
  return { body: null, problems };
}

/** Puts each message at its field, and the others above the buttons. */
function sortErrors(problems: Problem[]): Errors {
  const errors: Errors = {};
  for (const { path, message } of problems) errors[fieldAt(path)] ??= message;
  return errors;
}

function fieldAt(path: string): Field | "form" {
  if (path === "name" || path === "description") return path;
  if (path === "task.instructions") return "instructions";
  return path.startsWith("task.answer") ? "example" : "form";
}

/** Sends only what changed, so a new name alone does not make a new version. */
function send(
  id: string | null,
  body: CreateRecognitionProfileRequest,
  changed: Field[],
): Promise<RecognitionProfile> {
  if (id === null) {
    return sendJson("/api/v1/recognition-profiles", recognitionProfileSchema, { body });
  }
  const hasNewTask = changed.includes("instructions") || changed.includes("example");
  return sendJson(`/api/v1/recognition-profiles/${id}`, recognitionProfileSchema, {
    method: "PATCH",
    body: {
      ...(changed.includes("name") && { name: body.name }),
      ...(changed.includes("description") && { description: body.description }),
      ...(hasNewTask && { task: body.task }),
    },
  });
}
