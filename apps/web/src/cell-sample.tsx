import type { CSSProperties } from "react";
import { CROSSED_SAMPLE, GROUND, HATCHED_SAMPLE } from "./ground.ts";
import { type PaintedCell, lacksDataWithIncidents } from "./ground-layer.ts";

const HEXAGON = "polygon(50% 0, 93.3% 25%, 93.3% 75%, 50% 100%, 6.7% 75%, 6.7% 25%)";

/** How the map paints a Cell. */
function groundOf(cell: PaintedCell): CSSProperties {
  if (cell.color !== null) return { backgroundColor: cell.color };
  if (cell.status === "non_residential") return { backgroundColor: GROUND };
  return lacksDataWithIncidents(cell) ? CROSSED_SAMPLE : HATCHED_SAMPLE;
}

/** A Cell as the map paints it, with a border of the text's colour. */
export const CellSample = ({ cell }: { cell: PaintedCell }) => (
  <span className="grid size-11 shrink-0 place-items-center bg-current forced-color-adjust-none" style={{ clipPath: HEXAGON }} aria-hidden>
    <span className="size-[39px]" style={{ clipPath: HEXAGON, ...groundOf(cell) }} />
  </span>
);
