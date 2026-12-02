import type { NucleoUrbano, Punto } from "../domain/nucleo-urbano.ts";

export interface RepositorioDeNucleos {
  guardar(nucleo: NucleoUrbano): Promise<void>;
  contiene(slug: string, punto: Punto): Promise<boolean>;
}
