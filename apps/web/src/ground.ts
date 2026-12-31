/** The ground of the map (Cemento) and the hatches of the Cells with insufficient data on it (DESIGN.md, "Celdas sin Franja"). */
export const GROUND = "#e3e6e2";
/** Ink (Tinta), for the lines over it. */
export const INK = "#1d2623";
/** Light cement (Cemento claro), for the light lines and the light text. */
export const SURFACE = "#f8f9f7";
export const HATCH = "#b4bcb6";
/** For the samples of the legend and the panels, which are small. */
const HATCH_STRONG = "#8f9a94";
/** For the Cells with insufficient data that have some Incident in them. */
export const HATCH_CROSSED = "#7f8a84";

const diagonals = (angle: number, color: string) => `repeating-linear-gradient(${angle}deg, ${color} 0 1px, transparent 1px 5px)`;

/** The sample of a Cell with insufficient data. */
export const HATCHED_SAMPLE = { backgroundColor: GROUND, backgroundImage: diagonals(135, HATCH_STRONG) };

/** The sample of one that has some Incident in it. */
export const CROSSED_SAMPLE = { backgroundColor: GROUND, backgroundImage: `${diagonals(135, HATCH_CROSSED)}, ${diagonals(45, HATCH_CROSSED)}` };
