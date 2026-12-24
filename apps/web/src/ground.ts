/** The ground of the map (Cemento) and the hatch of a Cell with insufficient data on it (DESIGN.md, "Celdas sin Franja"). */
export const GROUND = "#e3e6e2";
/** Ink (Tinta), for the lines over it. */
export const INK = "#1d2623";
/** Light cement (Cemento claro), for the light lines and the light text. */
export const SURFACE = "#f8f9f7";
export const HATCH = "#b4bcb6";
/** For the samples of the legend and the panels, which are small. */
const HATCH_STRONG = "#8f9a94";

/** The sample of a Cell with insufficient data. */
export const HATCHED_SAMPLE = {
  backgroundColor: GROUND,
  backgroundImage: `repeating-linear-gradient(135deg, ${HATCH_STRONG} 0 1px, transparent 1px 5px)`,
};
