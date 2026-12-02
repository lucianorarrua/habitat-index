import { type ExportacionHechos, exportacionHechosSchema } from "@habitat/shared";

/** Lee la exportación estática de Hechos de un Núcleo urbano y la valida contra el esquema compartido. */
export async function cargarHechos(nucleo: string): Promise<ExportacionHechos> {
  const respuesta = await fetch(`/data/${nucleo}/hechos.json`);
  if (!respuesta.ok) throw new Error(`No se pudo leer la exportación de ${nucleo} (${respuesta.status}).`);
  return exportacionHechosSchema.parse(await respuesta.json());
}
