import { type Db, schema, sql } from "@habitat/db";
import type { TipoDeDelito } from "@habitat/shared";
import type { Hecho } from "../domain/hecho.ts";
import type { RepositorioDeHechos } from "../application/puertos.ts";

const { hechos, nucleosUrbanos } = schema;

const aHecho = (fila: typeof hechos.$inferSelect): Hecho => ({
  id: fila.id,
  // La columna es texto libre: la validación del tipo ocurre al exportar contra el esquema compartido.
  tipo: fila.tipo as TipoDeDelito,
  fecha: fila.fecha,
  ubicacion: { longitud: fila.ubicacion[0], latitud: fila.ubicacion[1] },
});

export function repositorioDeHechosDrizzle(db: Db): RepositorioDeHechos {
  return {
    async registrar({ tipo, fecha, ubicacion }) {
      const [fila] = await db
        .insert(hechos)
        .values({ tipo, fecha, ubicacion: [ubicacion.longitud, ubicacion.latitud] })
        .returning();
      return aHecho(fila!);
    },

    async dentroDelNucleo(slug) {
      const filas = await db
        .select({ hecho: hechos })
        .from(hechos)
        .innerJoin(nucleosUrbanos, sql`ST_Contains(${nucleosUrbanos.poligono}, ${hechos.ubicacion})`)
        .where(sql`${nucleosUrbanos.slug} = ${slug}`)
        .orderBy(hechos.fecha, hechos.id);
      return filas.map(({ hecho }) => aHecho(hecho));
    },

    async hayAlguno() {
      const filas = await db.select({ id: hechos.id }).from(hechos).limit(1);
      return filas.length > 0;
    },
  };
}
