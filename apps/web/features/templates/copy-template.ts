import type { AnswerField, AnswerShape, ExtractDefinition, TaskDefinition } from "@vie/contracts";

const MAX_NAME = 60;
const MAX_INSTRUCTIONS = 4_000;
const MAX_CHOICES = 50;

/** What the editor starts with. */
export interface TemplateText {
  name: string;
  description: string;
  instructions: string;
  answer: AnswerShape;
}

const text = (hint: string): AnswerShape => ({ kind: "text", hint });
const choice = (choices: string[]): AnswerShape => ({ kind: "choice", hint: "", choices });
const BOX: AnswerShape = { kind: "box", hint: "" };
const group = (fields: AnswerField[]): AnswerShape => ({ kind: "group", hint: "", fields });
const listOf = (fields: AnswerField[]): AnswerShape => ({
  kind: "list",
  hint: "",
  item: group(fields),
});

/** Works as it is, and shows a sentence, choices, a place and a list. */
export const NEW_TEMPLATE: TemplateText = {
  name: "",
  description: "",
  instructions: "",
  answer: group([
    { name: "summary", shape: text("what the photo shows, in one sentence") },
    {
      name: "objects",
      shape: listOf([
        { name: "name", shape: text("what it is") },
        { name: "condition", shape: choice(["good", "worn", "broken"]) },
        { name: "place", shape: BOX },
      ]),
    },
  ]),
};

interface Template {
  name: string;
  description: string;
  task: TaskDefinition;
}

export function textOf({ name, description, task }: Template): TemplateText {
  const { instructions, answer } = asExtract(task);
  return { name, description, instructions, answer };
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
  const fields: AnswerField[] = [
    { name: "label", shape: choice(labels.map(({ name }) => name)) },
    ...task.attributes.map(({ name, allowed_values }) => ({ name, shape: choice(allowed_values) })),
    { name: "place", shape: BOX },
  ];
  return {
    type: "extract",
    instructions: listLabels(labels),
    answer: group([{ name: "objects", shape: listOf(fields) }]),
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
