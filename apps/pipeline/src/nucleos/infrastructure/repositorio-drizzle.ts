import { type Db, schema, sql } from "@habitat/db";
import type { RepositorioDeNucleos } from "../application/puertos.ts";

const { nucleosUrbanos } = schema;

export function repositorioDeNucleosDrizzle(db: Db): RepositorioDeNucleos {
  return {
    async guardar({ slug, nombre, poligono }) {
      const geometria = sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(poligono)}), 4326)`;
      await db
        .insert(nucleosUrbanos)
        .values({ slug, nombre, poligono: geometria as unknown as string })
        .onConflictDoUpdate({ target: nucleosUrbanos.slug, set: { nombre, poligono: geometria as unknown as string } });
    },

    async contiene(slug, { longitud, latitud }) {
      const filas = await db
        .select({ slug: nucleosUrbanos.slug })
        .from(nucleosUrbanos)
        .where(
          sql`${nucleosUrbanos.slug} = ${slug}
            AND ST_Contains(${nucleosUrbanos.poligono}, ST_SetSRID(ST_MakePoint(${longitud}, ${latitud}), 4326))`,
        );
      return filas.length > 0;
    },
  };
}
