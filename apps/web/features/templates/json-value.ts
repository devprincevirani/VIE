/** JSON as a person wrote it. A Map shows when a field is there twice, and keeps the order. */
export type JsonValue = string | number | boolean | null | JsonValue[] | Map<string, JsonValue>;
export type JsonObject = Map<string, JsonValue>;

/** Its message is for the person who wrote the JSON. */
export class Mistake extends Error {}

export const TOO_DEEP = "The answer has too many parts inside each other.";
/** Far more than an answer can have. It keeps the browser from running out of memory. */
export const MAX_NESTING = 50;
