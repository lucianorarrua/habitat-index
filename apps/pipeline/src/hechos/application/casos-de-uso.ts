import { type ExportacionHechos, exportacionHechosSchema, VERSION_ESQUEMA_EXPORTACION } from "@habitat/shared";
import type { HechoNuevo } from "../domain/hecho.ts";
import type { DestinoDeExportacion, RepositorioDeHechos } from "./puertos.ts";

export const registrarHecho = (repo: RepositorioDeHechos) => (hecho: HechoNuevo) => repo.registrar(hecho);

export const hayHechos = (repo: RepositorioDeHechos) => () => repo.hayAlguno();

export class ExportacionInvalida extends Error {}

/**
 * Exporta los Hechos de un Núcleo urbano a su archivo estático. El contenido se valida contra el
 * esquema compartido antes de escribir: si no cumple, falla sin tocar el destino.
 */
export const exportarHechos =
  (repo: RepositorioDeHechos, destino: DestinoDeExportacion) =>
  async (slug: string): Promise<ExportacionHechos> => {
    const hechos = await repo.dentroDelNucleo(slug);
    const resultado = exportacionHechosSchema.safeParse({
      version: VERSION_ESQUEMA_EXPORTACION,
      nucleo: slug,
      generadoEn: new Date().toISOString(),
      hechos: hechos.map(({ id, tipo, fecha, ubicacion }) => ({
        id,
        tipo,
        fecha,
        coordenadas: [ubicacion.longitud, ubicacion.latitud],
      })),
    });
    if (!resultado.success) {
      throw new ExportacionInvalida(`La exportación de ${slug} no cumple el esquema: ${resultado.error.message}`);
    }
    await destino.escribirHechos(slug, resultado.data);
    return resultado.data;
  };
