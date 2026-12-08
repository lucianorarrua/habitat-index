# Calibración de la deduplicación

Dos **Hechos** del mismo **Tipo de delito** son candidatos a ser el mismo cuando están a menos de **X = 1000 m** y sus fechas difieren en **N = 3 días** o menos. Entre los candidatos, los que están a menos de **150 m**, el mismo día exacto y ambos ubicados en una dirección o una intersección se fusionan sin consultar al modelo; el resto lo decide un LLM y, si duda, quedan separados y pendientes como posible duplicado. Los valores viven en `apps/pipeline/src/incidents/domain/placement.ts`.

## Hechos pendientes sin ubicación

Un **Hecho** pendiente de revisión que no tiene ubicación no puede ser candidato por distancia. Si una **Publicación** posterior no coincide con ningún **Hecho** ubicado, se la compara además con hasta **3** pendientes sin ubicación del mismo **Tipo de delito**, con fechas que difieren en **N = 3 días** o menos (los más cercanos en fecha primero). Si los dos nombran una localidad, tiene que ser la misma; si alguno no la nombra, puede estar en cualquiera. Quedan afuera los que comparten una **Publicación** con el entrante y los que tienen abierta una duda de posible duplicado.

Sin distancia no hay fusión "segura": decide siempre el LLM, que recibe el lugar tal como lo escribe cada nota y sabe que no hay distancia. Solo "el mismo" fusiona. El **Hecho** acumula las **Publicaciones** y toma el lugar del seguimiento si lo tiene. Si sigue sin ubicación, una confirmación no lo confirma: queda pendiente, ahora solo por la ubicación. Un descarte sí lo descarta. Si el modelo duda o dice que son distintos, quedan separados y **no** se marcan como posible duplicado, para que coincidir solo en la localidad nunca saque del mapa un **Hecho** confirmado. Con el presupuesto mensual agotado, también quedan separados.

La dirección inversa (un **Hecho** entrante sin ubicación comparado con **Hechos** ya ubicados) no se hace todavía: primero se va a medir con datos reales.

## Cómo se midió

Con `pnpm -F @habitat/pipeline calibrate-dedup`, el 2026-12-07, sobre las etiquetas de `evals/golden-set/` (sin los textos): se geocodificaron los 263 hechos etiquetados con el mismo geocodificador del pipeline y se armaron todos los pares del mismo tipo que vienen de publicaciones distintas. Son 91 pares de duplicados (mismo `grupo_duplicado`) y 1797 pares distintos. Ese día Georef no respondía (error 521), así que **todo se geocodificó con Photon**; 209 hechos quedaron ubicados con más detalle que la localidad.

| Radio | ±días | Pares de duplicados que son candidatos (de 91) | Pares distintos que son candidatos |
|---|---|---|---|
| 150 m | 0 | 59 | 0 |
| 500 m | 3 | 64 | 8 |
| 750 m | 3 | 68 | 9 |
| **1000 m** | **3** | **68** | **9** |
| 1500 m | 3 | 69 | 16 |
| 2000 m | 3 | 71 | 26 |
| 3000 m | 3 | 72 | 28 |

- **N = 3**: los grupos de duplicados tienen todos la misma fecha, salvo uno de tipo `otro` (acopio de cables, fechas aproximadas) con 3 días de diferencia. Pasar de 0 a 3 días suma 5 pares de duplicados.
- **X = 1000 m**: de 750 a 1000 m no cambia nada en este conjunto y deja margen para los centroides de barrio. Subir a 1500 m suma un par de duplicados a cambio de 7 consultas más al modelo.
- **Regla "seguro" (150 m, mismo día, ambos precisos)**: fusiona 33 pares de duplicados sin modelo y ningún par distinto.
- Un par distinto que es candidato no se fusiona solo: cuesta una consulta al modelo. Con X = 1000 m y N = 3, son 9 en todo el conjunto.

## Qué queda afuera y por qué

Los 23 pares de duplicados que no llegan a ser candidatos son casi todos errores de geocodificación, no de umbral: "vivienda en barrio Sur" ubicada a 9 km de "3 de Febrero al 3300"; un `ubicacion_texto` que además menciona dónde apareció el auto ("auto hallado en Colastiné Norte") y quedó a 7 km; "Sauce Viejo" como barrio contra "calles 18 y 31"; "Guadalupe Oeste" y "Candioti y Vieytes" sin altura. Agrandar el radio no los recupera sin multiplicar los candidatos falsos. Lo que los mejora es geocodificar mejor (Georef para las calles, el extractor separando el lugar del hecho de otros lugares que menciona la nota).

## Cuándo recalibrar

- Cuando Georef vuelva a responder: estos números son solo con Photon, y Georef debería ubicar mejor las direcciones e intersecciones.
- Cuando cambie el prompt del extractor o el geocodificador.
- Cuando se agreguen grupos de duplicados al conjunto de evaluación.
