/** [longitude, latitude] rings of a GeoJSON MultiPolygon. */
export type MultiPolygon = { type: "MultiPolygon"; coordinates: [number, number][][][] };

/**
 * Continuous urban area that works as a single city (Núcleo urbano). A data point belongs to it
 * when its coordinate falls inside the polygon.
 */
export type UrbanArea = { slug: string; name: string; polygon: MultiPolygon };
