# Mapa de Seguridad y Vivienda

Mapa interactivo que cruza datos de **inseguridad** y **precio de vivienda** por zona/barrio para identificar las mejores zonas según la relación costo/seguridad.

## Objetivos

1. **Recopilación**: obtener información sobre inseguridad urbana desde múltiples fuentes (datos abiertos oficiales, estadísticas policiales, medios, reportes ciudadanos).
2. **Normalización**: consolidar los datos en una base de datos respaldada por evidencia, donde cada dato queda vinculado a su fuente.
3. **Visualización**: dibujar en un mapa las zonas/barrios coloreadas según su nivel de seguridad.
4. **Vivienda**: repetir el proceso con precios de vivienda (venta y alquiler).
5. **Cruce**: combinar ambas capas y calcular un índice costo/seguridad para recomendar zonas.

## Principios

- **Trazabilidad**: todo indicador debe poder rastrearse hasta su fuente original.
- **Transparencia**: la metodología de cálculo de los índices es pública y reproducible.
- **Cobertura honesta**: las zonas sin datos suficientes se marcan como tales, no se interpolan en silencio.

## Estado

🚧 En etapa inicial.

## Desarrollo

Requisitos: Node 24, pnpm y Docker.

```sh
pnpm install
pnpm dev        # Postgres con PostGIS, pipeline (`setup`: migra, siembra y exporta) y la web en http://localhost:5173
pnpm test       # harness de casos de uso contra un PostGIS de test (perfil `test` de docker-compose)
pnpm typecheck
pnpm lint
```

- `apps/pipeline`: slices hexagonales (`domain/`, `application/`, `infrastructure/`); `src/composition.ts` es el único lugar que inyecta adaptadores y `src/main.ts` el punto de arranque (`pnpm -F @habitat/pipeline pipeline <migrate|seed|export|setup|worker|scan>`).
  - Ingesta: las Fuentes y sus feeds se configuran en `src/sources/infrastructure/gran-santa-fe-sources.ts`; una Fuente con RSS o sitemap no necesita código. Cada etapa es un job de `pg-boss` sobre la misma base (`src/jobs.ts`).
  - `worker` carga las Fuentes, agenda el escaneo periódico de cada feed con su cron y procesa los jobs hasta que se lo frena. `scan [url-del-feed]` escanea una vez un feed, o todos, y guarda lo que encuentra.
- `apps/web`: React, Vite y MapLibre; lee `public/data/<núcleo>/incidents.json`.
- `packages/db`: esquema Drizzle y migraciones (`pnpm -F @habitat/db generate`).
- `packages/shared`: taxonomía de Tipos de delito, tipos de dominio y esquema `zod` de exportación.
- Entorno, en el root: `.env.example` (versionado, valores locales que funcionan sin copiar nada), `.env` y `.env.local` (overrides, no versionados); cada uno pisa al anterior. `.env.prod` queda reservado para producción y hoy no lo carga ningún comando.
- CI: `.github/workflows/ci.yml` corre lint, typecheck, tests contra un PostGIS de servicio y build en cada PR y push a `main`.
