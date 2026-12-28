import { type AnswerField, type AnswerShape, answerSchema } from "@vie/contracts";
import { readStructure, writeExample } from "./read-structure";

export type Kind = AnswerShape["kind"];

/**
 * An answer while a person edits its fields. It can hold more than the kind needs, so somebody who
 * picks the wrong kind and goes back finds everything again.
 */
export interface Draft {
  kind: Kind;
  hint: string;
  /** As the person types it, with commas. */
  choices: string;
  /** What each item of a list is. */
  item: Draft | null;
  fields: DraftField[];
}
export interface DraftField {
  name: string;
  shape: Draft;
}

const EMPTY: Draft = { kind: "text", hint: "", choices: "", item: null, fields: [] };
export const NEW_FIELD: DraftField = { name: "", shape: EMPTY };

export function toDraft(shape: AnswerShape): Draft {
  const draft = { ...EMPTY, kind: shape.kind, hint: shape.hint };
  if (shape.kind === "choice") return { ...draft, choices: writeChoices(shape.choices) };
  if (shape.kind === "group") {
    const fields = shape.fields.map(({ name, shape }) => ({ name, shape: toDraft(shape) }));
    return { ...draft, fields };
  }
  if (shape.kind !== "list") return draft;
  const item = toDraft(shape.item);
  // A list and its item are explained in one place.
  return shape.hint === ""
    ? { ...draft, hint: item.hint, item: { ...item, hint: "" } }
    : { ...draft, item };
}

/** It can break the rules of an answer, because the person may not be done. See problemsIn. */
export function toShape({ kind, hint: written, choices, item, fields }: Draft): AnswerShape {
  const hint = written.trim();
  if (kind === "choice") return { kind, hint, choices: readChoices(choices) };
  if (kind === "group") {
    return {
      kind,
      hint,
      fields: fields.map(({ name, shape }) => ({ name: name.trim(), shape: toShape(shape) })),
    };
  }
  if (kind !== "list") return { kind, hint };
  const inner = item ?? EMPTY;
  // The JSON can explain a simple item, but not the list around it.
  return inner.kind !== "group" && inner.hint === ""
    ? { kind, hint: "", item: toShape({ ...inner, hint }) }
    : { kind, hint, item: toShape(inner) };
}

export function withKind(draft: Draft, kind: Kind): Draft {
  if (kind === draft.kind) return draft;
  if (kind === "list") {
    const group: Draft = { ...EMPTY, kind: "group", fields: draft.fields };
    return { ...draft, kind, item: draft.kind === "group" ? group : (draft.item ?? EMPTY) };
  }
  if (kind !== "group") return { ...draft, kind };
  const fields =
    draft.kind === "list" && draft.item?.kind === "group" ? draft.item.fields : draft.fields;
  return { ...draft, kind, fields: fields.length > 0 ? fields : [NEW_FIELD] };
}

/** A choice with a comma in it stands between double quotes, as in a table. */
const writeChoices = (choices: string[]) =>
  choices
    .map((choice) => (/^"|,/.test(choice) ? `"${choice.replaceAll('"', '""')}"` : choice))
    .join(", ");

function readChoices(text: string): string[] {
  const found = `,${text}`.matchAll(/,\s*(?:"((?:[^"]|"")*)"\s*(?=,|$)|([^,]*))/g);
  return Array.from(found, ([, quoted, plain = ""]) =>
    (quoted?.replaceAll('""', '"') ?? plain).trim(),
  ).filter((choice) => choice !== "");
}

/** The messages of answerSchema, each at the control that can solve it, such as "answer.fields.0.name". */
export type Problems = Partial<Record<string, string>>;

export function problemsIn(shape: AnswerShape): Problems {
  const problems: Problems = {};
  for (const issue of answerSchema.safeParse(shape).error?.issues ?? []) {
    problems[placeOf(shape, issue)] ??= issue.message;
  }
  return problems;
}

function placeOf(shape: AnswerShape, { path, code }: { path: PropertyKey[]; code: string }) {
  const steps = path.map(String);
  if (steps.at(-1) === "fields" && code === "custom") {
    const fields = path.reduce<unknown>(
      (part, step) => (part as Record<PropertyKey, unknown>)[step],
      shape,
    ) as AnswerField[];
    const isSecond = ({ name }: AnswerField, index: number) =>
      fields.findIndex((other) => other.name === name) < index;
    steps.push(String(fields.findIndex(isSecond)), "name");
  }
  return (
    ["answer", ...steps]
      .join(".")
      // One control has all choices, and one explains a list and its item.
      .replace(/\.choices\.\d+$/, ".choices")
      .replace(/(?:\.item)+\.hint$/, ".hint")
  );
}

/** What the editor of the answer holds. People can design it with fields or as JSON. */
export interface Answer {
  view: "fields" | "json";
  draft: Draft;
  json: string;
  /** The JSON and the fields say the same, so changing the view keeps both as they are. */
  isInStep: boolean;
}

export function startAnswer(shape: AnswerShape): Answer {
  const draft = toDraft(shape);
  return { view: "fields", draft, json: writeExample(toShape(draft)), isInStep: true };
}

type Read = ReturnType<typeof readStructure>;

/** What the person designed so far, in the view that is open. */
export function readAnswer({ view, draft, json }: Answer): Read {
  const known = toShape(draft);
  if (view === "fields") return { shape: known, problem: null };
  const read = readStructure(json);
  return read.shape ? { ...read, shape: toShape(toDraft(keepHints(read.shape, known))) } : read;
}

/** Says why when the JSON has a mistake, because the fields would then lose something. */
export function changeView(
  answer: Answer,
  view: Answer["view"],
): { answer: Answer; problem: null } | { answer: null; problem: string } {
  if (view === answer.view || answer.isInStep)
    return { answer: { ...answer, view }, problem: null };
  const { shape, problem } = readAnswer(answer);
  if (problem !== null) return { answer: null, problem };
  const same = view === "json" ? { json: writeExample(shape) } : { draft: toDraft(shape) };
  return { answer: { ...answer, ...same, view, isInStep: true }, problem: null };
}

/** An example has no place for the hint of a list or a group, so that comes from the fields before. */
function keepHints(next: AnswerShape, before: AnswerShape | undefined): AnswerShape {
  if (!before || !isAlike(next, before)) return next;
  const hint = next.hint || before.hint;
  if (next.kind === "list" && before.kind === "list") {
    return { ...next, hint, item: keepHints(next.item, before.item) };
  }
  if (next.kind !== "group" || before.kind !== "group") return next;
  const fields = next.fields.map(({ name, shape }) => ({
    name,
    shape: keepHints(shape, before.fields.find((field) => field.name === name)?.shape),
  }));
  return { ...next, hint, fields };
}

/** A new example about something else must not get an old hint. */
function isAlike(next: AnswerShape, before: AnswerShape): boolean {
  if (next.kind === "list" && before.kind === "list") return isAlike(next.item, before.item);
  if (next.kind !== "group" || before.kind !== "group") return next.kind === before.kind;
  return next.fields.some(({ name }) => before.fields.some((field) => field.name === name));
}
