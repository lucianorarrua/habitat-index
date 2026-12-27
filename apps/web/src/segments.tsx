import { useId } from "react";

const TONE = {
  /** On the shell's green. */
  shell: {
    track: "bg-shell-deep",
    option: "text-shell-muted hover:text-surface has-checked:bg-surface has-checked:text-shell has-focus-visible:outline-surface",
  },
  /** On a light sheet. */
  surface: { track: "bg-joint", option: "text-ink hover:text-shell has-checked:bg-shell has-checked:text-surface has-focus-visible:outline-ink" },
};

type Props<T extends string | number> = {
  legend: string;
  /** Whether the legend is only for a screen reader. */
  hidesLegend?: boolean;
  /** `spoken` is what a screen reader says when the label is an abbreviation. */
  options: readonly { value: T; label: string; spoken?: string }[];
  value: T;
  onChange: (value: T) => void;
  tone?: keyof typeof TONE;
};

/** One option out of a few, side by side: the Layer, how it is seen, the type of dwelling or the period. */
export function Segments<T extends string | number>({ legend, hidesLegend = false, options, value, onChange, tone = "shell" }: Props<T>) {
  const name = useId();
  return (
    <fieldset>
      <legend className={hidesLegend ? "sr-only" : "mb-2 text-label font-semibold"}>{legend}</legend>
      <div className={`flex rounded-control p-[3px] ${TONE[tone].track}`}>
        {options.map((option) => (
          <label
            key={option.value}
            className={`grid h-11 flex-1 place-items-center rounded-[4px] has-checked:font-semibold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 ${TONE[tone].option}`}
          >
            <input type="radio" className="sr-only" name={name} aria-label={option.spoken} checked={value === option.value} onChange={() => onChange(option.value)} />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
