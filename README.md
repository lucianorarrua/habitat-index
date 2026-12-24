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

- `apps/pipeline`: slices hexagonales (`domain/`, `application/`, `infrastructure/`); `src/composition.ts` es el único lugar que inyecta adaptadores en los casos de uso y `src/main.ts` el punto de arranque (`pnpm -F @habitat/pipeline pipeline <migrate|seed|export|setup|worker|scan|assess|backfill|place|pending|resolve>`). Los modelos de cada etapa no los elige `composition.ts` sino los puntos de arranque: `src/main.ts` los lee del entorno y `src/evaluate.ts`, que llama a los adaptadores sin casos de uso, de sus argumentos (ver `docs/adr/0005-seleccion-de-modelos-en-los-puntos-de-arranque.md`).
  - Ingesta: las Fuentes y sus feeds se configuran en `src/sources/infrastructure/gran-santa-fe-sources.ts`; una Fuente con RSS o sitemap no necesita código. Cada etapa es un job de `pg-boss` sobre la misma base (`src/jobs.ts`).
  - `worker` carga las Fuentes, agenda el escaneo periódico de cada feed con su cron y procesa los jobs hasta que se lo frena. `scan [url-del-feed]` escanea una vez un feed, o todos, y guarda lo que encuentra.
  - Hechos: cada Publicación guardada pasa por el filtro barato, el clasificador y el extractor (`assess-publication`, en lotes); las reglas de la taxonomía v1 se aplican en código sobre lo que devuelve el modelo. Cada etapa es un adaptador intercambiable que se elige en `.env.local` con `LLM_FILTER`, `LLM_CLASSIFIER` y `LLM_EXTRACTOR` (`keyword`, `anthropic:<modelo>[:batch]`, `google:<modelo>`, `openai-decisions`, `jev`); las claves van en `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY` y `TYPESAFE_API_KEY`. El gasto se registra por etapa y, al llegar al techo mensual de 20 USD, las publicaciones quedan esperando al mes siguiente; un barrido horario (`assess-pending`) las retoma. El barrido y `assess` saltean las publicaciones que ya tienen su job `assess-publication` esperando, corriendo o por reintentarse, para no pagarlas dos veces. Una publicación a la que el modelo no puede responder (rechazo, respuesta truncada, pedido que la API rechaza por inválido) queda marcada `failed` y no se reintenta sola; un error del proveedor (clave inválida, caída) hace fallar toda la etapa, que se reintenta. `assess [límite]` corre las etapas una vez sobre las pendientes, que es como conviene procesar un atraso con `:batch` (mitad de precio). Los lotes (`:batch`) corren solo con `assess` y `backfill`: un lote puede tardar hasta 24 h y un job vence mucho antes, así que `worker` y `scan` se niegan a arrancar con un `:batch`. Tampoco aceptan `openai-decisions` mientras OpenAI no publique su precio, y `backfill` tampoco (`evaluate` y `assess` sí); el umbral de 0,15 con que pasa el filtro de los modelos de decisión (`decision-stages.ts`) es provisional hasta que lo fije la evaluación.
  - Ubicación y duplicados: cada Hecho extraído pasa por la geocodificación (`geocode-incidents`) y después por la deduplicación (`deduplicate-incidents`), dos jobs que corren de a uno. Geocodifica Georef, pasándole la localidad que nombra la Publicación y la provincia del núcleo (solo busca en otra provincia cuando todo indica que la localidad está allá); si falla o está caído, Photon (OpenStreetMap) con consulta estructurada (ADR 0002). Cada Hecho guarda la precisión que alcanzó el geocodificador y cuál lo ubicó. La pertenencia la decide el polígono del núcleo: un Hecho fuera de todo núcleo cargado queda descartado (su Publicación, guardada), y uno sin ubicación resuelta queda pendiente. La deduplicación busca Hechos del mismo tipo a menos de 1000 m y ±3 días (calibrado en `docs/calibracion-deduplicacion.md`): los que están a menos de 150 m el mismo día, ambos en dirección o intersección, se fusionan sin más; para el resto decide un modelo (`LLM_DEDUPLICATOR`, por defecto `anthropic:claude-haiku-5-5`, con el gasto en la etapa `deduplicate` y dentro del mismo techo mensual, salvo en `backfill`, que usa su propio presupuesto) y, si no está seguro o se agotó el presupuesto, quedan separados y pendientes como posible duplicado. Una Publicación de seguimiento sobre un Hecho pendiente lo confirma o lo descarta (por ejemplo, la muerte fue un accidente). `assess` geocodifica y deduplica lo que extrae; `place` hace solo eso, para lo que haya quedado esperando.
  - Carga histórica: cubre las Publicaciones del 2024-12-01 al 2026-11-30 (`GRAN_SANTA_FE_HISTORY`). Los escaneos las guardan, pero sus jobs no las procesan: las procesa `backfill`, con un presupuesto único aparte del techo mensual (`BACKFILL_BUDGET_USD`: 10 USD por defecto, 50 como máximo), que no se supera porque solo se hacen las llamadas que entran aun costando lo máximo posible.
    1. Con `pnpm -F @habitat/pipeline pipeline setup` hecho, dejar corriendo `worker` hasta que se guarde el histórico: los sitemaps se leen a la madrugada (o al momento, con `scan <url-del-feed>`), y el recorrido de LT10 son unos 64.000 IDs, cerca de un día y medio. `backfill summary` muestra cuántas Publicaciones hay por Fuente y hasta dónde llegó cada feed, sin gastar nada.
    2. Elegir los modelos con `evaluate` y ponerlos en `.env.local`: sin `LLM_CLASSIFIER` y `LLM_EXTRACTOR`, `backfill` no arranca. El clasificador y el extractor conviene que vayan con `:batch` (mitad de precio); el juez de duplicados, sin lote, porque pregunta de a un par.
    3. Frenar el `worker` (no se pierde nada: los sitemaps y el recorrido recuperan lo que falte) y correr `backfill`. Procesa de la Publicación más nueva a la más vieja, así que si el presupuesto no alcanza falta lo más viejo; reserva para el juez un 10 % (hasta 3 USD), y al final geocodifica, deduplica, exporta e imprime el resumen por Fuente. Se puede volver a correr y sigue desde donde quedó, también después de subir el presupuesto. Si se corta mientras espera un lote, la corrida siguiente lo retoma sin pagarlo de nuevo, siempre que no hayan entrado Publicaciones en el medio; por eso, si falla, conviene volver a correrlo antes de prender el `worker`. No hay que correr dos a la vez.
  - Revisión a mano: `pending` lista los Hechos pendientes con su motivo, y `resolve <id> confirm | dismiss | merge <id-destino> | locate <lon> <lat> [precisión]` los resuelve y vuelve a exportar. Confirmar un posible duplicado dice que son Hechos distintos, así que confirma también al otro; `merge` dice que son el mismo.
  - Exportación: `export` escribe los Hechos confirmados del núcleo con su detalle y las Publicaciones que los respaldan (medio, fecha y enlace, nunca el título del medio, que puede nombrar personas), validados contra el esquema compartido.
  - `scripts/`: herramientas que se corren a mano, fuera del pipeline. `pnpm -F @habitat/pipeline trace-gran-santa-fe` regenera el polígono del Núcleo Gran Santa Fe desde el IGN (ver `docs/nucleo-gran-santa-fe.md`).
  - Evaluación de modelos, fuera de los tests porque cuesta plata: `pnpm -F @habitat/pipeline evaluate --filter keyword,jev --classifier anthropic:claude-haiku-5-5 --extractor anthropic:claude-sonnet-5-5 [--limit N] [--out reporte.json]`. Corre cada candidato contra `evals/golden-set/` (los textos se regeneran como indica su README) y reporta recall, precisión y costo por etapa y por modelo: del filtro, además, cuánto de lo que deja pasar tiene Hechos y cuánto de lo que no los tiene descarta; del extractor, recall, precisión y aciertos por campo sobre las publicaciones con Hechos, y una precisión de punta a punta que lo corre también sobre las que no tienen, así cuentan como falsos los Hechos que inventa a partir de notas que no son delitos.
  - Calibración de la deduplicación, también fuera de los tests porque geocodifica el conjunto de evaluación con los servicios reales: `pnpm -F @habitat/pipeline calibrate-dedup [--places lugares.json] [--out reporte.json]`. También informa qué geocodificador ubicó cada Hecho y si alguno falló, y mide el caso inverso, que todavía no está implementado: los Hechos sin ubicación que coincidirían con uno ya ubicado, y las consultas al modelo que costaría.
- `apps/web`: React, Vite y MapLibre; lee `public/data/<núcleo>/incidents.json` y `public/data/<núcleo>/urban-area.json`, de donde saca la fuente del polígono que acredita en el mapa; pone un marcador por cada Hecho ubicado en una dirección o una intersección, con su detalle y los enlaces a sus Publicaciones.
- `packages/db`: esquema Drizzle y migraciones (`pnpm -F @habitat/db generate`).
- `packages/shared`: taxonomía de Tipos de delito, tipos de dominio y esquema `zod` de exportación.
- Entorno, en el root: `.env.example` (versionado, valores locales que funcionan sin copiar nada), `.env` y `.env.local` (overrides, no versionados); cada uno pisa al anterior. `.env.prod` queda reservado para producción y hoy no lo carga ningún comando.
- CI: `.github/workflows/ci.yml` corre lint, typecheck, tests contra un PostGIS de servicio y build en cada PR y push a `main`.
