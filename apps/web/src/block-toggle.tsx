type Props = { label: string; checked: boolean; onChange: (checked: boolean) => void };

/** The heading of one of the two blocks of the panel: a checkbox that puts what it names on the map, or takes it off. */
export const BlockToggle = ({ label, checked, onChange }: Props) => (
  <h2>
    <label className="flex min-h-11 items-center gap-3 font-semibold">
      <input type="checkbox" className="size-[18px] shrink-0" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  </h2>
);
