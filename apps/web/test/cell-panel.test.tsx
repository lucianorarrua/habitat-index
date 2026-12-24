import type { SecurityCell } from "@habitat/shared";
import { describe, expect, it } from "vitest";
import { CellPanel } from "../src/cell-panel.tsx";
import { layerOf, withoutBand } from "./layer-fixture.ts";
import { read } from "./read-markup.ts";

const H3 = "88b24d36e7fffff";
const panel = (cell: SecurityCell, neighborRingWeights: number[]) =>
  read(
    <CellPanel
      ref={null}
      cell={cell}
      name={null}
      layer={layerOf([cell], { parameters: { neighborRingWeights } })}
      incidents={[]}
      incidentsStatus=""
      returningTo={undefined}
      onSelect={() => {}}
      onClose={() => {}}
    />,
  );

describe("the panel of a Cell without a Band", () => {
  it("names the neighbors when they count", () => {
    expect(panel(withoutBand(H3, "insufficient_data", 2), [0.5])).toContain("2 hechos, de este hexágono o de los que lo rodean.");
    expect(panel(withoutBand(H3, "non_residential", 2), [0.5])).toContain("cuentan igual para los hexágonos vecinos");
  });

  it("does not name them when they do not", () => {
    expect(panel(withoutBand(H3, "insufficient_data", 2), [])).toContain("2 hechos, de este hexágono.");
    expect(panel(withoutBand(H3, "non_residential", 2), [])).not.toContain("vecinos");
  });

  it("measures the dwellings only in the part inside the urban area", () => {
    expect(panel(withoutBand(H3, "non_residential"), [0.5])).toContain("Hay menos de 10 viviendas por km² en la parte que está dentro de Gran Santa Fe, según el censo.");
  });
});
