import type { ExportacionHechos } from "@habitat/shared";
import type { Hecho, HechoNuevo } from "../domain/hecho.ts";

export interface RepositorioDeHechos {
  registrar(hecho: HechoNuevo): Promise<Hecho>;
  /** Hechos cuya ubicación cae dentro del polígono del Núcleo urbano. */
  dentroDelNucleo(slug: string): Promise<Hecho[]>;
  hayAlguno(): Promise<boolean>;
}

/** Donde queda el archivo estático de Hechos de cada Núcleo urbano. */
export interface DestinoDeExportacion {
  escribirHechos(slug: string, contenido: ExportacionHechos): Promise<void>;
}
