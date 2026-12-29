import { ColorSquare } from "../../ui/color-square";
import { codesIn, colorsIn } from "./colors-in-words";
import { valueInWords } from "./describe-analysis";

/** The value of an attribute. A color has a square next to it, because nobody can read "#a88d72". */
export function ValueInWords({
  value,
  isColor,
  children = valueInWords(value),
}: {
  value: string;
  /** The attribute is about colors, so "Rose" is one too. A code such as "#a88d72" always is. */
  isColor: boolean;
  /** Other words for it. */
  children?: string;
}) {
  const colors = isColor ? colorsIn(value) : codesIn(value);
  return (
    <>
      {colors.length > 0 && <ColorSquare colors={colors} className="mr-2" />}
      {children}
    </>
  );
}
