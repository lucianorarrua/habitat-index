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

- `apps/pipeline`: slices hexagonales (`domain/`, `application/`, `infrastructure/`); `src/composition.ts` es el único lugar que inyecta adaptadores en los casos de uso y `src/main.ts` el punto de arranque (`pnpm -F @habitat/pipeline pipeline <migrate|seed|export|setup|worker|scan|assess>`). Los modelos de cada etapa no los elige `composition.ts` sino los puntos de arranque: `src/main.ts` los lee del entorno y `src/evaluate.ts`, que llama a los adaptadores sin casos de uso, de sus argumentos (ver `docs/adr/0005-seleccion-de-modelos-en-los-puntos-de-arranque.md`).
  - Ingesta: las Fuentes y sus feeds se configuran en `src/sources/infrastructure/gran-santa-fe-sources.ts`; una Fuente con RSS o sitemap no necesita código. Cada etapa es un job de `pg-boss` sobre la misma base (`src/jobs.ts`).
  - `worker` carga las Fuentes, agenda el escaneo periódico de cada feed con su cron y procesa los jobs hasta que se lo frena. `scan [url-del-feed]` escanea una vez un feed, o todos, y guarda lo que encuentra.
  - Hechos: cada Publicación guardada pasa por el filtro barato, el clasificador y el extractor (`assess-publication`, en lotes); las reglas de la taxonomía v1 se aplican en código sobre lo que devuelve el modelo. Cada etapa es un adaptador intercambiable que se elige en `.env.local` con `LLM_FILTER`, `LLM_CLASSIFIER` y `LLM_EXTRACTOR` (`keyword`, `anthropic:<modelo>[:batch]`, `google:<modelo>`, `openai-decisions`, `jev`); las claves van en `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY` y `TYPESAFE_API_KEY`. El gasto se registra por etapa y, al llegar al techo mensual de 20 USD, las publicaciones quedan esperando al mes siguiente; un barrido horario (`assess-pending`) las retoma. El barrido y `assess` saltean las publicaciones que ya tienen su job `assess-publication` esperando, corriendo o por reintentarse, para no pagarlas dos veces. Una publicación a la que el modelo no puede responder (rechazo, respuesta truncada, pedido que la API rechaza por inválido) queda marcada `failed` y no se reintenta sola; un error del proveedor (clave inválida, caída) hace fallar toda la etapa, que se reintenta. `assess [límite]` corre las etapas una vez sobre las pendientes, que es como conviene procesar un atraso con `:batch` (mitad de precio). Los lotes (`:batch`) corren solo con `assess`: un lote puede tardar hasta 24 h y un job vence mucho antes, así que `worker` y `scan` se niegan a arrancar con un `:batch`. Tampoco aceptan `openai-decisions` mientras OpenAI no publique su precio (`evaluate` y `assess` sí); el umbral de 0,15 con que pasa el filtro de los modelos de decisión (`decision-stages.ts`) es provisional hasta que lo fije la evaluación.
  - `scripts/`: herramientas que se corren a mano, fuera del pipeline. `pnpm -F @habitat/pipeline trace-gran-santa-fe` regenera el polígono del Núcleo Gran Santa Fe desde el IGN (ver `docs/nucleo-gran-santa-fe.md`).
  - Evaluación de modelos, fuera de los tests porque cuesta plata: `pnpm -F @habitat/pipeline evaluate --filter keyword,jev --classifier anthropic:claude-haiku-5-5 --extractor anthropic:claude-sonnet-5-5 [--limit N] [--out reporte.json]`. Corre cada candidato contra `evals/golden-set/` (los textos se regeneran como indica su README) y reporta recall, precisión y costo por etapa y por modelo: del filtro, además, cuánto de lo que deja pasar tiene Hechos y cuánto de lo que no los tiene descarta; del extractor, recall, precisión y aciertos por campo sobre las publicaciones con Hechos, y una precisión de punta a punta que lo corre también sobre las que no tienen, así cuentan como falsos los Hechos que inventa a partir de notas que no son delitos.
- `apps/web`: React, Vite y MapLibre; lee `public/data/<núcleo>/incidents.json` y `public/data/<núcleo>/urban-area.json`, de donde saca la fuente del polígono que acredita en el mapa.
- `packages/db`: esquema Drizzle y migraciones (`pnpm -F @habitat/db generate`).
- `packages/shared`: taxonomía de Tipos de delito, tipos de dominio y esquema `zod` de exportación.
- Entorno, en el root: `.env.example` (versionado, valores locales que funcionan sin copiar nada), `.env` y `.env.local` (overrides, no versionados); cada uno pisa al anterior. `.env.prod` queda reservado para producción y hoy no lo carga ningún comando.
- CI: `.github/workflows/ci.yml` corre lint, typecheck, tests contra un PostGIS de servicio y build en cada PR y push a `main`.
