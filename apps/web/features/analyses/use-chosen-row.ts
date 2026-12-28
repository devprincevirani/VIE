import { useEffect, useRef } from "react";

/**
 * For the card of a panel. The margins keep everything in it that gets the focus out from under the
 * photo and the menu, which stay in their place on a phone.
 */
export const STAYS_IN_VIEW =
  "max-lg:**:scroll-mb-20 max-lg:[@media(min-height:36rem)]:**:scroll-mt-[calc(min(50svh,20rem)+4rem)] lg:**:scroll-mt-12";

/**
 * For an area that scrolls by itself. What a person chooses on the photo then also comes into view
 * in this area. A row has its number as "data-row".
 */
export function useChosenRow(selected: number | null | readonly number[]) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chosen = list.current?.querySelector('[aria-pressed="true"]');
    const row = chosen?.getBoundingClientRect();
    const area = list.current?.getBoundingClientRect();
    if (!list.current || !row || !area) return;
    // The title of a group stays at the top, and covers a row there.
    const top = area.top + (chosen?.matches("[data-row]") ? row.height : 0);
    if (row.top < top || row.bottom > area.bottom) {
      list.current.scrollTop += row.top - area.top - (area.height - row.height) / 2;
    }
  }, [selected]);
  return list;
}
