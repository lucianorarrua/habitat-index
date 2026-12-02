/**
 * Taxonomía de Tipos de delito, v1. La metodología está en docs/taxonomia-tipos-de-delito.md;
 * este archivo es la fuente de verdad de los códigos y las Gravedades.
 */
export const VERSION_TAXONOMIA = 1;

export const TIPOS_DE_DELITO = {
  homicidio: { nombre: "Homicidio doloso", gravedad: 10 },
  abuso_sexual: { nombre: "Abuso sexual", gravedad: 8 },
  herido_arma_fuego: { nombre: "Herido de bala", gravedad: 8 },
  robo_con_lesiones: { nombre: "Robo con lesiones", gravedad: 8 },
  secuestro: { nombre: "Secuestro o privación ilegítima de la libertad", gravedad: 8 },
  entradera: { nombre: "Robo en vivienda con moradores", gravedad: 7 },
  balacera_sin_heridos: { nombre: "Disparos sin heridos", gravedad: 6 },
  robo_con_arma: { nombre: "Robo con arma, sin heridos", gravedad: 6 },
  lesiones: { nombre: "Lesiones dolosas", gravedad: 5 },
  extorsion: { nombre: "Extorsión", gravedad: 5 },
  venta_estupefacientes: { nombre: "Punto de venta de drogas", gravedad: 5 },
  robo: { nombre: "Robo sin arma", gravedad: 4 },
  robo_vehiculo: { nombre: "Robo o hurto de auto o moto", gravedad: 3 },
  usurpacion: { nombre: "Usurpación", gravedad: 3 },
  robo_bicicleta: { nombre: "Robo o hurto de bicicleta", gravedad: 2 },
  hurto: { nombre: "Hurto", gravedad: 2 },
  tentativa_robo: { nombre: "Tentativa de robo o hurto", gravedad: 2 },
  amenazas: { nombre: "Amenazas", gravedad: 2 },
  danos: { nombre: "Daños", gravedad: 1 },
  otro: { nombre: "Otro", gravedad: null },
} as const satisfies Record<string, { nombre: string; gravedad: number | null }>;

export type TipoDeDelito = keyof typeof TIPOS_DE_DELITO;

export const CODIGOS_TIPO_DE_DELITO = Object.keys(TIPOS_DE_DELITO) as [TipoDeDelito, ...TipoDeDelito[]];
