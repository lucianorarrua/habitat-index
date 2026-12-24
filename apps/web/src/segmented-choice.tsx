import { type ReactNode, useId } from "react";

type Props<T extends string | number> = {
  legend: string;
  /** For a choice whose options already say what it is about: only a screen reader gets the legend. */
  hidesLegend?: boolean;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  children?: ReactNode;
};

/** One choice out of a few, side by side, on the shell's green. `children` go under the options. */
export function SegmentedChoice<T extends string | number>({ legend, hidesLegend = false, options, value, onChange, children }: Props<T>) {
  const name = useId();
  return (
    <fieldset>
      <legend className={hidesLegend ? "sr-only" : "mb-2 text-label font-semibold"}>{legend}</legend>
      <div className="flex rounded-control bg-shell-deep p-[3px]">
        {options.map((option) => (
          <label
            key={option.value}
            className="grid h-11 flex-1 place-items-center rounded-[4px] text-shell-muted hover:text-surface has-checked:bg-surface has-checked:font-semibold has-checked:text-shell has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-surface"
          >
            <input type="radio" className="sr-only" name={name} checked={value === option.value} onChange={() => onChange(option.value)} />
            {option.label}
          </label>
        ))}
      </div>
      {children}
    </fieldset>
  );
}
