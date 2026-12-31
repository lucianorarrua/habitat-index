import type { SecurityLayerExport } from "@habitat/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LayerBlock } from "../src/layer-block.tsx";
import type { Load } from "../src/use-export.ts";
import { layerOf } from "./layer-fixture.ts";
import { read } from "./read-markup.ts";

const block = (layer: Load<SecurityLayerExport>, mismatch?: string) => (
  <LayerBlock layer={layer} isOn onToggle={() => {}} view="cells" onViewChange={() => {}} failure="No pudimos cargar el índice." mismatch={mismatch} onRetry={() => {}} />
);
const READY = { status: "ready", data: layerOf([]) } as const;

describe("the block of the Layer", () => {
  it("still leads to the methodology page when the Layer cannot be loaded", () => {
    const failed = block({ status: "failed" });

    expect(read(failed)).toContain("No pudimos cargar el índice.");
    expect(read(failed)).toContain("Cómo se calcula el índice");
    expect(renderToStaticMarkup(failed)).toContain('href="/metodologia"');
  });

  it("says that the Layer is of another date without taking its legend away", () => {
    const text = read(block(READY, "El índice es de otra fecha."));

    expect(text).toContain("El índice es de otra fecha.");
    expect(text).toContain("Datos insuficientes");
  });

  it("tells apart the Cells with Incidents but not enough data", () => {
    expect(read(block(READY))).toContain("Datos insuficientes | Hubo hechos, faltan datos para compararlo | Sin marca: casi no hay viviendas |");
  });

  it("says nothing of dates when they are the same", () => {
    expect(read(block(READY))).not.toContain("fecha");
  });
});
