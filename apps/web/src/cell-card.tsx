import { type BandScale, bandCount, type SecurityIndexParameters } from "@habitat/shared";
import { type ReactNode, type Ref, useId } from "react";
import type { BandLook } from "./bands.ts";
import { CellSample } from "./cell-sample.tsx";
import { CardTitle, FloatingCard } from "./floating-card.tsx";
import { type GroundCell, paintCell } from "./ground-layer.ts";
import { formatNumber } from "./text.ts";

type Props = {
  ref: Ref<HTMLElement>;
  cell: GroundCell;
  /** "Cerca de…", when the Incidents tell it. */
  name: string | null;
  look: BandLook;
  bandScale: BandScale;
  title: string;
  titleRef: Ref<HTMLHeadingElement>;
  onClose: () => void;
  children: ReactNode;
};

/** The card of a Cell in any Layer: its Band, where it is and, under the title, what each Layer says of it. */
export function CellCard({ ref, cell, name, look, bandScale, title, titleRef, onClose, children }: Props) {
  const titleId = useId();
  const bands = bandCount(bandScale);
  const { band } = cell;
  return (
    <FloatingCard
      ref={ref}
      titleId={titleId}
      {...(band === null ? { tone: "bg-joint text-ink" } : look.tone(band, bands))}
      closeLabel="Cerrar el panel"
      onClose={onClose}
      header={
        <>
          <CellSample cell={paintCell(cell, look, bands)} />
          <p className="flex-1">
            <span className="block font-semibold">{band === null ? "Sin franja" : `Franja ${band} de ${bands}`}</span>
            {name}
          </p>
        </>
      }
    >
      <CardTitle ref={titleRef} id={titleId} className="mb-4">
        {title}
      </CardTitle>
      {children}
    </FloatingCard>
  );
}

export const NON_RESIDENTIAL_TITLE = "Acá casi no hay viviendas";

/** Why a non-residential Cell has no Band, in any Layer. */
export const NonResidentialText = ({ minDwellingsPerKm2 }: Pick<SecurityIndexParameters, "minDwellingsPerKm2">) => (
  <p>
    Hay menos de {formatNumber(minDwellingsPerKm2)} viviendas por km² en la parte que está dentro de Gran Santa Fe, según el censo. Por eso este
    hexágono no entra en la comparación, que es entre lugares donde vive gente.
  </p>
);
