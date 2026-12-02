CREATE TABLE "hecho" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo" text NOT NULL,
	"fecha" date NOT NULL,
	"ubicacion" geometry(point, 4326) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nucleo_urbano" (
	"slug" text PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"poligono" geometry(MultiPolygon, 4326) NOT NULL
);
--> statement-breakpoint
CREATE INDEX "hecho_ubicacion_idx" ON "hecho" USING gist ("ubicacion");--> statement-breakpoint
CREATE INDEX "nucleo_urbano_poligono_idx" ON "nucleo_urbano" USING gist ("poligono");