import type { ExportedIncident } from "@habitat/shared";
import { IncidentTile } from "./tile.tsx";

type Props = {
  incident: ExportedIncident;
  /** What it says under the title; the empty ones are left out. */
  facts: (string | null)[];
  onOpen: () => void;
};

/** An Incident in a list, which opens its detail. */
export const IncidentRow = ({ incident, facts, onOpen }: Props) => (
  <li className="border-t border-joint">
    <button type="button" data-incident={incident.id} className="flex w-full items-start gap-3 py-3 text-left hover:bg-joint/50" onClick={onOpen}>
      <IncidentTile type={incident.crimeType} size={34} />
      <span>
        <span className="block font-semibold">{incident.title}</span>
        <span className="text-ink-soft">{facts.filter(Boolean).join(". ")}</span>
      </span>
    </button>
  </li>
);
