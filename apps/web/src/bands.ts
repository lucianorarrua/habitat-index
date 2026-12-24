import { MAX_BANDS } from "@habitat/shared";
import type { CSSProperties } from "react";
import { INK, SURFACE } from "./ground.ts";

/** The two colours of text that go on the ones below. */
const [LIGHT, DARK] = [SURFACE, INK];

/**
 * The colours of the ground (DESIGN.md, "La escala de Franjas"), from band 1 to the last. They live here and not
 * among the tokens of `styles.css` because MapLibre, which draws the Cells, cannot read those. They are data: never
 * use them for controls, notices or ornament.
 */
const SCALE = [
  { color: "#6a4775", text: LIGHT },
  { color: "#7b6b97", text: LIGHT },
  { color: "#9592b8", text: DARK },
  { color: "#aeb1d0", text: DARK },
  { color: "#cacfe0", text: DARK },
] as const;
// Fails to compile when the shared schema allows another number of Bands than there are colours.
SCALE.length satisfies typeof MAX_BANDS;

/** Both ends of the scale are always there; the Bands between them share out the other colours. */
const stepOf = (band: number, count: number) => SCALE[Math.round(((band - 1) * (SCALE.length - 1)) / (count - 1))]!;

export const bandColor = (band: number, count: number): string => stepOf(band, count).color;

/** The colour that reads on a Band's own. */
export const bandTextColor = (band: number, count: number): string => stepOf(band, count).text;

/** The header of a card in the colour of a Band, with a light focus where the text is light. */
export const bandTone = (band: number, count: number): { tone: string; toneStyle: CSSProperties } => {
  const { color, text } = stepOf(band, count);
  return { tone: text === LIGHT ? "on-dark" : "", toneStyle: { backgroundColor: color, color: text } };
};

/** What a Band means, as the interface always puts it: it describes Incidents and never judges a place. */
export function bandPhrase(band: number, count: number): string {
  if (band === 1) return "Entre las partes de Gran Santa Fe con más hechos publicados, o más graves";
  if (band === count) return "Entre las partes de Gran Santa Fe con menos hechos publicados, o más leves";
  const middle = (count + 1) / 2;
  if (band === middle) return "En la mitad de la escala de Gran Santa Fe";
  return `${band < middle ? "Más hechos publicados, o más graves" : "Menos hechos publicados, o más leves"}, que en la mayor parte de Gran Santa Fe`;
}
