import { fieldInWords, nameInWords, type NumberedObject, readable } from "./describe-analysis";
import { findColorAttributes } from "./colors-in-words";
import type { Check, Checks } from "./use-checks";
import { ValueInWords } from "./value-in-words";

const CELL = "px-2.5 py-2 align-top first:pl-4 last:pr-4";

/** The objects in rows, for people. A column for every attribute that any object has. */
export function DataTable({ objects, checks }: { objects: NumberedObject[]; checks: Checks }) {
  const attributes = [...new Set(objects.flatMap(({ object }) => Object.keys(object.attributes)))];
  const aboutColors = findColorAttributes(objects.map(({ object }) => object));
  const hasChecks = objects.some(({ object }) => checks.has(object.id));
  const columns = [
    "No.",
    "Name",
    ...attributes.map(fieldInWords),
    ...(hasChecks ? ["Your check"] : []),
  ];
  return (
    <div
      role="region"
      aria-label="Objects as a table"
      tabIndex={0}
      className="min-h-0 flex-1 overflow-auto -outline-offset-3 max-lg:max-h-[60svh]"
    >
      <table className="w-full text-left text-small">
        <caption className="sr-only">What the AI found, one row for each object</caption>
        <thead>
          <tr>
            {columns.map((name, index) => (
              <th
                // An attribute can also be called "name".
                key={index}
                scope="col"
                className={`${CELL} sticky top-0 bg-card font-normal whitespace-nowrap text-ink-soft shadow-[0_1px_0_var(--color-line)]`}
              >
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {objects.map(({ number, object }) => (
            <tr key={object.id} className="border-t border-line first:border-t-0">
              <td className={`${CELL} tabular-nums`}>{number}</td>
              <th scope="row" className={`${CELL} font-semibold`}>
                {nameInWords(object.label)}
              </th>
              {attributes.map((name) => (
                <td key={name} className={CELL}>
                  <ValueInWords
                    value={object.attributes[name] ?? ""}
                    isColor={aboutColors.has(name)}
                  />
                </td>
              ))}
              {hasChecks && <td className={CELL}>{describeCheck(checks.get(object.id))}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function describeCheck(check: Check | undefined): string {
  if (!check) return "";
  if (check.label !== undefined) return readable(check.label);
  return check.verdict === "right" ? "Right" : "Wrong";
}
