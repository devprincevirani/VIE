import type { AnswerField, AnswerShape, ExtractDefinition, TaskDefinition } from "@vie/contracts";
import { writeExample } from "./read-structure";

const MAX_NAME = 60;
const MAX_INSTRUCTIONS = 4_000;
const MAX_CHOICES = 50;

/** What a person types in the editor. */
export interface TemplateText {
  name: string;
  description: string;
  instructions: string;
  /** The JSON that shows what the answer looks like. */
  example: string;
}

/** Works as it is, and shows a sentence, choices, a place and a list. */
export const NEW_TEMPLATE: TemplateText = {
  name: "",
  description: "",
  instructions: "",
  example: `{
  "summary": "what the photo shows, in one sentence",
  "objects": [
    {
      "name": "what it is",
      "condition": "good | worn | broken",
      "place": "box"
    }
  ]
}`,
};

interface Template {
  name: string;
  description: string;
  task: TaskDefinition;
}

export function textOf({ name, description, task }: Template): TemplateText {
  const { instructions, answer } = asExtract(task);
  return { name, description, instructions, example: writeExample(answer) };
}

/** The text of a new template that starts like this one, with a name that is still free. */
export function copyOf(template: Template, takenNames: string[]): TemplateText {
  const start = `${template.name.slice(0, MAX_NAME - 10)} copy`;
  let name = start;
  for (let count = 2; takenNames.includes(name); count += 1) name = `${start} ${count}`;
  return { ...textOf(template), name };
}

/** People can only write instructions, so a list of objects becomes instructions with that list. */
export function asExtract(task: TaskDefinition): ExtractDefinition {
  if (task.type === "extract") return task;
  const labels = task.labels.slice(0, MAX_CHOICES);
  const choice = (choices: string[]): AnswerShape => ({ kind: "choice", hint: "", choices });
  const fields: AnswerField[] = [
    { name: "label", shape: choice(labels.map(({ name }) => name)) },
    ...task.attributes.map(({ name, allowed_values }) => ({ name, shape: choice(allowed_values) })),
    { name: "place", shape: { kind: "box", hint: "" } },
  ];
  const objects: AnswerShape = {
    kind: "list",
    hint: "",
    item: { kind: "group", hint: "", fields },
  };
  return {
    type: "extract",
    instructions: listLabels(labels),
    answer: { kind: "group", hint: "", fields: [{ name: "objects", shape: objects }] },
  };
}

function listLabels(labels: { name: string; description: string }[]): string {
  const write = (lines: string[]) =>
    ["Find every object in this photo that is on this list:", ...lines].join("\n");
  const full = write(
    labels.map(({ name, description }) => `- ${name}${description && `: ${description}`}`),
  );
  // The names alone always fit.
  return full.length <= MAX_INSTRUCTIONS ? full : write(labels.map(({ name }) => `- ${name}`));
}
