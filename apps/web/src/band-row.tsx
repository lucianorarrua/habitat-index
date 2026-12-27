import { type BandScale, bandCount } from "@habitat/shared";
import type { ReactNode } from "react";
import type { BandLook } from "./bands.ts";

type Props = {
  bandScale: BandScale;
  look: BandLook;
  /** What each end of the scale means. */
  lowest: ReactNode;
  highest: ReactNode;
};

/** From the last Band to the first, so that it goes from light to dark, as the scale of Severity does. */
const bandsOf = (scale: BandScale) => {
  const count = bandCount(scale);
  return Array.from({ length: count }, (_, i) => ({ band: count - i, count }));
};

/** The scale of Bands (Franjas) of a Layer, from the lowest values to the highest. `noteOf` is what goes under each one. */
export const BandRow = ({ bandScale, look, lowest, highest, noteOf }: Props & { noteOf?: (band: number) => ReactNode }) => (
  <>
    <ol className="flex text-center tabular-nums">
      {bandsOf(bandScale).map(({ band, count }) => (
        <li key={band} className="flex-1">
          <div className="py-1.5 forced-color-adjust-none" style={{ backgroundColor: look.color(band, count), color: look.textColor(band, count) }}>
            <span aria-hidden>{band}</span>
            <span className="sr-only">
              Franja {band} de {count}: {look.phrase(band, count)}.
            </span>
          </div>
          {noteOf && <div className="mt-1 px-0.5">{noteOf(band)}</div>}
        </li>
      ))}
    </ol>
    <div className="mt-1 flex justify-between gap-4" aria-hidden>
      <span>{lowest}</span>
      <span className="text-right">{highest}</span>
    </div>
  </>
);

/** The legend that stays on the map of a phone or a tablet, and opens the sheet with the whole one. */
export const CompactLegend = ({ title, bandScale, look, lowest, highest, opens, onOpen }: Props & { title: string; opens: string; onOpen: () => void }) => (
  <button type="button" data-covers-map className="rounded-panel bg-surface px-3 py-2 text-left text-credit shadow-float" onClick={onOpen}>
    <span className="block text-label font-semibold">{title}</span>
    <span className="my-1 flex forced-color-adjust-none" aria-hidden>
      {bandsOf(bandScale).map(({ band, count }) => (
        <span key={band} className="h-3 flex-1" style={{ backgroundColor: look.color(band, count) }} />
      ))}
    </span>
    <span className="flex justify-between gap-6" aria-hidden>
      <span>{lowest}</span>
      <span>{highest}</span>
    </span>
    <span className="sr-only">{opens}</span>
  </button>
);
