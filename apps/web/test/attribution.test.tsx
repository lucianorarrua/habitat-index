import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FoldedAttribution } from "../src/attribution.tsx";
import { housingLayerOf } from "./housing-fixture.ts";
import { read } from "./read-markup.ts";

const sources = [{ attribution: "Whoever made the census", version: "1.3.1" }];
const MAP = "Mapa: © colaboradores de OpenStreetMap (ODbL), © OpenMapTiles, OpenFreeMap, MapLibre. Whoever made the census (1.3.1).";

/** The line of the foot, which is always in view, and the sheet it opens. */
const partsOf = (layer: "security" | "housing" | "habitability") => {
  const markup = renderToStaticMarkup(<FoldedAttribution sources={sources} layer={layer} prices={layer === "security" ? undefined : housingLayerOf([])} />);
  const [line, sheet] = markup.split("<dialog");
  const textOf = (part: string) => read(<div dangerouslySetInnerHTML={{ __html: part }} />);
  return { line: line!, lineText: textOf(line!), sheetText: textOf(`<dialog${sheet}`) };
};

describe("the credits on a phone", () => {
  it("are one line, the same for every Layer", () => {
    for (const layer of ["security", "housing", "habitability"] as const) expect(partsOf(layer).lineText).toBe("© OpenStreetMap · OpenMapTiles · Fuentes");
  });

  it("lead from that line to OpenStreetMap and OpenMapTiles", () => {
    const { line } = partsOf("security");

    expect(line).toMatch(/<a [^>]*href="https:\/\/www\.openstreetmap\.org\/copyright"[^>]*>© OpenStreetMap<\/a>/);
    expect(line).toMatch(/<a [^>]*href="https:\/\/www\.openmaptiles\.org\/"[^>]*>OpenMapTiles<\/a>/);
  });

  it("are whole in the sheet, with those of the chosen Layer", () => {
    const prices = "Precios: avisos publicados en un buscador inmobiliario, diciembre de 2026.";
    const places = "Ubicaciones: Georef (CC-BY 4.0) y OpenStreetMap.";

    expect(partsOf("security").sheetText).toContain(`${places} ${MAP}`);
    expect(partsOf("security").sheetText).not.toContain("Precios");
    expect(partsOf("housing").sheetText).toContain(`${prices} ${MAP}`);
    expect(partsOf("habitability").sheetText).toContain(`${prices} ${places} ${MAP}`);
  });
});
