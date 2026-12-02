/** Coordenada WGS84. */
export type Punto = { longitud: number; latitud: number };

/** Anillos [longitud, latitud] de un MultiPolygon GeoJSON. */
export type MultiPoligono = { type: "MultiPolygon"; coordinates: [number, number][][][] };

/**
 * Área urbana continua que funciona como una sola ciudad. Un dato pertenece al núcleo
 * si su coordenada cae dentro del polígono.
 */
export type NucleoUrbano = { slug: string; nombre: string; poligono: MultiPoligono };
