# Calibración de la deduplicación

Dos **Hechos** del mismo **Tipo de delito** son candidatos a ser el mismo cuando están a menos de **X = 1000 m** y sus fechas difieren en **N = 3 días** o menos. Entre los candidatos, los que están a menos de **150 m**, el mismo día exacto y ambos ubicados en una dirección o una intersección se fusionan sin consultar al modelo; el resto lo decide un LLM y, si duda, quedan separados y pendientes como posible duplicado. Los valores viven en `apps/pipeline/src/incidents/domain/placement.ts`.

## El mismo hecho contado de otra manera

Si un **Hecho** no coincide con ninguno por tipo y distancia, se lo compara con hasta **3** confirmados de fechas que difieren en **N = 3 días** o menos (los más cercanos primero) en dos casos que aparecieron con notas reales el 2026-12-24:

- **Tipos que pueden ser el mismo caso**, a menos de **X**: un herido de bala que después muere, o un robo del que solo una nota menciona el arma. Los grupos están en `SAME_CRIME_TYPES`.
- **Ubicado solo en la calle**: el punto puede caer en cualquier parte de la calle, a kilómetros, así que la distancia no dice nada. Se comparan si las notas nombran una calle o un barrio en común.

Decide siempre el LLM y solo "el mismo" fusiona: queda el **Tipo de delito** más grave, con el título que lo cuenta. Una duda no marca posible duplicado, para no sacar del mapa dos **Hechos** confirmados. No se midió sobre el conjunto de evaluación.

## Hechos pendientes sin ubicación

Un **Hecho** pendiente de revisión que no tiene ubicación no puede ser candidato por distancia. Si una **Publicación** posterior no coincide con ningún **Hecho** ubicado, se la compara además con hasta **3** pendientes sin ubicación del mismo **Tipo de delito**, con fechas que difieren en **N = 3 días** o menos (los más cercanos en fecha primero). Si los dos nombran una localidad, tiene que ser la misma; si alguno no la nombra, puede estar en cualquiera. Quedan afuera los que comparten una **Publicación** con el entrante y los que tienen abierta una duda de posible duplicado.

Sin distancia no hay fusión "segura": decide siempre el LLM, que recibe el lugar tal como lo escribe cada nota y sabe que no hay distancia. Solo "el mismo" fusiona. El **Hecho** acumula las **Publicaciones** y toma el lugar del seguimiento si lo tiene. Si sigue sin ubicación, una confirmación no lo confirma: queda pendiente, ahora solo por la ubicación. Un descarte sí lo descarta. Si el modelo duda o dice que son distintos, quedan separados y **no** se marcan como posible duplicado, para que coincidir solo en la localidad nunca saque del mapa un **Hecho** confirmado. Con el presupuesto mensual agotado, también quedan separados.

La dirección inversa (un **Hecho** entrante sin ubicación comparado con **Hechos** ya ubicados) no se hace todavía. Se midió y conviene implementarla: ver "El caso inverso".

## Cómo se midió

Con `pnpm -F @habitat/pipeline calibrate-dedup`, el 2026-12-23, sobre las etiquetas de `evals/golden-set/` (sin los textos): se geocodificaron los 263 hechos etiquetados igual que en el pipeline, con **Georef como geocodificador principal y Photon de respaldo**, y se armaron todos los pares del mismo tipo que vienen de publicaciones distintas. 213 hechos quedaron ubicados con más detalle que la localidad: 128 por Georef y 85 por Photon. De otros 37 solo se encontró la localidad, y de 13, nada. Ninguno de los dos servicios falló durante la corrida; el comando avisa si alguno falla, porque entonces la medición no sirve. Son 91 pares de duplicados (mismo `grupo_duplicado`) y 1841 pares distintos.

| Radio | ±días | Pares de duplicados que son candidatos (de 91) | Pares distintos que son candidatos |
|---|---|---|---|
| 150 m | 0 | 68 | 0 |
| 500 m | 3 | 75 | 8 |
| 750 m | 3 | 81 | 9 |
| **1000 m** | **3** | **81** | **9** |
| 1500 m | 3 | 82 | 9 |
| 2000 m | 3 | 82 | 14 |
| 3000 m | 3 | 82 | 46 |

Con los mismos umbrales, la medición anterior (2026-12-07, solo con Photon porque Georef no respondía) daba 68 pares de duplicados, los mismos 9 pares distintos y 33 fusiones "seguras".

**Los tres umbrales quedan confirmados, sin cambios:**

- **N = 3**: pasar de 0 a 3 días suma 5 pares de duplicados, y pasar a 5 no suma ninguno.
- **X = 1000 m**: de 750 a 1000 m no cambia nada y deja margen para los centroides de barrio. Subir a 1500 m sumaría un solo par de duplicados ("Dorrego al 3100" contra el centroide de Candioti Sur, a 1156 m). En este conjunto no cuesta consultas de más, pero solo porque tiene pocos **Hechos** por día: con ventanas de 14 y 30 días, que simulan más densidad, los candidatos falsos pasan de 29 a 41 y de 50 a 78. Y una duda del modelo deja pendientes a los dos **Hechos**, así que un candidato falso no cuesta solo una consulta.
- **Regla "seguro" (150 m, mismo día, ambos precisos)**: fusiona 51 pares de duplicados sin modelo y ningún par distinto. El margen es amplio: el par de duplicados más separado que cumple el resto de la regla está a 38 m, y el par distinto más cercano, a 1600 m.
- Un par distinto que es candidato no se fusiona solo: cuesta una consulta al modelo. Con X = 1000 m y N = 3, son 9 en todo el conjunto.

## Qué queda afuera y por qué

Los 10 pares de duplicados que no llegan a ser candidatos son casi todos errores de ubicación, no de umbral: "vivienda en barrio Sur" ubicada por Photon a 9 km de "3 de Febrero al 3300"; "Terminal de Ómnibus, Belgrano al 2900", donde la limpieza del texto se queda con lo que está antes de la coma y pierde la dirección; "barrio Santa Lucía" a 8,5 km de "Corrientes al 4100"; "Sauce Viejo" como barrio contra "calles 18 y 31", que Georef no conoce. Agrandar el radio no los recupera sin multiplicar los candidatos falsos.

Cuando la nota da solo el nombre de una calle, Georef devuelve un tramo cualquiera de ella (el primero de 125, en Facundo Zuviría), que puede quedar a varios kilómetros del lugar. Por eso la precisión `street` nunca entra en la regla "seguro".

## El caso inverso

Hoy una nota posterior sin ubicación solo se compara con pendientes sin ubicación: si el **Hecho** que cuenta ya está en el mapa, queda un pendiente repetido. El mismo comando mide cuántas veces pasa, con las reglas del caso directo: mismo tipo, N = 3 días, localidades compatibles, otra **Publicación** y hasta 3 candidatos, los más cercanos en fecha primero.

- De los **21** hechos del núcleo que quedaron sin ubicación, **4** tienen al menos un **Hecho** ubicado, publicado el mismo día o antes, con el que compararse. En los 4 el correcto está entre los candidatos, y es el primero.
- Aparte de esos 21, hay otros **13** hechos, etiquetados fuera del núcleo, de los que no se encontró ni la localidad (por ejemplo, "zona oeste de Rosario" o "Merlo"). Como nada muestra que estén afuera, también quedarían pendientes. No se cuentan acá, porque un **Hecho** del núcleo no puede ser el mismo.
- Costaría **4 consultas** más al modelo si reconoce cada uno, y **11** como máximo.
- Evitaría unos **2 pendientes** repetidos, no 4: tres de esas notas cuentan el mismo **Hecho** y nombran el mismo barrio, así que hoy el caso directo ya puede unirlas entre sí.

**Recomendación: implementarlo**, en una issue aparte y con las reglas del caso directo: decide siempre el modelo, solo "el mismo" fusiona y una duda no marca posible duplicado. Evita pendientes repetidos, y suma esas **Publicaciones** al **Hecho** que está en el mapa, a cambio de unas pocas consultas al modelo más barato.

Límites de la medición: son 4 notas de solo 2 **Hechos** reales. Se hizo sobre las etiquetas a mano de publicaciones reales, no sobre lo que extrae el LLM (no había `ANTHROPIC_API_KEY`), y el conjunto es una muestra: con todas las publicaciones de cada día habrá más candidatos por **Hecho**, siempre con el tope de 3 consultas. Las etiquetas no dicen la hora, así que un candidato del mismo día pudo haber llegado después. Conviene repetirla con **Hechos** extraídos cuando haya volumen.

## Cuándo recalibrar

- Cuando cambie el prompt del extractor o el geocodificador.
- Cuando se agreguen grupos de duplicados al conjunto de evaluación.
