import { SEVERITY_STYLE, SEVERITY_BANDS } from "./crime-groups.ts";

/** The colours of the scale of Severity (Gravedad), mildest first. */
export const SeverityScale = () => (
  <ul className="flex text-center tabular-nums">
    {SEVERITY_BANDS.map(({ id, label }) => (
      <li key={id} className={`flex-1 py-1.5 ${SEVERITY_STYLE[id]}`}>
        {label}
      </li>
    ))}
  </ul>
);
