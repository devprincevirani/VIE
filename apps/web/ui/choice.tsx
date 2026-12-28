/** A few buttons of which one is chosen, such as "Flat" and "3D". */
export function Choice<Value extends string>({
  label,
  options,
  value,
  onChange,
  wide = false,
}: {
  /** What a person chooses. Only a screen reader needs it. */
  label: string;
  options: readonly (readonly [value: Value, name: string])[];
  value: Value;
  onChange: (value: Value) => void;
  wide?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`flex-wrap gap-0.5 rounded-[0.625rem] bg-idle-band p-0.75 ${wide ? "flex" : "inline-flex"}`}
    >
      {options.map(([option, name]) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          onClick={() => {
            onChange(option);
          }}
          className="min-h-11 flex-1 cursor-pointer rounded-[0.4375rem] px-3.5 font-semibold whitespace-nowrap text-idle-ink transition-colors duration-150 hover:bg-card/60 aria-pressed:bg-signal aria-pressed:text-on-signal"
        >
          {name}
        </button>
      ))}
    </div>
  );
}
