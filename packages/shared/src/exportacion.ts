import { z } from "zod";
import { CODIGOS_TIPO_DE_DELITO } from "./taxonomia.ts";

/** Formato del archivo estático de Hechos que el pipeline exporta por Núcleo urbano y la web lee. */
export const VERSION_ESQUEMA_EXPORTACION = 1;

const longitud = z.number().min(-180).max(180);
const latitud = z.number().min(-90).max(90);

export const hechoExportadoSchema = z.object({
  id: z.string().min(1),
  tipo: z.enum(CODIGOS_TIPO_DE_DELITO),
  fecha: z.iso.date(),
  coordenadas: z.tuple([longitud, latitud]),
});

export const exportacionHechosSchema = z.object({
  version: z.literal(VERSION_ESQUEMA_EXPORTACION),
  nucleo: z.string().min(1),
  generadoEn: z.iso.datetime(),
  hechos: z.array(hechoExportadoSchema),
});

export type HechoExportado = z.infer<typeof hechoExportadoSchema>;
export type ExportacionHechos = z.infer<typeof exportacionHechosSchema>;
