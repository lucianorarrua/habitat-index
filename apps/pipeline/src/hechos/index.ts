export type { Hecho, HechoNuevo } from "./domain/hecho.ts";
export { ExportacionInvalida, exportarHechos, hayHechos, registrarHecho } from "./application/casos-de-uso.ts";
export { repositorioDeHechosDrizzle } from "./infrastructure/repositorio-drizzle.ts";
export { destinoEnArchivos } from "./infrastructure/destino-archivos.ts";
