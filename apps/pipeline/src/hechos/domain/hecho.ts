import type { TipoDeDelito } from "@habitat/shared";

export type Ubicacion = { longitud: number; latitud: number };

/** Delito concreto ocurrido en un momento y lugar determinados. */
export type Hecho = { id: string; tipo: TipoDeDelito; fecha: string; ubicacion: Ubicacion };

export type HechoNuevo = Omit<Hecho, "id">;
