/** WGS84 coordinate, shared by every pipeline slice so they agree on its shape without importing each other. */
export type Point = { longitude: number; latitude: number };
