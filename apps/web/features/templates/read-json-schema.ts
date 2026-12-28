import { type AnswerField, type AnswerShape, MAX_ANSWER_FIELDS } from "@vie/contracts";
import { type JsonObject, type JsonValue, MAX_NESTING, Mistake, TOO_DEEP } from "./json-value";

/*
 * Developers often have a JSON Schema already. VIE reads the part of it that an answer can have.
 * Rules such as "required" or "minimum" change nothing: every field is always in the answer.
 */

const SIMPLE = { string: "text", number: "number", integer: "number", boolean: "yes_no" } as const;
/** These change what the answer looks like, so VIE must not skip them without a word. */
const NOT_POSSIBLE = ["oneOf", "allOf", "not", "if", "const", "patternProperties", "prefixItems"];
const SIDES = ["x", "y", "width", "height"];

/** An example can also have a field "type", so the other parts of a schema must be there too. */
export function isJsonSchema(value: JsonValue): value is JsonObject {
  if (!(value instanceof Map)) return false;
  const holds = (word: string) => value.get(word) instanceof Map;
  if (typeof value.get("$schema") === "string") {
    return ["type", "properties", "items", "$ref"].some((word) => value.has(word));
  }
  const type = value.get("type");
  return (
    (type === "object" && holds("properties")) ||
    (type === "array" && holds("items")) ||
    (typeof value.get("$ref") === "string" && (holds("$defs") || holds("definitions")))
  );
}

export function readJsonSchema(root: JsonObject): AnswerShape {
  let fieldCount = 0;

  /** `name` is the field of this part. `inside` has the references that led to it. */
  const read = (
    written: JsonValue,
    name: string | null,
    inside: string[],
    level = 1,
  ): AnswerShape => {
    if (level > MAX_NESTING) throw new Mistake(TOO_DEEP);
    const part = written instanceof Map ? withoutNull(written, name) : new Map<string, JsonValue>();
    for (const word of NOT_POSSIBLE) {
      if (part.has(word)) throw mistake(name, `VIE cannot use "${word}" of a JSON Schema.`);
    }
    const hint = readText(part.get("description"));

    const reference = part.get("$ref");
    if (typeof reference === "string") {
      if (inside.includes(reference)) {
        throw mistake(name, "this part contains itself, and an answer cannot do that.");
      }
      const shape = read(find(root, reference, name), name, [...inside, reference], level + 1);
      return hint === "" ? shape : { ...shape, hint };
    }

    const type = readType(part, name);
    if (type === "enum") return { kind: "choice", hint, choices: readEnum(part, name) };
    if (type === "array") {
      const items = part.get("items");
      if (!(items instanceof Map)) throw mistake(name, 'say what is in this list with "items".');
      return { kind: "list", hint, item: read(items, name, inside, level + 1) };
    }
    if (type !== "object") return { kind: SIMPLE[type], hint };

    const properties = part.get("properties");
    if (!(properties instanceof Map) || properties.size === 0) {
      throw mistake(name, 'name the fields of this object under "properties".');
    }
    // References can repeat a part very often, so this stops before the browser gets slow.
    fieldCount += properties.size;
    if (fieldCount > MAX_ANSWER_FIELDS) {
      throw new Mistake(`Use at most ${MAX_ANSWER_FIELDS} fields.`);
    }
    const fields = Array.from(properties, ([field, inner]): AnswerField => ({
      name: field,
      shape: read(inner, field, inside, level + 1),
    }));
    if (!isBox(fields)) return { kind: "group", hint, fields };
    // The answer has one field for a box, not four.
    fieldCount -= fields.length;
    return { kind: "box", hint };
  };

  return read(root, null, []);
}

const mistake = (name: string | null, message: string) =>
  new Mistake(
    name === null ? message.charAt(0).toUpperCase() + message.slice(1) : `"${name}": ${message}`,
  );

const readText = (value: JsonValue | undefined) => (typeof value === "string" ? value.trim() : "");

const isNull = (part: JsonValue) => part instanceof Map && part.get("type") === "null";

/** "This or null" is the same as "this", because every field can be null. */
function withoutNull(part: JsonObject, name: string | null): JsonObject {
  const options = part.get("anyOf");
  if (options === undefined) return part;
  const [only, ...others] = Array.isArray(options)
    ? options.filter((option) => !isNull(option))
    : [];
  if (!(only instanceof Map) || others.length > 0) {
    throw mistake(name, 'VIE can use "anyOf" only for one type and null.');
  }
  const outer = new Map(part);
  outer.delete("anyOf");
  // What stands outside, such as the description, is about this field, so it wins.
  return withoutNull(new Map([...only, ...outer]), name);
}

function readType(
  part: JsonObject,
  name: string | null,
): keyof typeof SIMPLE | "array" | "object" | "enum" {
  if (part.has("enum")) return "enum";
  const written = part.get("type");
  const types = (Array.isArray(written) ? written : [written]).filter((type) => type !== "null");
  const [type = part.has("properties") ? "object" : part.has("items") ? "array" : undefined] =
    types;
  if (types.length > 1) throw mistake(name, "VIE can use only one type for a field.");
  if (type === "array" || type === "object") return type;
  if (typeof type === "string" && Object.hasOwn(SIMPLE, type)) return type as keyof typeof SIMPLE;
  throw mistake(name, 'say its "type", such as "string", "number" or "boolean".');
}

function readEnum(part: JsonObject, name: string | null): string[] {
  const written = part.get("enum");
  const choices = Array.isArray(written) ? written.filter((choice) => choice !== null) : [];
  if (choices.length === 0 || !choices.every((choice) => typeof choice === "string")) {
    throw mistake(name, 'the choices in "enum" must be texts, such as ["low", "high"].');
  }
  return choices;
}

/** Follows a reference to a part that the schema has at its end. */
function find(root: JsonObject, reference: string, name: string | null): JsonValue {
  const [, place = "", key = ""] = /^#\/(\$defs|definitions)\/([^/]+)$/.exec(reference) ?? [];
  const parts = root.get(place);
  // "/" and "~" are written this way in a reference.
  const found =
    parts instanceof Map ? parts.get(key.replaceAll("~1", "/").replaceAll("~0", "~")) : undefined;
  if (found === undefined)
    throw mistake(name, `VIE cannot find "${reference}" in the JSON Schema.`);
  return found;
}

const isBox = (fields: AnswerField[]) =>
  fields.length === SIDES.length &&
  fields.every(({ name, shape }) => SIDES.includes(name) && shape.kind === "number");
