import type { Neighborhood } from "./neighborhoods.ts";
import { countIncidents, formatNumber } from "./text.ts";

type Props = {
  neighborhoods: Neighborhood[];
  /** How many Incidents without a mark name no neighborhood, and so are in none of these. */
  unnamed: number;
  onSelect: (neighborhood: Neighborhood) => void;
};

/** The neighborhoods with Incidents that have no mark, each one a way into its panel. */
export function NeighborhoodList({ neighborhoods, unnamed, onSelect }: Props) {
  const listed = neighborhoods.filter(({ withoutMark }) => withoutMark.length > 0);
  const named = listed.reduce((total, { withoutMark }) => total + withoutMark.length, 0);

  return (
    <>
      <p className="mb-4 text-ink-soft tabular-nums">
        {countIncidents(named + unnamed)} con los filtros elegidos. {named + unnamed === 1 ? "No tiene" : "No tienen"} marcador porque solo se
        conoce la calle o el barrio. {listed.length > 0 && "Elegí un barrio para verlos."}
      </p>
      <ul>
        {listed.map((neighborhood) => (
          <li key={neighborhood.key} className="border-t border-joint">
            <button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left hover:bg-joint/50" onClick={() => onSelect(neighborhood)}>
              <span className="font-semibold">{neighborhood.name}</span>
              <span className="text-ink-soft tabular-nums">
                {formatNumber(neighborhood.withoutMark.length)}
                <span className="sr-only"> sin marcador</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {unnamed > 0 && (
        <p className="border-t border-joint pt-4 tabular-nums">
          {countIncidents(unnamed)} {unnamed === 1 ? "no nombra" : "no nombran"} ningún barrio, así que no {unnamed === 1 ? "está" : "están"} en
          ningún panel de barrio.
        </p>
      )}
    </>
  );
}
