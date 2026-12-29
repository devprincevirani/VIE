import {
  type CreateRecognitionProfileRequest,
  createRecognitionProfileRequestSchema,
  type RecognitionProfile,
  recognitionProfileSchema,
} from "@vie/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, sendJson } from "../../lib/api";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Choice } from "../../ui/choice";
import { FormField, INPUT } from "../../ui/form-field";
import { Notice } from "../../ui/notice";
import {
  type Answer,
  changeView,
  type Problems,
  problemsIn,
  readAnswer,
  startAnswer,
} from "./answer-draft";
import type { TemplateText } from "./copy-template";
import { ExampleHelp } from "./example-help";
import { FieldEditor } from "./field-editor";
import { FieldPreview } from "./field-preview";
import { writeExample } from "./read-structure";
import { ResultPreview } from "./result-preview";

const PROMPT_EXAMPLE =
  "Example: Look at the car in this photo. List every damaged part, how bad the damage is, and where it is.";
const TEXT_AREA = `${INPUT} block resize-y py-2.5`;
const VIEWS = [
  ["fields", "Fields"],
  ["json", "JSON"],
] as const;

type Texts = Omit<TemplateText, "answer">;
/** What the person made so far. The answer is null while its JSON has a mistake. */
type Current = Texts & { answer: TemplateText["answer"] | null };
type Field = keyof TemplateText;
/** "form" is for what belongs to no field. */
type Errors = Partial<Record<Field | "form", string | undefined>>;
interface Problem {
  /** Such as "task.instructions". */
  path: string;
  message: string;
}

interface TemplateEditorProps {
  /** What the editor opens with. A later change of it does nothing. */
  start: TemplateText;
  /** The saved template to change, or null for a new one. */
  id: string | null;
  /** After "Save". After "Save and try on a photo" the photo page opens. */
  onSaved: (template: RecognitionProfile) => void;
  onUnsaved?: (hasUnsaved: boolean) => void;
}

export function TemplateEditor({ start, id, onSaved, onUnsaved }: TemplateEditorProps) {
  const router = useRouter();
  const [texts, setTexts] = useState<Texts>(start);
  const [answer, setAnswer] = useState(() => startAnswer(start.answer));
  const read = useMemo(() => readAnswer(answer), [answer]);
  const current: Current = { ...texts, answer: read.shape };
  const [saved, setSaved] = useState(current);
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const hasUnsaved = changedFields(saved, current).length > 0;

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

  const change = (field: keyof Texts, value: string) => {
    setTexts((before) => ({ ...before, [field]: value }));
    setErrors((before) => ({ ...before, [field]: undefined, form: undefined }));
    setMessage(null);
  };

  const changeAnswer = (next: Answer) => {
    setAnswer(next);
    const { shape } = next.view === "fields" ? readAnswer(next) : { shape: null };
    // The other fields that are wrong keep their messages until all are good.
    const isStillWrong = shape !== null && Object.keys(problemsIn(shape)).length > 0;
    setErrors((before) => ({
      ...before,
      answer: isStillWrong ? before.answer : undefined,
      form: undefined,
    }));
    setMessage(null);
  };

  /** The keyboard goes to the first field that is wrong. */
  const showErrors = (next: Errors) => {
    flushSync(() => {
      setErrors(next);
      setIsSaving(false);
    });
    form.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')
      ?.focus();
  };

  const save = async (goesToPhoto: boolean) => {
    if (isSaving) return;
    setMessage(null);
    const checked = check(texts, read);
    if (checked.body === null) {
      showErrors(sortErrors(checked.problems));
      return;
    }
    const changed = changedFields(saved, current);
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
    setSaved(current);
    if (goesToPhoto) {
      // The buttons stay blocked, so a second press does not save it twice.
      router.push(photoPageWith(template.id));
      return;
    }
    onSaved(template);
    if (id === null) return;
    setIsSaving(false);
    setMessage(
      changed.includes("instructions") || changed.includes("answer")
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
              value={texts.name}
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
              value={texts.description}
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
          hint={`Write it as you would say it to a person. ${texts.instructions.length.toLocaleString("en")} of 4,000 characters.`}
        >
          {(control) => (
            <textarea
              {...control}
              rows={7}
              value={texts.instructions}
              placeholder={PROMPT_EXAMPLE}
              className={`${TEXT_AREA} placeholder:text-ink-soft`}
              onChange={(event) => {
                change("instructions", event.target.value);
              }}
            />
          )}
        </FormField>
      </Card>

      <AnswerCard answer={answer} read={read} error={errors.answer} onChange={changeAnswer} />

      <ResultPreview shape={read.shape} view={answer.view} />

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

/** The two ways to design the answer. Both change the same one. */
function AnswerCard({
  answer,
  read,
  error,
  onChange,
}: {
  answer: Answer;
  read: ReturnType<typeof readAnswer>;
  error: string | undefined;
  onChange: (answer: Answer) => void;
}) {
  const id = useId();
  /** Why the fields cannot open now. */
  const [blockedBy, setBlockedBy] = useState<string | null>(null);
  const problems: Problems = error !== undefined && read.shape ? problemsIn(read.shape) : {};
  // Only Core found this one, so no field has it.
  const hasNoField = answer.view === "fields" && Object.keys(problems).length === 0;

  const change = (next: Answer) => {
    setBlockedBy(null);
    onChange(next);
  };

  return (
    <Card
      role="group"
      aria-labelledby={id}
      className="grid grid-cols-1 gap-x-8 gap-y-6 p-5 sm:p-7 lg:grid-cols-2"
    >
      <div className="lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h2 id={id} className="font-semibold">
              What should the answer look like?
            </h2>
            <p className="text-small text-ink-soft">
              You get this back for every photo, filled in.
            </p>
          </div>
          <Choice
            label="How to design the answer"
            options={VIEWS}
            value={answer.view}
            onChange={(view) => {
              const next = changeView(answer, view);
              if (next.problem === null) change(next.answer);
              else setBlockedBy(next.problem);
            }}
          />
        </div>
        <div role="status">
          {blockedBy !== null && (
            <Notice tone="warn" className="mt-4">
              Correct the JSON first, so that nothing gets lost. {blockedBy}
            </Notice>
          )}
        </div>
      </div>
      {answer.view === "fields" ? (
        <>
          <div className="min-w-0">
            {error !== undefined && hasNoField && (
              <p tabIndex={-1} data-invalid className="pb-3 font-semibold text-bad wrap-anywhere">
                {error}
              </p>
            )}
            <FieldEditor
              draft={answer.draft}
              problems={problems}
              onChange={(draft) => {
                change({ ...answer, draft, isInStep: false });
              }}
            />
          </div>
          <section
            aria-labelledby={`${id}-example`}
            className="min-w-0 lg:sticky lg:top-6 lg:self-start"
          >
            <h2 id={`${id}-example`} className="pb-1 font-semibold">
              What you get back
            </h2>
            <pre className="rounded-control bg-ground p-4 font-mono text-small whitespace-pre-wrap wrap-anywhere">
              {read.shape && writeExample(read.shape)}
            </pre>
          </section>
        </>
      ) : (
        <>
          <div className="min-w-0">
            <FormField
              label="Example in JSON"
              error={error}
              hint="Write an example of the answer, or paste a JSON Schema."
            >
              {(control) => (
                <textarea
                  {...control}
                  rows={14}
                  value={answer.json}
                  autoCapitalize="none"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className={`${TEXT_AREA} font-mono text-small`}
                  onChange={(event) => {
                    change({ ...answer, json: event.target.value, isInStep: false });
                  }}
                />
              )}
            </FormField>
            <ExampleHelp />
          </div>
          <FieldPreview read={read} />
        </>
      )}
    </Card>
  );
}

const photoPageWith = (id: string) => `/?template=${id}`;

const changedFields = (before: Current, after: Current): Field[] =>
  (["name", "description", "instructions", "answer"] as const).filter(
    (field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]),
  );

/** Checks what the person typed with the same rules as Core. */
function check(
  { name, description, instructions }: Texts,
  { shape, problem }: ReturnType<typeof readAnswer>,
): { body: CreateRecognitionProfileRequest; problems: null } | { body: null; problems: Problem[] } {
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
  return path.startsWith("task.answer") ? "answer" : "form";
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
  const hasNewTask = changed.includes("instructions") || changed.includes("answer");
  return sendJson(`/api/v1/recognition-profiles/${id}`, recognitionProfileSchema, {
    method: "PATCH",
    body: {
      ...(changed.includes("name") && { name: body.name }),
      ...(changed.includes("description") && { description: body.description }),
      ...(hasNewTask && { task: body.task }),
    },
  });
}
