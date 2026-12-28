import { useEffect, useRef } from "react";

/**
 * For an area that scrolls by itself. What a person chooses on the photo then also comes into view
 * in this area. The row has the number as "data-row".
 */
export function useChosenRow(selected: number | null) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = list.current?.querySelector(`[data-row="${selected}"]`)?.getBoundingClientRect();
    const area = list.current?.getBoundingClientRect();
    if (!list.current || !row || !area) return;
    if (row.top < area.top + row.height || row.bottom > area.bottom) {
      list.current.scrollTop += row.top - area.top - (area.height - row.height) / 2;
    }
  }, [selected]);
  return list;
}
