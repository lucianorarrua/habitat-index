/**
 * Crime type (Tipo de delito) taxonomy, v1. The methodology lives in docs/taxonomia-tipos-de-delito.md;
 * this file is the source of truth for the codes and their severities (Gravedad).
 *
 * The codes are stable data values of the approved v1 taxonomy (also used by the golden set), so they
 * stay as they are; `label` is the user-facing Spanish name.
 */
export const TAXONOMY_VERSION = 1;

export const CRIME_TYPES = {
  homicidio: { label: "Homicidio doloso", severity: 10 },
  abuso_sexual: { label: "Abuso sexual", severity: 8 },
  herido_arma_fuego: { label: "Herido de bala", severity: 8 },
  robo_con_lesiones: { label: "Robo con lesiones", severity: 8 },
  secuestro: { label: "Secuestro o privación ilegítima de la libertad", severity: 8 },
  entradera: { label: "Robo en vivienda con moradores", severity: 7 },
  balacera_sin_heridos: { label: "Disparos sin heridos", severity: 6 },
  robo_con_arma: { label: "Robo con arma, sin heridos", severity: 6 },
  lesiones: { label: "Lesiones dolosas", severity: 5 },
  extorsion: { label: "Extorsión", severity: 5 },
  venta_estupefacientes: { label: "Punto de venta de drogas", severity: 5 },
  robo: { label: "Robo sin arma", severity: 4 },
  robo_vehiculo: { label: "Robo o hurto de auto o moto", severity: 3 },
  usurpacion: { label: "Usurpación", severity: 3 },
  robo_bicicleta: { label: "Robo o hurto de bicicleta", severity: 2 },
  hurto: { label: "Hurto", severity: 2 },
  tentativa_robo: { label: "Tentativa de robo o hurto", severity: 2 },
  amenazas: { label: "Amenazas", severity: 2 },
  danos: { label: "Daños", severity: 1 },
  otro: { label: "Otro", severity: null },
} as const satisfies Record<string, { label: string; severity: number | null }>;

export type CrimeType = keyof typeof CRIME_TYPES;

export const CRIME_TYPE_CODES = Object.keys(CRIME_TYPES) as [CrimeType, ...CrimeType[]];
