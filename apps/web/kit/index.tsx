// Everything a page file needs. The blocks themselves run in the browser, so they are in their own files.
import { Notice, type Tone } from "../ui/notice";
import { FactsBlock, type FactsOptions } from "./facts-block";
import { FormBlock, type FormOptions } from "./form-block";
import { CardsBlock, type CardsOptions, RowsBlock, type RowsOptions } from "./list-block";
import type { Item } from "./use-list";

export { definePage, type Screen } from "./define-page";

/** Cards next to each other, for example photos. */
export const cards = <T extends Item>(options: CardsOptions<T>) => <CardsBlock {...options} />;

/** Rows with columns. */
export const list = <T extends Item>(options: RowsOptions<T>) => <RowsBlock {...options} />;

/** Fields and a button that sends them to the API. */
export const form = (options: FormOptions) => <FormBlock {...options} />;

/** Names with their values from the API, or a few big numbers. */
export const facts = <T,>(options: FactsOptions<T>) => <FactsBlock {...options} />;

/** A message that is always there. */
export const notice = ({ tone, text }: { tone?: Tone; text: string }) => (
  <Notice {...(tone && { tone })}>{text}</Notice>
);
