/** How much of something is done or certain. Write the number next to it, because only eyes see this. */
export function Meter({
  share,
  className = "",
}: {
  /** From 0 to 1. */
  share: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`block h-1.5 overflow-hidden rounded-full bg-idle-band ${className}`}
    >
      <span
        className="block h-full rounded-full bg-signal transition-[width] duration-300"
        style={{ width: `${Math.min(Math.max(share, 0), 1) * 100}%` }}
      />
    </span>
  );
}
