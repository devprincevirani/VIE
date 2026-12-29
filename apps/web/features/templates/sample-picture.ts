import { colorsIn, findColorAttributes } from "../analyses/colors-in-words";
import { type NumberedObject, sameNameKey } from "../analyses/describe-analysis";

/** The size of a normal photo. */
export const PICTURE = { width: 1200, height: 800 };

/** Quiet, because the marks of the page are bright. */
const FILLS = ["#8fa5a8", "#c3a98a", "#7f9385", "#a9929f", "#d2bf96", "#8794ab"];

type Draw = (x: number, y: number, width: number, height: number, fill: string) => string;
/** Simple forms that are nothing in particular, because VIE does not know what a photo will show. */
const FORMS: Draw[] = [
  (x, y, width, height, fill) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="26" fill="${fill}"/>`,
  (x, y, width, height, fill) =>
    `<ellipse cx="${x + width / 2}" cy="${y + height / 2}" rx="${width / 2}" ry="${height / 2}" fill="${fill}"/>`,
  (x, y, width, height, fill) =>
    `<path d="M${x} ${y + height}V${y + height / 2}a${width / 2} ${height / 2} 0 0 1 ${width} 0v${height / 2}z" fill="${fill}"/>`,
  (x, y, width, height, fill) =>
    `<path d="M${x + width / 2} ${y}l${width / 2} ${height / 2}l${-width / 2} ${height / 2}l${-width / 2} ${-height / 2}z" fill="${fill}"/>`,
  (x, y, width, height, fill) =>
    `<path d="M${x + width / 2} ${y}l${width / 2} ${height}h${-width}z" fill="${fill}"/>`,
];

/**
 * A drawing in place of a photo, as an address. Every object is a form that fills its box. Things
 * with the same name look the same, and a color in the answer is the color of the form.
 */
export function drawPicture(objects: NumberedObject[]): string {
  const { width, height } = PICTURE;
  const colors = findColorAttributes(objects.map(({ object }) => object));
  const kinds = [...new Set(objects.map(({ object }) => sameNameKey(object.label)))];
  const forms = objects.map(({ object: { label, attributes, box } }) => {
    const kind = kinds.indexOf(sameNameKey(label));
    const [color] = Object.entries(attributes)
      .filter(([name]) => colors.has(name))
      .flatMap(([, value]) => colorsIn(value));
    const draw = FORMS[kind % FORMS.length];
    const [x, y, wide, tall] = [
      box.x * width,
      box.y * height,
      box.width * width,
      box.height * height,
    ].map(Math.round) as [number, number, number, number];
    return draw?.(x, y, wide, tall, color ?? FILLS[kind % FILLS.length] ?? "") ?? "";
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#e3e6e4"/><rect y="${height * 0.72}" width="100%" height="100%" fill="#d3d7d4"/>${forms.join("")}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
