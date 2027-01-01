import type { ExportedIncident, SecurityCell } from "@habitat/shared";
import { describe, expect, it } from "vitest";
import { CellPanel } from "../src/cell-panel.tsx";
import { banded, layerOf, withoutBand } from "./layer-fixture.ts";
import { read } from "./read-markup.ts";

const H3 = "88b24d36e7fffff";
const incident = (id: string): ExportedIncident => ({
  id,
  crimeType: "robo",
  occurredOn: "2026-12-01",
  occurredOnApproximate: false,
  title: `Robo ${id}`,
  locationText: null,
  neighborhood: "Roma",
  locality: null,
  vehicle: null,
  geocodedPrecision: "street",
  isAnywhereOnStreet: false,
  coordinates: [-60.7, -31.6333],
  publications: [{ url: "https://example.com/1", source: "Diario", publishedOn: "2026-12-01" }],
});
const panel = (cell: SecurityCell, neighborRingWeights: number[] = [0.5], incidents: ExportedIncident[] = []) =>
  read(
    <CellPanel
      ref={null}
      cell={cell}
      name={null}
      layer={layerOf([cell], { parameters: { neighborRingWeights } })}
      incidents={incidents}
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

  it("says that there were Incidents when some is in the Cell itself", () => {
    const text = panel(withoutBand(H3, "insufficient_data", 2, 1));

    expect(text).toContain("Hubo hechos, faltan datos para compararlo");
    expect(text).toContain("No hay suficientes hechos publicados cerca para comparar.");
    // It would contradict its own title.
    expect(text).not.toContain("No quiere decir que no haya pasado nada");
  });

  it("does not say so when they are only nearby, or nobody lives there", () => {
    expect(panel(withoutBand(H3, "insufficient_data", 2))).not.toContain("Hubo hechos");
    expect(panel(withoutBand(H3, "non_residential", 2, 2))).not.toContain("Hubo hechos");
  });

  it("measures the dwellings only in the part inside the urban area", () => {
    expect(panel(withoutBand(H3, "non_residential"), [0.5])).toContain("Hay menos de 10 viviendas por km² en la parte que está dentro de Gran Santa Fe, según el censo.");
  });
});

describe("the Incidents that contribute the most", () => {
  const ids = ["1", "2", "3", "4", "5"];
  const cell = banded(H3, { incidentCount: 8, topIncidents: ids.map((id, i) => ({ id, contribution: 10 - i })) });

  it("are all listed when the export has them", () => {
    const text = panel(cell, [0.5], ids.map(incident));

    expect(text).toContain("Los 5 que más aportan");
    expect(text).toContain("Robo 5");
    expect(text).not.toContain("en la lista");
  });

  it("say how many of them the export does not have", () => {
    const without = (...gone: string[]) => panel(cell, [0.5], ids.filter((id) => !gone.includes(id)).map(incident));

    expect(without("2")).toContain("Falta 1 en la lista: el índice lo cuenta, pero no está en los datos actuales de hechos.");
    expect(without("2", "4")).toContain("Faltan 2 en la lista: el índice los cuenta, pero no están en los datos actuales de hechos.");
  });
});
