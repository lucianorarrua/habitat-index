import { describe, expect, it } from "vitest";
import { findZone, zoneArea, zoneRange } from "../src/zones.ts";
import { banded, layerOf, OUTLINE, withoutBand } from "./layer-fixture.ts";

/** Downtown Santa Fe at resolution 8, one of its neighbors, and another a few Cells away. */
const [CENTRE, BESIDE, APART] = ["88b24d36e7fffff", "88b24d36e3fffff", "88b24d3447fffff"] as const;
const layer = layerOf(
  [banded(CENTRE, { band: 2, weightedSum: 21.5 }), banded(BESIDE, { band: 2, weightedSum: 14.25 }), withoutBand(APART, "insufficient_data")],
  { zones: [{ band: 2, cells: [CENTRE, BESIDE], outline: OUTLINE }] },
);

describe("the Zone of a Cell", () => {
  it("is the one the export puts it in, and a Cell with no Band has none", () => {
    expect(findZone(layer, BESIDE)).toBe(layer.zones[0]);
    expect(findZone(layer, APART)).toBeUndefined();
  });

  it("says how large it is and between which weighted sums its Cells are", () => {
    const km2 = zoneArea(layer.zones[0]!);

    // A Cell of resolution 8 is about 0.74 km² on average, by H3's published table, give or take a third.
    expect(km2).toBeGreaterThan(1);
    expect(km2).toBeLessThan(2);
    expect(zoneRange(layer.cells, layer.zones[0]!, ({ weightedSum }) => weightedSum)).toEqual([14.25, 21.5]);
  });
});
