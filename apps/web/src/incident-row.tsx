import type { ExportedIncident } from "@habitat/shared";
import { IncidentTile } from "./tile.tsx";

type Props = {
  incident: ExportedIncident;
  /** What it says under the title; the empty ones are left out. */
  facts: (string | null)[];
  /** What it adds to the weighted sum of a Cell, in the panel of one. */
  contribution?: string | undefined;
  onOpen: () => void;
};

/** An Incident in a list, which opens its detail. */
export const IncidentRow = ({ incident, facts, contribution, onOpen }: Props) => (
  <li className="border-t border-joint">
    <button type="button" data-incident={incident.id} className="flex w-full items-start gap-3 py-3 text-left hover:bg-joint/50" onClick={onOpen}>
      <IncidentTile type={incident.crimeType} size={34} />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{incident.title}</span>
        <span className="text-ink-soft">{facts.filter(Boolean).join(". ")}</span>
      </span>
      {contribution && (
        <span className="shrink-0 font-semibold tabular-nums">
          <span className="sr-only">Aporta </span>
          {contribution}
        </span>
      )}
    </button>
  </li>
);
