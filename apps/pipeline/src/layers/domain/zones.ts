import type { SecurityZone } from "@habitat/shared";
import { cellsToMultiPolygon, gridRing } from "h3-js";

/**
 * The Zones (Zonas) of a Layer: its Cells grouped with every neighbor of their same Band, those that share a side. A
 * Cell with no Band is in none, and sets apart the ones at each side of it; one alone is a Zone too.
 */
export function zonesOf(cells: Iterable<{ h3: string; band: number | null }>): SecurityZone[] {
  const pending = new Map<string, number>();
  for (const { h3, band } of cells) if (band !== null) pending.set(h3, band);

  const zones: SecurityZone[] = [];
  for (const [first, band] of pending) {
    pending.delete(first);
    const group = [first];
    // It grows while it is walked through, until no Cell in it has a neighbor left to add.
    for (const cell of group) {
      for (const neighbor of gridRing(cell, 1)) {
        if (pending.get(neighbor) !== band) continue;
        pending.delete(neighbor);
        group.push(neighbor);
      }
    }
    // Cells joined by their sides always make a single polygon.
    const [outline] = cellsToMultiPolygon(group, true) as [number, number][][][];
    zones.push({ band, cells: group, outline: outline! });
  }
  return zones;
}
