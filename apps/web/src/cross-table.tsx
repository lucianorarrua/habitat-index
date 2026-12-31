import { LEVELS } from "@habitat/shared";
import { crossColor, crossPhrase, INCIDENT_LEVELS, PRICE_LEVELS } from "./habitability.ts";

/** What each of the nine colours means: the Incidents by row and the price by column. `textColor` is for what it is on, the shell's green unless said. */
export const CrossTable = ({ textColor = "text-surface" }: { textColor?: string }) => (
  <table className={`w-full border-separate border-spacing-0 ${textColor}`}>
    <caption className="sr-only">Qué dice cada color</caption>
    <thead>
      <tr>
        <td />
        {LEVELS.map((price) => (
          <th key={price} scope="col" className="w-1/4 px-0.5 pb-1.5 align-bottom leading-tight font-normal">
            {PRICE_LEVELS[price]}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {LEVELS.map((incidents) => (
        <tr key={incidents}>
          <th scope="row" className="py-0 pr-2 text-left leading-tight font-normal">
            {INCIDENT_LEVELS[incidents]}
          </th>
          {LEVELS.map((price) => (
            // The joint between two samples, as the one between two Cells on the map.
            <td key={price} className="h-11 border border-ground bg-ground p-0 forced-color-adjust-none" style={{ backgroundColor: crossColor({ incidents, price }) }}>
              <span className="sr-only">{crossPhrase({ incidents, price })}</span>
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);

/** The legend that stays on the map of a phone or a tablet, and opens the sheet with the whole one. */
export const CompactCrossLegend = ({ onOpen }: { onOpen: () => void }) => (
  <button type="button" data-covers-map className="rounded-panel bg-surface px-3 py-2 text-left text-credit shadow-float" onClick={onOpen}>
    {/* The map of a small phone lying down is too low for it, and the words around the colours already say it. */}
    <span className="block text-label font-semibold small-lying:hidden">Hechos y precio</span>
    <span className="my-1 flex gap-2" aria-hidden>
      <span className="grid flex-1 grid-cols-3 gap-px bg-ground forced-color-adjust-none">
        {LEVELS.flatMap((incidents) => LEVELS.map((price) => <span key={`${incidents} ${price}`} className="h-4" style={{ backgroundColor: crossColor({ incidents, price }) }} />))}
      </span>
      <span className="flex flex-col justify-between">
        <span>{INCIDENT_LEVELS[1]}</span>
        <span>{INCIDENT_LEVELS[3]}</span>
      </span>
    </span>
    <span className="flex justify-between gap-6" aria-hidden>
      <span>{PRICE_LEVELS[1]}</span>
      <span>{PRICE_LEVELS[3]}</span>
    </span>
    <span className="sr-only">Ver el puntaje y la leyenda</span>
  </button>
);
