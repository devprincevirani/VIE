import { countFields, MAX_ANSWER_FIELDS } from "@vie/contracts";
import { createContext, useContext, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "../../ui/button";
import { Choice } from "../../ui/choice";
import { FormField, INPUT } from "../../ui/form-field";
import {
  type Draft,
  type DraftField,
  type Kind,
  NEW_FIELD,
  type Problems,
  toShape,
  withKind,
} from "./answer-draft";

const KINDS: Record<Kind, string> = {
  text: "Text",
  number: "Number",
  yes_no: "Yes or no",
  choice: "One of these choices",
  box: "Place on the photo",
  list: "List",
  group: "Group",
};
const ROOTS = [
  ["group", "One answer"],
  ["list", "A list"],
] as const;

/** `focusOn` is the place that gets the keyboard, because the control before may be gone. */
type Change<Value> = (next: Value, focusOn?: string) => void;

interface PartProps {
  draft: Draft;
  /** Where it is in the answer, as in Problems, such as "answer.fields.0.shape". */
  place: string;
  /** What a screen reader calls it, such as "part in damages". */
  title: string;
  onChange: Change<Draft>;
}

/** What every part needs to know, however deep it is. */
const Editor = createContext<{ problems: Problems; isFull: boolean; fullId: string }>({
  problems: {},
  isFull: false,
  fullId: "",
});

/** Designs the answer without JSON: a list of fields, and each says what belongs there. */
export function FieldEditor({
  draft,
  problems,
  onChange,
}: {
  draft: Draft;
  problems: Problems;
  onChange: (next: Draft) => void;
}) {
  const fullId = useId();
  const area = useRef<HTMLDivElement>(null);
  const isFull = countFields(toShape(draft)) >= MAX_ANSWER_FIELDS;
  // Only a pasted JSON Schema can explain the whole answer. The control stays when it gets empty.
  const [isExplained] = useState(draft.kind === "group" && draft.hint !== "");

  const change: Change<Draft> = (next, focusOn) => {
    if (focusOn === undefined) {
      onChange(next);
      return;
    }
    flushSync(() => {
      onChange(next);
    });
    area.current?.querySelector<HTMLElement>(`[data-place="${focusOn}"]`)?.focus();
  };
  const part = { draft, place: "answer", title: "the answer", onChange: change };

  return (
    <Editor value={{ problems, isFull, fullId }}>
      <div
        ref={area}
        className="grid grid-cols-1 gap-4"
        onKeyDown={(event) => {
          // Enter in a small field must not save the whole template.
          if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
            event.preventDefault();
          }
        }}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span aria-hidden="true">For each photo you get</span>
          <Choice
            label="For each photo you get"
            options={ROOTS}
            value={draft.kind === "list" ? "list" : "group"}
            onChange={(kind) => {
              change(withKind(draft, kind));
            }}
          />
        </div>
        {draft.kind === "list" && <Details {...part} />}
        {(draft.kind === "list" || isExplained) && <HintField {...part} />}
        <InnerFields {...part} />
        <p
          id={fullId}
          role="status"
          tabIndex={-1}
          data-invalid={problems.answer !== undefined}
          className={isFull ? "text-small text-ink-soft" : "sr-only"}
        >
          {isFull && `Use at most ${MAX_ANSWER_FIELDS} fields.`}
        </p>
      </div>
    </Editor>
  );
}

function FieldRow({
  field: { name, shape },
  place,
  title,
  position,
  onChange,
  actions,
}: {
  field: DraftField;
  place: string;
  title: string;
  /** Such as "field 2". The label of the name must not change while a person types the name. */
  position: string;
  onChange: Change<DraftField>;
  actions: React.ReactNode;
}) {
  const { problems } = useContext(Editor);
  const part: PartProps = {
    draft: shape,
    place: `${place}.shape`,
    title,
    onChange: (next, focusOn) => {
      onChange({ name, shape: next }, focusOn);
    },
  };
  return (
    <li className="grid grid-cols-1 gap-3 py-5 first:pt-0">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
        <FormField label={<Label text="Name" of={position} />} error={problems[`${place}.name`]}>
          {(control) => (
            <input
              {...control}
              data-place={`${place}.name`}
              value={name}
              autoCapitalize="none"
              autoComplete="off"
              className={INPUT}
              onChange={(event) => {
                onChange({ name: event.target.value, shape });
              }}
            />
          )}
        </FormField>
        <KindField {...part} label="Kind" />
      </div>
      <Details {...part} />
      <HintField {...part} />
      <div className="-ml-4 flex flex-wrap">{actions}</div>
      <InnerFields {...part} />
    </li>
  );
}

/** The fields of a group, also of a group that is the item of a list. */
function InnerFields({ draft, place, title, onChange }: PartProps) {
  if (draft.kind === "list" && draft.item) {
    const { item } = draft;
    return (
      <InnerFields
        draft={item}
        place={`${place}.item`}
        title={title}
        onChange={(next, focusOn) => {
          onChange({ ...draft, item: next }, focusOn);
        }}
      />
    );
  }
  if (draft.kind !== "group") return null;
  return (
    <FieldList
      fields={draft.fields}
      place={`${place}.fields`}
      group={place === "answer" || place === "answer.item" ? null : title}
      onChange={(fields, focusOn) => {
        onChange({ ...draft, fields }, focusOn);
      }}
    />
  );
}

function FieldList({
  fields,
  place,
  group,
  onChange,
}: {
  fields: DraftField[];
  place: string;
  /** The field that these belong to, or null for the answer itself. */
  group: string | null;
  onChange: Change<DraftField[]>;
}) {
  const { problems, isFull, fullId } = useContext(Editor);
  const id = useId();
  const problem = problems[place];
  const last = fields.length - 1;

  const replace = (index: number, field: DraftField, focusOn?: string) => {
    onChange(fields.with(index, field), focusOn);
  };
  const add = () => {
    onChange([...fields, NEW_FIELD], `${place}.${fields.length}.name`);
  };
  /** The next field takes the keyboard, or the one before when it was the last. */
  const remove = (index: number) => {
    onChange(
      fields.toSpliced(index, 1),
      last === 0 ? `${place}.add` : `${place}.${Math.min(index, last - 1)}.name`,
    );
  };
  /** The keyboard stays on the same button, so a person can press it again. */
  const move = (index: number, to: number, button: "up" | "down") => {
    const moved = fields.slice(index, index + 1);
    onChange(fields.toSpliced(index, 1).toSpliced(to, 0, ...moved), `${place}.${to}.${button}`);
  };

  return (
    <div className={group === null ? "" : "border-l-2 border-edge pl-3 sm:pl-4"}>
      {fields.length > 0 && (
        <ul
          role="list"
          aria-label={group === null ? "Fields" : `Fields of ${group}`}
          className="divide-y divide-line"
        >
          {fields.map((field, index) => {
            const inGroup = group === null ? "" : ` in ${group}`;
            const position = `field ${index + 1}${inGroup}`;
            const name = field.name.trim();
            const title = name === "" ? position : `${name}${inGroup}`;
            return (
              <FieldRow
                // Everything about a field is in the draft, so its place is enough to know it.
                key={index}
                field={field}
                place={`${place}.${index}`}
                title={title}
                position={position}
                onChange={(next, focusOn) => {
                  replace(index, next, focusOn);
                }}
                actions={
                  <>
                    {last > 0 && (
                      <>
                        <Button
                          tone="quiet"
                          data-place={`${place}.${index}.up`}
                          blocked={index === 0}
                          onClick={() => {
                            move(index, index - 1, "up");
                          }}
                        >
                          <Label text="Move up" of={title} />
                        </Button>
                        <Button
                          tone="quiet"
                          data-place={`${place}.${index}.down`}
                          blocked={index === last}
                          onClick={() => {
                            move(index, index + 1, "down");
                          }}
                        >
                          <Label text="Move down" of={title} />
                        </Button>
                      </>
                    )}
                    <Button
                      tone="quiet"
                      onClick={() => {
                        remove(index);
                      }}
                    >
                      <Label text="Remove" of={title} />
                    </Button>
                  </>
                }
              />
            );
          })}
        </ul>
      )}
      <p id={id} className="font-semibold text-bad">
        {problem}
      </p>
      <Button
        icon="plus"
        data-place={`${place}.add`}
        data-invalid={problem !== undefined}
        aria-describedby={isFull ? `${id} ${fullId}` : id}
        blocked={isFull}
        className="max-w-full py-2 text-left"
        onClick={add}
      >
        <span className="min-w-0 wrap-anywhere">
          {group === null ? "Add field" : `Add field to ${group}`}
        </span>
      </Button>
    </div>
  );
}

/** What only some kinds have: the choices, or what each item of a list is. */
function Details({ draft, place, title, onChange }: PartProps) {
  const { problems } = useContext(Editor);
  if (draft.kind === "choice") {
    return (
      <FormField
        label={<Label text="Choices" of={title} />}
        error={problems[`${place}.choices`]}
        hint="Put a comma between them, such as: low, medium, high"
      >
        {(control) => (
          <input
            {...control}
            value={draft.choices}
            autoCapitalize="none"
            autoComplete="off"
            className={INPUT}
            onChange={(event) => {
              onChange({ ...draft, choices: event.target.value });
            }}
          />
        )}
      </FormField>
    );
  }
  if (draft.kind !== "list" || !draft.item) return null;
  const item: PartProps = {
    draft: draft.item,
    place: `${place}.item`,
    title,
    onChange: (next, focusOn) => {
      onChange({ ...draft, item: next }, focusOn);
    },
  };
  return (
    <>
      <KindField {...item} label="Each item is" isItem />
      <Details {...item} />
    </>
  );
}

function KindField({
  draft,
  place,
  title,
  onChange,
  label,
  isItem = false,
}: PartProps & { label: string; isItem?: boolean }) {
  const { problems } = useContext(Editor);
  // A list of lists is hard to read, so only JSON can start one.
  const kinds = (Object.keys(KINDS) as Kind[]).filter(
    (kind) => !isItem || kind !== "list" || draft.kind === "list",
  );
  return (
    <FormField label={<Label text={label} of={title} />} error={problems[`${place}.kind`]}>
      {(control) => (
        <select
          {...control}
          value={draft.kind}
          className={`${INPUT} cursor-pointer`}
          onChange={(event) => {
            onChange(withKind(draft, event.target.value as Kind));
          }}
        >
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {KINDS[kind]}
            </option>
          ))}
        </select>
      )}
    </FormField>
  );
}

function HintField({ draft, place, title, onChange }: PartProps) {
  const { problems } = useContext(Editor);
  return (
    <FormField
      label={<Label text="What belongs here (optional)" of={title} />}
      error={problems[`${place}.hint`]}
    >
      {(control) => (
        <input
          {...control}
          value={draft.hint}
          autoComplete="off"
          className={INPUT}
          onChange={(event) => {
            onChange({ ...draft, hint: event.target.value });
          }}
        />
      )}
    </FormField>
  );
}

/** Many controls have the same words, so a screen reader also says which field it is. */
const Label = ({ text, of }: { text: string; of: string }) => (
  <>
    {text}
    <span className="sr-only">: {of}</span>
  </>
);
