import type { SecurityIndexParameters } from "@habitat/shared";
import type { CSSProperties, ReactNode } from "react";
import { BandRow } from "./band-row.tsx";
import { SECURITY_BANDS } from "./bands.ts";
import { CROSSED_SAMPLE, GROUND, HATCHED_SAMPLE } from "./ground.ts";
import { MethodologyLink } from "./methodology-link.tsx";
import { UNCOMPARED_INCIDENTS_TEXT } from "./text.ts";

/** The scale of Bands of the security index, from the fewest or mildest Incidents to the most or worst. */
export const SecurityScale = ({ bandScale }: Pick<SecurityIndexParameters, "bandScale">) => (
  <BandRow
    bandScale={bandScale}
    look={SECURITY_BANDS}
    lowest={
      <>
        Menos hechos
        <br />o más leves
      </>
    }
    highest={
      <>
        Más hechos
        <br />o más graves
      </>
    }
  />
);

/** What the colours of the security Layer mean, on the shell's green. */
export function LayerLegend({ parameters }: { parameters: SecurityIndexParameters }) {
  return (
    <div className="text-label text-shell-muted">
      <SecurityScale bandScale={parameters.bandScale} />
      <UnbandedSamples withIncidents />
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

type UnbandedProps = {
  /** What the plain hatch means. */
  insufficient?: string;
  /** Only the security Layer tells apart the Cells that have some Incident in them. */
  withIncidents?: boolean;
};

/** The kinds of Cells with no colour. */
export const UnbandedSamples = ({ insufficient = "Datos insuficientes", withIncidents = false }: UnbandedProps) => (
  <ul className="mt-3 flex flex-col gap-2 text-surface">
    <Sample style={HATCHED_SAMPLE}>{insufficient}</Sample>
    {withIncidents && <Sample style={CROSSED_SAMPLE}>{UNCOMPARED_INCIDENTS_TEXT}</Sample>}
    <Sample style={{ backgroundColor: GROUND }}>Sin marca: casi no hay viviendas</Sample>
  </ul>
);
