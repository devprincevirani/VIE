import { type AnswerShape, answerSchema, countFields, MAX_ANSWER_FIELDS } from "@vie/contracts";

/*
 * People show the answer they want with an example. A text in it says what belongs there:
 *   "text", "number", "yes/no", "box"   the kind of answer, also as "number: how many are open"
 *   "how bad: low | high"               one of these choices, with or without the part before ": "
 *   any other sentence                  a text, and the sentence tells the AI what to write
 * A "\" before "|", ":" or "\" makes it an ordinary character.
 */

/** A Map shows when a field is there twice. */
type Value = string | number | boolean | null | Value[] | Map<string, Value>;

/** Its message is for the person who wrote the example. */
class Mistake extends Error {}

const TOO_DEEP = "The answer has too many parts inside each other.";

/** Turns an example of the answer into its shape. Text around the example is fine. */
export function readStructure(
  text: string,
): { shape: AnswerShape; problem: null } | { shape: null; problem: string } {
  try {
    return { shape: check(toShape(readExample(text), null)), problem: null };
  } catch (error) {
    if (error instanceof Mistake) return { shape: null, problem: error.message };
    throw error;
  }
}

/** The example that readStructure turns into this shape. Hints of lists and groups are left out. */
export function writeExample(shape: AnswerShape): string {
  return write(shape, "");
}

/** Finds the example in the text, also between the ``` marks of a chat. */
function readExample(text: string): Value {
  const marks = /^\s*(?=[[{])/.exec(text) ?? /```\w*\s*(?=[[{])/.exec(text);
  const start = marks ? marks.index + marks[0].length : text.search(/[[{]/);
  if (start === -1) throw new Mistake("Start with { and end with }, or use [ and ] for a list.");
  return parse(text, start);
}

/** JSON.parse does not say where a mistake is in every browser, and never in plain words. */
function parse(text: string, start: number): Value {
  let at = start;

  const mistake = (message: string, place = at) =>
    new Mistake(`Line ${text.slice(0, place).split("\n").length}: ${message}`);

  const take = (pattern: RegExp): string | undefined => {
    pattern.lastIndex = at;
    const found = pattern.exec(text)?.[0];
    at += found?.length ?? 0;
    return found;
  };

  const readText = (): string | undefined => {
    if (text[at] !== '"') return undefined;
    const place = at;
    const written = take(/"(?:[^"\\\r\n]|\\.)*"/y);
    if (written === undefined) throw mistake('a closing quote " is missing.');
    try {
      return JSON.parse(written) as string;
    } catch {
      throw mistake("this text has a character that VIE cannot read. Check each \\ in it.", place);
    }
  };

  /** Reads until the closing bracket. A comma after the last part is fine. */
  const readParts = (close: "}" | "]", readPart: () => void) => {
    const opened = at;
    at += 1;
    for (;;) {
      take(/\s*/y);
      if (at >= text.length) {
        throw mistake(`the closing ${close} for this ${text.charAt(opened)} is missing.`, opened);
      }
      if (text[at] === close) break;
      readPart();
      const end = at;
      take(/\s*/y);
      if (text[at] === ",") at += 1;
      else if (at < text.length && text[at] !== close) {
        throw mistake(`a comma or a closing ${close} is missing.`, end);
      }
    }
    at += 1;
  };

  const readValue = (level: number): Value => {
    // Far more than an answer can have. It keeps the browser from running out of memory.
    if (level > 50) throw new Mistake(TOO_DEEP);
    take(/\s*/y);
    if (text[at] === "{") {
      const fields = new Map<string, Value>();
      readParts("}", () => {
        const name = readText();
        if (name === undefined) {
          throw mistake('put the name of the field in double quotes, such as "color".');
        }
        if (fields.has(name)) throw mistake(`the field "${name}" is there twice.`);
        take(/\s*/y);
        if (take(/:/y) === undefined) throw mistake(`put a colon : after "${name}".`);
        fields.set(name, readValue(level + 1));
      });
      return fields;
    }
    if (text[at] === "[") {
      const items: Value[] = [];
      readParts("]", () => {
        items.push(readValue(level + 1));
      });
      return items;
    }
    const written = readText();
    if (written !== undefined) return written;
    const simple = take(/(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/iy);
    if (simple === undefined) {
      throw mistake('VIE cannot read this value. Put it in double quotes, such as "text".');
    }
    const word = simple.toLowerCase();
    if (word === "null") return null;
    return word === "true" || word === "false" ? word === "true" : Number(word);
  };

  const value = readValue(1);
  // A bracket that closes too early would silently drop the fields after it.
  const [rest = ""] = text.slice(at).split("```");
  if (/[[\]{}]/.test(rest)) {
    throw mistake("the answer ends here, but there is more after it. Check the brackets.");
  }
  return value;
}

/** `name` is the field that this value belongs to. */
function toShape(value: Value, name: string | null): AnswerShape {
  if (value === null) throw new Mistake(`Say what belongs in ${quote(name)}, for example "text".`);
  if (typeof value === "string") return readHint(value);
  if (typeof value === "number") return { kind: "number", hint: "" };
  if (typeof value === "boolean") return { kind: "yes_no", hint: "" };
  if (isBox(value)) return { kind: "box", hint: "" };
  if (Array.isArray(value)) {
    const example = mergeExamples(value);
    if (example === undefined || example === null) {
      throw new Mistake(`Put one example inside the list${name === null ? "" : ` "${name}"`}.`);
    }
    return { kind: "list", hint: "", item: toShape(example, name) };
  }
  if (value.size === 0) {
    throw new Mistake(`Put a field inside ${quote(name)}, for example {"color": "text"}.`);
  }
  const fields = Array.from(value, ([field, inner]) => ({
    name: field,
    shape: toShape(inner, field),
  }));
  return { kind: "group", hint: "", fields };
}

const quote = (name: string | null) => (name === null ? "the answer" : `"${name}"`);

/** 4 numbers, or x, y, width and height as numbers. */
function isBox(value: Value[] | Map<string, Value>): boolean {
  const values = Array.isArray(value)
    ? value
    : ["x", "y", "width", "height"].map((side) => value.get(side));
  const count = Array.isArray(value) ? value.length : value.size;
  return count === 4 && values.every((each) => typeof each === "number");
}

/** The first example counts. The others only fill in the fields that it does not show. */
function mergeExamples([first, ...others]: Value[]): Value | undefined {
  if (!(first instanceof Map)) return first;
  const merged = new Map(first);
  for (const other of others) {
    if (!(other instanceof Map)) continue;
    for (const [name, value] of other) {
      if (saysNothing(merged.get(name))) merged.set(name, value);
    }
  }
  return merged;
}

const saysNothing = (value: Value | undefined): boolean =>
  value === undefined || value === null || (Array.isArray(value) && value.length === 0);

const KINDS = {
  text: "text",
  string: "text",
  number: "number",
  integer: "number",
  boolean: "yes_no",
  "yes/no": "yes_no",
  box: "box",
} as const;

function readHint(written: string): AnswerShape {
  const text = hideOrdinary(written.trim());
  if (text.includes("|")) return readChoices(text);
  const [, word = "", hint = ""] =
    /^(text|string|number|integer|boolean|yes\/no|box)\s*(?::(.*))?$/is.exec(text) ?? [];
  const kind = KINDS[word.toLowerCase() as keyof typeof KINDS] as
    (typeof KINDS)[keyof typeof KINDS] | undefined;
  return kind === undefined
    ? { kind: "text", hint: showOrdinary(text) }
    : { kind, hint: showOrdinary(hint.trim()) };
}

function readChoices(text: string): AnswerShape {
  const [start = "", hint = ""] = /^([^|]*?):\s/.exec(text) ?? [];
  const choices = text
    .slice(start.length)
    .split("|")
    .map((choice) => showOrdinary(choice.trim()));
  // "red |" is how a single choice is written.
  if (choices.length > 1 && choices.at(-1) === "") choices.pop();
  return { kind: "choice", hint: showOrdinary(hint.trim()), choices };
}

/** Characters with a meaning, and the unused characters that stand for their ordinary form. */
const SPECIAL = "|:\\";
const FIRST_HIDDEN = 0xe000;
const hideOrdinary = (text: string) =>
  text.replace(/\\([|:\\])/g, (_, special: string) =>
    String.fromCharCode(FIRST_HIDDEN + SPECIAL.indexOf(special)),
  );
const showOrdinary = (text: string) =>
  text.replace(/[\ue000-\ue002]/g, (hidden) => SPECIAL.charAt(hidden.charCodeAt(0) - FIRST_HIDDEN));

function write(shape: AnswerShape, indent: string): string {
  if (shape.kind === "list") return `[${write(shape.item, indent)}]`;
  if (shape.kind !== "group") return JSON.stringify(writeHint(shape));
  const inner = `${indent}  `;
  const fields = shape.fields.map(
    ({ name, shape }) => `${inner}${JSON.stringify(name)}: ${write(shape, inner)}`,
  );
  return `{\n${fields.join(",\n")}\n${indent}}`;
}

type SimpleShape = Exclude<AnswerShape, { kind: "list" | "group" }>;

function writeHint(shape: SimpleShape): string {
  const hint = keepOrdinary(shape.hint.trim());
  if (shape.kind === "choice") return writeChoices(hint, shape.choices.map(keepOrdinary));
  if (shape.kind !== "text") {
    const word = shape.kind === "yes_no" ? "yes/no" : shape.kind;
    return hint === "" ? word : `${word}: ${hint}`;
  }
  if (hint === "") return "text";
  // A sentence such as "number" would be read as a kind of answer.
  const read = readHint(hint);
  return read.kind === "text" && read.hint === shape.hint.trim() ? hint : `text: ${hint}`;
}

function writeChoices(hint: string, choices: string[]): string {
  // The first ": " ends the hint, so no other one may come before it.
  const keepColons = (text: string) => text.replace(/:(?=\s|$)/g, "\\:");
  const [first = "", ...others] = choices;
  const start = hint === "" ? keepColons(first) : `${keepColons(hint)}: ${first}`;
  return others.length === 0 ? `${start} |` : [start, ...others].join(" | ");
}

const keepOrdinary = (text: string) => text.replace(/[|\\]/g, "\\$&");

/** The rules that VIE also checks when the template is saved, in words with the field name. */
function check(shape: AnswerShape): AnswerShape {
  if (shape.kind === "box") {
    throw new Mistake('Give the box a name, for example {"place": "box"}.');
  }
  if (countFields(shape) > MAX_ANSWER_FIELDS) {
    throw new Mistake(`Use at most ${MAX_ANSWER_FIELDS} fields.`);
  }
  const result = answerSchema.safeParse(shape);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  const name = findName(shape, issue?.path ?? []);
  throw new Mistake(`${name === "" ? "" : `"${name}": `}${explain(issue)}`);
}

function explain(issue: { code?: string; message: string } | undefined): string {
  if (!issue || issue.code === "invalid_union") return TOO_DEEP;
  // The only rule without words of its own.
  return issue.message.startsWith("Too big")
    ? "Use at most 100 characters for a choice."
    : issue.message;
}

/** The deepest field on the way to a mistake, or "" outside a field. */
function findName(shape: AnswerShape, path: PropertyKey[]): string {
  let name = "";
  let inner: AnswerShape | undefined = shape;
  for (const step of path) {
    if (step === "item" && inner?.kind === "list") inner = inner.item;
    else if (typeof step === "number" && inner?.kind === "group") {
      const field: { name: string; shape: AnswerShape } | undefined = inner.fields[step];
      name = field?.name ?? name;
      inner = field?.shape;
    }
  }
  return name;
}
