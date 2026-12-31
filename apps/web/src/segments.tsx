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

/** The bold label, out of sight, already takes its room, so that choosing an option moves none of the others. */
const FITS_LABEL = "flex-auto content-center px-1 text-center text-label leading-tight after:invisible after:h-0 after:overflow-hidden after:font-semibold after:content-[attr(data-label)]";

type Props<T extends string | number> = {
  legend: string;
  /** Whether the legend is only for a screen reader. */
  hidesLegend?: boolean;
  /** Whether each option is as wide as its label asks for, and a long one may take two lines, instead of all being equal. */
  fitsLabels?: boolean;
  /** `spoken` is what a screen reader says when the label is an abbreviation. */
  options: readonly { value: T; label: string; spoken?: string }[];
  value: T;
  onChange: (value: T) => void;
  tone?: keyof typeof TONE;
};

/** One option out of a few, side by side: the Layer, how it is seen, the type of dwelling or the period. */
export function Segments<T extends string | number>({ legend, hidesLegend = false, fitsLabels = false, options, value, onChange, tone = "shell" }: Props<T>) {
  const name = useId();
  return (
    <fieldset>
      <legend className={hidesLegend ? "sr-only" : "mb-2 text-label font-semibold"}>{legend}</legend>
      <div className={`flex rounded-control p-[3px] ${TONE[tone].track}`}>
        {options.map((option) => (
          <label
            key={option.value}
            data-label={option.label}
            className={`grid h-11 ${fitsLabels ? FITS_LABEL : "flex-1"} place-items-center rounded-[4px] has-checked:font-semibold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 ${TONE[tone].option}`}
          >
            <input type="radio" className="sr-only" name={name} aria-label={option.spoken} checked={value === option.value} onChange={() => onChange(option.value)} />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
