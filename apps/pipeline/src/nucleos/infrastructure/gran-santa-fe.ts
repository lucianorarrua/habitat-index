import type { NucleoUrbano } from "../domain/nucleo-urbano.ts";

/**
 * Gran Santa Fe: ejido de Santa Fe (con la costa: Alto Verde, La Guardia y Colastiné) más el de
 * Santo Tomé, recortado a la mancha urbana. Trazado a mano; ver docs/nucleo-gran-santa-fe.md.
 */
export const GRAN_SANTA_FE: NucleoUrbano = {
  slug: "gran-santa-fe",
  nombre: "Gran Santa Fe",
  poligono: {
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
