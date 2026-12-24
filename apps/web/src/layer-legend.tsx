import { bandCount, type SecurityIndexParameters } from "@habitat/shared";
import type { CSSProperties, ReactNode } from "react";
import { bandColor, bandPhrase, bandTextColor } from "./bands.ts";
import { GROUND, HATCHED_SAMPLE } from "./ground.ts";
import { MethodologyLink } from "./methodology-link.tsx";

/** From the last Band to the first, so that it goes from light to dark, as the scale of Severity does. */
const bandsOf = ({ bandScale }: SecurityIndexParameters) => {
  const count = bandCount(bandScale);
  return Array.from({ length: count }, (_, i) => ({ band: count - i, count }));
};

/** The scale of Bands, from the fewest or mildest Incidents to the most or worst. */
export const BandScale = ({ parameters }: { parameters: SecurityIndexParameters }) => (
  <>
    <ol className="flex text-center tabular-nums forced-color-adjust-none">
      {bandsOf(parameters).map(({ band, count }) => (
        <li key={band} className="flex-1 py-1.5" style={{ backgroundColor: bandColor(band, count), color: bandTextColor(band, count) }}>
          <span aria-hidden>{band}</span>
          <span className="sr-only">
            Franja {band} de {count}: {bandPhrase(band, count)}
          </span>
        </li>
      ))}
    </ol>
    <div className="mt-1 flex justify-between gap-4" aria-hidden>
      <span>
        Menos hechos
        <br />o más leves
      </span>
      <span className="text-right">
        Más hechos
        <br />o más graves
      </span>
    </div>
  </>
);

/** What the colours of the Layer mean, on the shell's green. */
export function LayerLegend({ parameters }: { parameters: SecurityIndexParameters }) {
  return (
    <div className="text-label text-shell-muted">
      <BandScale parameters={parameters} />
      <ul className="mt-3 flex flex-col gap-2 text-surface">
        <Sample style={HATCHED_SAMPLE}>Datos insuficientes</Sample>
        <Sample style={{ backgroundColor: GROUND }}>Sin marca: casi no hay viviendas</Sample>
      </ul>
      <p className="mt-3">
        Compara partes de Gran Santa Fe entre sí, con todos los tipos de delito de los últimos {parameters.cutoffMonths} meses. Los filtros de
        abajo no lo cambian. <span className="text-surface"><MethodologyLink /></span>
      </p>
    </div>
  );
}

/** How the map paints a kind of Cell, next to what it means. */
export const Swatch = ({ style }: { style: CSSProperties }) => <span className="h-5 w-8 shrink-0 forced-color-adjust-none" style={style} aria-hidden />;

const Sample = ({ style, children }: { style: CSSProperties; children: ReactNode }) => (
  <li className="flex items-center gap-3">
    <Swatch style={style} />
    {children}
  </li>
);

/** The legend that stays on the map of a phone or a tablet, and opens the sheet with the whole one. */
export const CompactLegend = ({ parameters, onOpen }: { parameters: SecurityIndexParameters; onOpen: () => void }) => (
  <button type="button" data-covers-map className="rounded-panel bg-surface px-3 py-2 text-left text-credit shadow-float" onClick={onOpen}>
    <span className="block text-label font-semibold">Índice de seguridad</span>
    <span className="my-1 flex forced-color-adjust-none" aria-hidden>
      {bandsOf(parameters).map(({ band, count }) => (
        <span key={band} className="h-3 flex-1" style={{ backgroundColor: bandColor(band, count) }} />
      ))}
    </span>
    <span className="flex justify-between gap-6" aria-hidden>
      <span>Menos hechos</span>
      <span>Más</span>
    </span>
    <span className="sr-only">Ver la leyenda, la capa y los filtros</span>
  </button>
);
