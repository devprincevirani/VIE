import type { AnswerShape } from "@vie/contracts";

// Short names, so a template reads almost like the JSON that it gives back.

export const text = (hint = ""): AnswerShape => ({ kind: "text", hint });

export const number = (hint = ""): AnswerShape => ({ kind: "number", hint });

export const yesNo = (hint = ""): AnswerShape => ({ kind: "yes_no", hint });

/** A place on the photo. */
export const box = (hint = ""): AnswerShape => ({ kind: "box", hint });

/** One of these words. The hint can be "". */
export const choice = (hint: string, ...choices: string[]): AnswerShape => ({
  kind: "choice",
  hint,
  choices,
});

export const list = (item: AnswerShape): AnswerShape => ({ kind: "list", hint: "", item });

export const group = (fields: Record<string, AnswerShape>): AnswerShape => ({
  kind: "group",
  hint: "",
  fields: Object.entries(fields).map(([name, shape]) => ({ name, shape })),
});
