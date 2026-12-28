import type { AnswerField, AnswerShape, TaskDefinition } from "@vie/contracts";

/** What belongs in a field, in the words of someone who is not a developer. */
export function kindInWords(shape: AnswerShape): string {
  switch (shape.kind) {
    case "text":
      return "text";
    case "number":
      return "a number";
    case "yes_no":
      return "yes or no";
    case "box":
      return "a place on the photo";
    case "choice":
      return `one of: ${shape.choices.join(", ")}`;
    case "group":
      return "a group with:";
    case "list":
      return shape.item.kind === "group"
        ? "a list. Each item has:"
        : `a list. Each item is ${kindInWords(shape.item)}`;
  }
}

/** The fields of a group, also when the group is the item of a list. */
export function fieldsIn(shape: AnswerShape): AnswerField[] {
  if (shape.kind === "list") return fieldsIn(shape.item);
  return shape.kind === "group" ? shape.fields : [];
}

/** A hint can be at a list or at its item. */
export function hintOf(shape: AnswerShape): string {
  return shape.hint === "" && shape.kind === "list" ? hintOf(shape.item) : shape.hint;
}

function allNames(shape: AnswerShape): string[] {
  return fieldsIn(shape).flatMap(({ name, shape: inner }) => [name, ...allNames(inner)]);
}

const SHOWN_NAMES = 6;

/** A few names from a template, so a person knows it again. */
export function describeTask(task: TaskDefinition): string {
  const isDetect = task.type === "detect";
  const names = isDetect
    ? task.labels.map(({ name }) => name.replaceAll("_", " "))
    : [...new Set(allNames(task.answer))];
  if (names.length === 0) return "Gives you a list.";
  const more = names.length - SHOWN_NAMES;
  const shown = names.slice(0, SHOWN_NAMES).join(", ");
  return `${isDetect ? "Finds" : "Gives you"}: ${shown}${more > 0 ? ` and ${more} more` : ""}`;
}
