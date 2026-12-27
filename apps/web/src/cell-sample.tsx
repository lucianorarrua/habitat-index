import type { CSSProperties } from "react";
import type { BandLook } from "./bands.ts";
import { GROUND, HATCHED_SAMPLE } from "./ground.ts";
import type { GroundCell } from "./ground-layer.ts";

const HEXAGON = "polygon(50% 0, 93.3% 25%, 93.3% 75%, 50% 100%, 6.7% 75%, 6.7% 25%)";

/** How the map paints a Cell. */
const groundOf = ({ status, band }: GroundCell, look: BandLook, bands: number): CSSProperties =>
  band !== null ? { backgroundColor: look.color(band, bands) } : status === "insufficient_data" ? HATCHED_SAMPLE : { backgroundColor: GROUND };

/** A Cell as the map paints it, with a border of the text's colour. */
export const CellSample = ({ cell, look, bands }: { cell: GroundCell; look: BandLook; bands: number }) => (
  <span className="grid size-11 shrink-0 place-items-center bg-current forced-color-adjust-none" style={{ clipPath: HEXAGON }} aria-hidden>
    <span className="size-[39px]" style={{ clipPath: HEXAGON, ...groundOf(cell, look, bands) }} />
  </span>
);
