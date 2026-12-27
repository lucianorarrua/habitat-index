/**
 * Writes a listings file of Gran Santa Fe that is all made up, to develop the housing cost Layer with:
 *
 *   pnpm -F @habitat/pipeline fake-listings <file.json>
 *
 * It is marked as `synthetic`, so the web says that its prices are made up and `publish:pages` refuses the Layer. No
 * price in it was taken from anywhere: they fall with the distance to an arbitrary point, plus some noise. Every run
 * writes the same listings, but for the day.
 */
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { dayOf } from "@habitat/shared";
import { LISTINGS_FILE_VERSION } from "../src/layers/index.ts";

/** Where they are, each with how many and how far they spread, in degrees. The first one is the dearest. */
const CLUSTERS = [
  { center: [-60.695, -31.633], count: 420, spread: 0.014 },
  { center: [-60.71, -31.6], count: 300, spread: 0.016 },
  { center: [-60.765, -31.665], count: 160, spread: 0.01 },
] as const;
const [PEAK] = CLUSTERS;

/** A small generator of numbers from 0 to 1 that starts always at the same place (mulberry32). */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

const random = randomFrom(3);
/** From -1 to 1, more often near 0. */
const noise = () => random() + random() - 1;

const listings = CLUSTERS.flatMap(({ center, count, spread }) =>
  Array.from({ length: count }, () => {
    const location = [center[0] + noise() * spread, center[1] + noise() * spread].map((degrees) => Number(degrees.toFixed(5))) as [number, number];
    const isApartment = random() < (center === PEAK.center ? 0.6 : 0.2);
    const distance = Math.hypot(location[0] - PEAK.center[0], location[1] - PEAK.center[1]);
    const usdPerM2 = (isApartment ? 1700 : 1000) * Math.exp(-distance * 12) * (1 + noise() * 0.35);
    const coveredM2 = Math.round((isApartment ? 55 : 120) * (1 + noise() * 0.4));
    return {
      propertyType: isApartment ? (random() < 0.15 ? "ph" : "apartment") : "house",
      price: Math.round((usdPerM2 * coveredM2) / 500) * 500,
      currency: "USD",
      coveredM2,
      location,
    };
  }),
);

const [out] = process.argv.slice(2);
if (!out) {
  console.error("Usage: fake-listings <file.json>");
  process.exitCode = 1;
} else {
  const file = resolve(process.env.INIT_CWD ?? process.cwd(), out);
  await writeFile(file, `${JSON.stringify({ version: LISTINGS_FILE_VERSION, source: "synthetic", readOn: dayOf(new Date().toISOString()), listings }, null, 1)}\n`);
  console.log(`Wrote ${listings.length} made-up listings to ${file}`);
}
