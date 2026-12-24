import type { SecurityCell } from "@habitat/shared";
import type { CSSProperties } from "react";
import { bandColor } from "./bands.ts";
import { GROUND, HATCHED_SAMPLE } from "./ground.ts";

const HEXAGON = "polygon(50% 0, 93.3% 25%, 93.3% 75%, 50% 100%, 6.7% 75%, 6.7% 25%)";

/** How the map paints a Cell. */
const groundOf = ({ status, band }: SecurityCell, bands: number): CSSProperties =>
  band !== null ? { backgroundColor: bandColor(band, bands) } : status === "insufficient_data" ? HATCHED_SAMPLE : { backgroundColor: GROUND };

/** A Cell as the map paints it, with a border of the text's colour. */
export const CellSample = ({ cell, bands }: { cell: SecurityCell; bands: number }) => (
  <span className="grid size-11 shrink-0 place-items-center bg-current forced-color-adjust-none" style={{ clipPath: HEXAGON }} aria-hidden>
    <span className="size-[39px]" style={{ clipPath: HEXAGON, ...groundOf(cell, bands) }} />
  </span>
);
