import { MAX_BANDS } from "@habitat/shared";
import type { CSSProperties } from "react";
import { INK, SURFACE } from "./ground.ts";

/** The two colours of text that go on the ones below. */
const [LIGHT, DARK] = [SURFACE, INK];

type Step = { color: string; text: typeof LIGHT | typeof DARK };

/** How a Layer (Capa) shows its Bands (Franjas): its colours, and what each one means. */
export type BandLook = {
  color(band: number, count: number): string;
  /** The colour that reads on a Band's own. */
  textColor(band: number, count: number): string;
  /** The header of a card in the colour of a Band, with a light focus where the text is light. */
  tone(band: number, count: number): { tone: string; toneStyle: CSSProperties };
  /** What a Band means, as the interface always puts it: it describes the data and never judges a place. */
  phrase(band: number, count: number): string;
};

/** What each half of a scale says of a Band: at its end, and between the end and the middle. */
type Phrases = { end: string; half: string };

const lookOf = (scale: readonly Step[], first: Phrases, last: Phrases): BandLook => {
  /** Both ends of the scale are always there; the Bands between them share out the other colours. */
  const stepOf = (band: number, count: number) => scale[Math.round(((band - 1) * (scale.length - 1)) / (count - 1))]!;
  return {
    color: (band, count) => stepOf(band, count).color,
    textColor: (band, count) => stepOf(band, count).text,
    tone(band, count) {
      const { color, text } = stepOf(band, count);
      return { tone: text === LIGHT ? "on-dark" : "", toneStyle: { backgroundColor: color, color: text } };
    },
    phrase(band, count) {
      if (band === 1) return first.end;
      if (band === count) return last.end;
      const middle = (count + 1) / 2;
      if (band === middle) return "En la mitad de la escala de Gran Santa Fe";
      return (band < middle ? first : last).half;
    },
  };
};

/**
 * The colours of the ground (DESIGN.md, "La escala de Franjas" and "la escala de Franjas de costo"), from band 1 to the
 * last. They live here and not among the tokens of `styles.css` because MapLibre, which draws the Cells, cannot read
 * those. They are data: never use them for controls, notices or ornament.
 */
const PLUM = [
  { color: "#6a4775", text: LIGHT },
  { color: "#7b6b97", text: LIGHT },
  { color: "#9592b8", text: DARK },
  { color: "#aeb1d0", text: DARK },
  { color: "#cacfe0", text: DARK },
] as const;
const BLUE = [
  { color: "#143a66", text: LIGHT },
  { color: "#2f689f", text: LIGHT },
  { color: "#5a92c6", text: DARK },
  { color: "#93bbdf", text: DARK },
  { color: "#cfe2f3", text: DARK },
] as const;
// Fails to compile when the shared schema allows another number of Bands than there are colours.
PLUM.length satisfies typeof MAX_BANDS;
BLUE.length satisfies typeof MAX_BANDS;

export const SECURITY_BANDS = lookOf(
  PLUM,
  {
    end: "Entre las partes de Gran Santa Fe con más hechos publicados, o más graves",
    half: "Más hechos publicados, o más graves, que en la mayor parte de Gran Santa Fe",
  },
  {
    end: "Entre las partes de Gran Santa Fe con menos hechos publicados, o más leves",
    half: "Menos hechos publicados, o más leves, que en la mayor parte de Gran Santa Fe",
  },
);

export const PRICE_BANDS = lookOf(
  BLUE,
  { end: "Entre las partes de Gran Santa Fe con el precio más alto", half: "Precio más alto que en la mayor parte de Gran Santa Fe" },
  { end: "Entre las partes de Gran Santa Fe con el precio más bajo", half: "Precio más bajo que en la mayor parte de Gran Santa Fe" },
);
