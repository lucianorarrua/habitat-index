import { customType, date, geometry, index, pgTable, text, uuid } from "drizzle-orm/pg-core";

/** MultiPolygon WGS84 guardado como geometría PostGIS; se lee y escribe como GeoJSON vía SQL. */
const multiPolygon = customType<{ data: string; driverData: string }>({
  dataType: () => "geometry(MultiPolygon, 4326)",
});

export const nucleosUrbanos = pgTable(
  "nucleo_urbano",
  {
    slug: text("slug").primaryKey(),
    nombre: text("nombre").notNull(),
    poligono: multiPolygon("poligono").notNull(),
  },
  (t) => [index("nucleo_urbano_poligono_idx").using("gist", t.poligono)],
);

export const hechos = pgTable(
  "hecho",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tipo: text("tipo").notNull(),
    fecha: date("fecha").notNull(),
    ubicacion: geometry("ubicacion", { type: "point", mode: "tuple", srid: 4326 }).notNull(),
  },
  (t) => [index("hecho_ubicacion_idx").using("gist", t.ubicacion)],
);
