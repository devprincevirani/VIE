const SHAPES = {
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  moon: "M20 14.2A8.3 8.3 0 0 1 9.8 4a8.3 8.3 0 1 0 10.2 10.2",
  photo: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4",
  grid: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
  chip: "M6.5 6.5h11v11h-11zM10 10h4v4h-4zM9 3v3.5M15 3v3.5M9 17.5V21M15 17.5V21M3 9h3.5M3 15h3.5M17.5 9H21M17.5 15H21",
  pulse: "M3 12h4l2.5-7 5 14L17 12h4",
  blocks: "M4 4h16v6H4zM4 14h7v6H4zM15 14h5v6h-5z",
  form: "M5 3.5h14v17H5zM8.5 8.5h7M8.5 12h7M8.5 15.5h4",
  person: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4.5 20.5c.6-3.9 3.6-5.9 7.5-5.9s6.9 2 7.5 5.9",
  people:
    "M9 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M2.5 19.5c.4-3.5 3-5.3 6.5-5.3s6.1 1.8 6.5 5.3M15.5 4.9a3.5 3.5 0 0 1 0 6.2M17.8 14.6c2.2.6 3.5 2.3 3.7 4.9",
  laptop: "M5 5h14v10H5zM2.5 19h19",
  cloud: "M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 11a3.8 3.8 0 0 1-.5 7.5z",
  check: "m5 12.5 4.5 4.5L19 7.5",
  chevron: "m6 9 6 6 6-6",
  back: "m15 6-6 6 6 6",
  next: "m9 6 6 6-6 6",
  table: "M4 5h16v14H4zM4 10h16M4 14.5h16M10 10v9",
  filter: "M4 7h16M7 12h10M10 17h4",
  cross: "m6 6 12 12M18 6 6 18",
  pencil: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  plus: "M12 5v14M5 12h14",
  trash: "M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13",
  copy: "M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4",
  download: "M12 4v11M7 10.5l5 5 5-5M5 20h14",
  "turn-left": "M8 5 4 9l4 4M4 9h9a6 6 0 0 1 0 12h-2",
  "turn-right": "m16 5 4 4-4 4M20 9h-9a6 6 0 0 0 0 12h2",
  reset: "M4 5v5h5M4.5 14a8 8 0 1 0 1.6-8.2L4 10",
} as const;

export type IconName = keyof typeof SHAPES;

/** A small drawing next to words. It says nothing to a screen reader, so the words must be there. */
export function Icon({ name, className = "size-5.5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={SHAPES[name]} />
    </svg>
  );
}
