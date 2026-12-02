import type { UrbanArea } from "../domain/urban-area.ts";

/**
 * Gran Santa Fe: the Santa Fe ejido (with the coastal districts Alto Verde, La Guardia and Colastiné)
 * plus Santo Tomé's, clipped to the built-up area. Hand-drawn; see docs/nucleo-gran-santa-fe.md.
 */
export const GRAN_SANTA_FE: UrbanArea = {
  slug: "gran-santa-fe",
  name: "Gran Santa Fe",
  polygon: {
    type: "MultiPolygon",
    coordinates: [
      [
        [
          [-60.8, -31.64],
          [-60.8, -31.7],
          [-60.75, -31.705],
          [-60.64, -31.685],
          [-60.575, -31.672],
          [-60.572, -31.605],
          [-60.6, -31.598],
          [-60.66, -31.58],
          [-60.67, -31.54],
          [-60.735, -31.54],
          [-60.735, -31.6],
          [-60.78, -31.62],
          [-60.8, -31.64],
        ],
      ],
    ],
  },
};
