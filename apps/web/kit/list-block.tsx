"use client";

import { Fragment, useEffect, useId, useRef } from "react";
import type { Schema } from "../lib/api";
import { Button, ButtonLink } from "../ui/button";
import { Card, PHOTO_GRID } from "../ui/card";
import { EmptyState, Loading } from "../ui/page";
import { type Item, type ListAnswer, useList } from "./use-list";

interface ListSource<T extends Item> {
  title?: string;
  /** The address in the API, such as "/api/v1/analyses". */
  from: string;
  /** Checks the answer. It comes from @vie/contracts. */
  schema: Schema<ListAnswer<T>>;
  /** Shown when there is nothing, with a link to what a person can do. */
  empty: { text: string; link?: { href: string; name: string } };
  /** While this is true for an item, the list looks for news every few seconds. */
  canChange?: (item: T) => boolean;
}

export interface CardsOptions<T extends Item> extends ListSource<T> {
  card?: (item: T) => React.ReactNode;
  /**
   * Instead of "card", for a part that puts several items in one card. It makes the whole list, and
   * marks each item with data-item, so the keyboard can go on there.
   */
  cardsOf?: (items: T[]) => React.ReactNode;
  /** Items with the same words stand together, for example all of one day. */
  groupBy?: (item: T) => string;
}

export interface RowsOptions<T extends Item> extends ListSource<T> {
  /** What to show of each item, and its name. The first one is the most important. */
  columns: { [Key in keyof T]?: string };
}

export function CardsBlock<T extends Item>({ card, cardsOf, groupBy, ...source }: CardsOptions<T>) {
  return (
    <ListBlock {...source}>
      {(items) => {
        const groups = groupBy ? [...Map.groupBy(items, groupBy)] : [["", items] as const];
        return groups.map(([name, group]) => (
          <Fragment key={name}>
            {name !== "" && <h2 className="pt-6 pb-3 text-title font-bold first:pt-0">{name}</h2>}
            {cardsOf?.(group) ?? (
              <ul role="list" className={PHOTO_GRID}>
                {group.map((item) => (
                  <li key={item.id} data-item={item.id} tabIndex={-1}>
                    {card?.(item)}
                  </li>
                ))}
              </ul>
            )}
          </Fragment>
        ));
      }}
    </ListBlock>
  );
}

export function RowsBlock<T extends Item>({ columns, ...source }: RowsOptions<T>) {
  const shown = Object.entries(columns) as [keyof T & string, string][];
  return (
    <ListBlock {...source}>
      {(items) => (
        <Card
          className="px-5 py-1"
          style={
            {
              "--columns": `minmax(0,2fr) repeat(${shown.length - 1},minmax(0,1fr))`,
            } as React.CSSProperties
          }
        >
          {/* A phone has no space for columns, so there each value has its name next to it. */}
          <div
            aria-hidden="true"
            className="hidden gap-x-5 py-2.5 text-small text-ink-soft sm:grid sm:grid-cols-(--columns)"
          >
            {shown.map(([column, name]) => (
              <span key={column}>{name}</span>
            ))}
          </div>
          <ul role="list">
            {items.map((item) => (
              <li
                key={item.id}
                data-item={item.id}
                tabIndex={-1}
                className="grid min-h-14 content-center items-center gap-x-5 gap-y-0.5 border-t border-line py-2.5 max-sm:first:border-t-0 sm:grid-cols-(--columns)"
              >
                {shown.map(([column, name], index) => (
                  <span
                    key={column}
                    className={`wrap-anywhere ${index === 0 ? "font-semibold" : ""}`}
                  >
                    <span className={index === 0 ? "sr-only" : "text-ink-soft sm:sr-only"}>
                      {name}:{" "}
                    </span>
                    {String(item[column] ?? "None")}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </ListBlock>
  );
}

/** Every state of a list: loading, empty, failed, and more to show. */
function ListBlock<T extends Item>({
  title,
  from,
  schema,
  empty,
  canChange,
  children,
}: ListSource<T> & { children: (items: T[]) => React.ReactNode }) {
  const { items, nextCursor, loading, problem, askedForMore, firstNew, loadMore } = useList(
    from,
    schema,
    canChange,
  );
  const block = useRef<HTMLElement>(null);
  const titleId = useId();

  const newItem = firstNew === null ? undefined : items[firstNew]?.id;
  useEffect(() => {
    if (newItem === undefined) return;
    const element = block.current?.querySelector<HTMLElement>(`[data-item="${newItem}"]`);
    (element?.querySelector<HTMLElement>("a, button") ?? element)?.focus();
  }, [newItem]);

  return (
    <section ref={block} {...(title !== undefined && { "aria-labelledby": titleId })}>
      {title !== undefined && (
        <h2 id={titleId} className="pb-3 text-title font-bold">
          {title}
        </h2>
      )}
      {items.length > 0 && children(items)}
      {loading && items.length === 0 && <Loading />}
      {items.length === 0 && nextCursor === null && (
        <EmptyState text={empty.text}>
          {empty.link && (
            <ButtonLink tone="solid" href={empty.link.href}>
              {empty.link.name}
            </ButtonLink>
          )}
        </EmptyState>
      )}
      {problem !== null && (
        <p role="alert" className="pt-5 text-bad">
          {problem}
        </p>
      )}
      {(problem !== null || askedForMore || typeof nextCursor === "string") && (
        <Button className="mt-5" blocked={loading} onClick={loadMore}>
          {loading ? "Loading…" : problem === null ? "Show older" : "Try again"}
        </Button>
      )}
    </section>
  );
}
