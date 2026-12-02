import type { NucleoUrbano, Punto } from "../domain/nucleo-urbano.ts";
import type { RepositorioDeNucleos } from "./puertos.ts";

/** Carga o reemplaza el polígono de un Núcleo urbano. */
export const cargarNucleo = (repo: RepositorioDeNucleos) => (nucleo: NucleoUrbano) => repo.guardar(nucleo);

/** Un dato pertenece al núcleo si su coordenada cae dentro del polígono; un núcleo inexistente no contiene nada. */
export const perteneceAlNucleo = (repo: RepositorioDeNucleos) => (slug: string, punto: Punto) =>
  repo.contiene(slug, punto);
