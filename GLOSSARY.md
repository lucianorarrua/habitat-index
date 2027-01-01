# Habitat Index

Mapa que muestra, para un **Núcleo urbano**, cómo varían la seguridad y el costo de la vivienda en su territorio, y los cruza en un **Índice de habitabilidad**.

## Territorio

**Núcleo urbano**:
Área urbana que funciona como una sola ciudad, delimitada por un polígono propio de la plataforma; puede abarcar uno o varios municipios. El polígono es el límite legal de esos municipios, no la mancha urbana: incluye islas, bañados y campo, cuyas **Celdas** casi sin viviendas son **Celdas no residenciales**. Un dato pertenece al núcleo si su coordenada cae dentro del polígono, no por cómo lo nombre la **Publicación**.
_Avoid_: Ciudad, municipio, centro urbano
_Code_: UrbanArea

**Celda**:
Unidad hexagonal regular de igual área en la que se divide un **Núcleo urbano**; es la unidad sobre la que se calcula cada **Índice**.
_Avoid_: Hexágono, cuadrante, zona
_Code_: Cell

**Zona**:
Grupo de **Celdas** contiguas, que comparten un lado, y que caen en la misma **Franja** de un **Índice**; una Celda sola también es una zona, y las Celdas sin Franja no pertenecen a ninguna. Se deriva de los datos, nunca se dibuja a mano, y cada **Capa** tiene sus propias zonas.
_Avoid_: Barrio, cluster, región
_Code_: Zone

**Barrio**:
División territorial oficial o popular del **Núcleo urbano**; es referencia visual y nivel posible de **Precisión de ubicación**, nunca unidad de cálculo.
_Code_: neighborhood

**Radio censal**:
División del territorio con la que el INDEC cuenta las viviendas del censo 2022; dice en qué partes del **Núcleo urbano** vive gente. Se guarda entero todo radio que toca el núcleo, aunque una parte quede afuera.
_Avoid_: Tracto, sección
_Code_: CensusTract

**Celda no residencial**:
**Celda** donde casi no vive nadie, como las de las islas, los bañados y el campo: la parte que cae dentro del **Núcleo urbano** tiene menos viviendas por km² que un umbral configurable por núcleo, 10 en Gran Santa Fe, con las viviendas de cada **Radio censal** repartidas de forma pareja sobre su superficie. Se muestra, pero no lleva **Franja** en ninguna **Capa**, aunque tenga datos cerca, ni participa del **Índice de habitabilidad**; los **Hechos** que cayeron en ella cuentan igual para sus vecinas. Un parque, una laguna o una zona industrial dentro de un **Radio censal** poblado figura como residencial, porque el censo no dice en qué parte del radio están las viviendas.
_Code_: status `non_residential`; el umbral, `minDwellingsPerKm2`

**Celda con datos insuficientes**:
**Celda** cuyo vecindario no alcanza el mínimo de datos ponderados para una **Capa**; se muestra sin color en vez de asumirse segura o barata. En la de costo, el mínimo se compara con la suma del peso del anillo de cada **Aviso** cercano. En la de seguridad, el mínimo se compara con la suma de **Peso por antigüedad** × peso del anillo de cada **Hecho** cercano, sin la **Gravedad**; no lleva **Franja** ni **Suma ponderada**. En la de seguridad, el mapa distingue la que tiene adentro algún **Hecho** de los que cuentan para el índice.
_Code_: status `insufficient_data` (las que tienen **Franja**: `banded`); los **Hechos** de adentro, `ownIncidentCount`

## Índices

**Capa**:
Un **Índice** calculado sobre todas las **Celdas** de un **Núcleo urbano** y mostrado en el mapa. La de costo de vivienda se puede ver con todas las viviendas, solo con casas o solo con departamentos.
_Code_: Layer

**Índice de seguridad**:
Valor por **Celda** derivado de la cantidad y **Gravedad** de los **Hechos** cercanos, ponderados por **Peso por antigüedad**.
_Avoid_: Índice de delito, nivel de inseguridad
_Code_: security index (`computeSecurityIndex`, `securityIndex`)

**Suma ponderada**:
Valor absoluto de una **Celda** en el **Índice de seguridad**: la suma de lo que aporta cada **Hecho** cercano, que es su **Gravedad** × su **Peso por antigüedad** × el peso del anillo (1 en su propia Celda, menos en las vecinas). Más alta es peor, al revés que la **Franja**.
_Avoid_: Puntaje, valor de inseguridad
_Code_: weightedSum; el aporte de un Hecho, `contribution`

**Índice de costo de vivienda**:
Valor por **Celda**: mediana del precio pedido de venta por m² cubierto, en USD, de los **Avisos** activos cercanos, donde los de las vecinas valen menos. Se calcula con todas las viviendas, solo con casas y solo con departamentos, y no lleva **Peso por antigüedad**.
_Avoid_: Índice de precio
_Code_: housing cost index (`housingCost`); el valor, `medianUsdPerM2`; con qué viviendas, DwellingType (`all`, `house`, `apartment`)

**Índice de habitabilidad**:
Cruce del **Índice de seguridad** y el **Índice de costo de vivienda** de una misma **Celda**: menos hechos y precio más bajo es mejor. Solo entran las **Celdas** con **Franja** en los dos, y cada dato lleva un **Nivel**. La interfaz lo llama «Habitabilidad» y no califica lugares.
_Code_: habitability (`crossLayers`, HabitabilityCell)

**Puntaje**:
Número de 0 a 100 de una **Celda** en el **Índice de habitabilidad**: promedio, con el peso que elige quien mira, del lugar que ocupa en cada **Índice** entre las que tienen **Franja** en esa **Capa**. Más alto es menos **Hechos** y precio más bajo. Solo lo llevan las **Celdas** con los dos datos, y no cambia el **Nivel** ni los colores del mapa.
_Avoid_: Nota, calificación
_Code_: `habitabilityScore`; el peso del precio, `priceWeight` (el de los **Hechos** es lo que falta para 100)

**Nivel**:
Tercio de los valores de un **Índice** en el que cae una **Celda**, entre todas las que tienen **Franja** en esa **Capa**; existe solo en el **Índice de habitabilidad**. Va del 1, el de los valores más bajos (menos **Hechos** o precio más bajo), al 3, al revés que la **Franja**: a más **Franja**, igual o menos **Nivel**, aunque los cortes no coinciden. Dos **Celdas** con el mismo valor comparten el suyo.
_Avoid_: Franja (es otra división de los mismos valores)
_Code_: Level

**Franja**:
Rango de valores de un **Índice** que comparte un mismo color en el mapa; cuántas son y cómo se reparten las **Celdas** entre ellas se configura por núcleo y por **Capa**. En Gran Santa Fe son cinco: en seguridad, la 1 es el 10 % con la **Suma ponderada** más alta, la 2 el 15 % que sigue y las otras tres un 25 % cada una; en costo son quintiles. En seguridad van de la 1, la menos segura, a la más alta (la 5), la más segura; en costo, de la 1, la de precio más alto, a la 5, la de precio más bajo; dos **Celdas** con el mismo valor comparten siempre la suya. Las **Celdas no residenciales** y las que tienen datos insuficientes no llevan **Franja** ni cuentan para calcular los cortes, en ninguna **Capa**.
_Avoid_: Nivel, categoría, bucket
_Code_: Band

**Peso por antigüedad**:
Factor que reduce la influencia de un dato a medida que envejece, definido por una vida media y un corte máximo en la **Capa** de seguridad.
_Avoid_: Decay, ponderación temporal
_Code_: ageWeight; la vida media, `halfLifeMonths`; el corte, `cutoffMonths`

## Seguridad

**Fuente**:
Origen de **Publicaciones** que la plataforma monitorea: un diario, un portal, un dataset oficial o una cuenta de red social.
_Avoid_: Medio, origen; tampoco **Feed**, que es uno de sus canales
_Code_: Source

**Feed**:
Canal por el que se lee una **Fuente**: un RSS, un sitemap o un recorrido de notas por ID. Una Fuente tiene uno o más, y cada uno guarda su propia marca de "escaneado hasta" (`scannedUntil`), para que cada escaneo pida solo lo nuevo, y cuándo empezó el último escaneo que llegó al final (`lastScannedAt`): uno que falla, o que frena en su tope con más por leer, no la mueve.
_Code_: Feed

**Publicación**:
Ítem individual emitido por una **Fuente** (nota, post, registro), guardado crudo tal como se obtuvo, sea o no un delito; puede respaldar ninguno, uno o varios **Hechos**. Su clave es su URL canónica normalizada.
_Avoid_: Artículo, noticia, post
_Code_: Publication

**Carga histórica**:
Procesamiento, por única vez y con presupuesto propio, de las **Publicaciones** de los 24 meses anteriores al arranque; las posteriores se procesan a medida que llegan.
_Avoid_: Backfill (en prosa), migración
_Code_: backfill, HistoryWindow

**Hecho**:
Delito concreto ocurrido en un momento y lugar determinados, respaldado por una o más **Publicaciones**; es lo que cuenta para el **Índice de seguridad** y lo que se muestra como marcador. Un ataque es un solo **Hecho**, con todas sus víctimas: un muerto y un herido son un homicidio.
_Avoid_: Delito (para la instancia), incidente, evento, caso
_Code_: Incident

**Hecho pendiente de revisión**:
**Hecho** que no entra al índice ni al mapa hasta que se resuelva una duda: tipo `otro`, causa sin confirmar (por ejemplo, una muerte que podría ser un accidente), posible duplicado, ubicación no resuelta o fecha desconocida (la nota lo cuenta como algo pasado sin decir cuándo). Una **Publicación** posterior o una revisión humana lo confirma o lo descarta.
_Code_: status `pending_review`, ReviewReason (`other_type`, `unconfirmed_cause`, `possible_duplicate`, `unresolved_location`, `unknown_date`)

**Hecho descartado**:
**Hecho** que queda guardado pero nunca entra al índice ni al mapa: cae fuera de todo **Núcleo urbano** cargado, o una **Publicación** de seguimiento o una revisión humana lo desmintió (la muerte fue un accidente). Su **Publicación** queda guardada igual.
_Avoid_: Hecho borrado, hecho rechazado
_Code_: status `dismissed`, DismissalReason (`outside_urban_area`, `ruled_out`)

**Posible duplicado**:
Par de **Hechos** del mismo **Tipo de delito**, o de tipos que pueden ser el mismo caso, cercanos en lugar y fecha, que la deduplicación no pudo confirmar ni descartar como el mismo **Hecho**: quedan separados y pendientes de revisión, cada uno apuntando al otro. Cuando sí son el mismo, se fusionan y el **Hecho** acumula las **Publicaciones** de ambos.
_Code_: ReviewReason `possible_duplicate`, `possibleDuplicateOf`

**Hechos distintos**:
Par de **Hechos** que una persona separó al confirmar un **Posible duplicado**: no se vuelven a comparar ni a unir.
_Code_: `distinct_incident` (tabla), `markDistinct`

**Reproceso**:
Volver a ubicar y a comparar los **Hechos** ya guardados con las reglas vigentes, sin releer sus **Publicaciones** y sin deshacer lo que decidió una persona. Por defecto solo muestra qué cambiaría.
_Avoid_: Carga histórica (procesa **Publicaciones** viejas por primera vez)
_Code_: `reprocess`, reprocessIncidents

**Motivo de descarte**:
Razón por la que una **Publicación** no respalda ningún **Hecho**, de una lista cerrada de la taxonomía v1 (`docs/crime-type-taxonomy.md`).
_Code_: DiscardReason (`no_delito` → `not_crime`, `agregado` → `aggregate`, `estadistica` → `statistics`, `opinion` → `opinion`, `sin_hecho_ubicable` → `no_locatable_incident`, `accidente_vial` → `road_accident`, `excluido_taxonomia` → `excluded_by_taxonomy`, `otro` → `other`)

**Precisión de ubicación**:
Nivel de detalle con que se conoce el lugar de un **Hecho**: dirección, intersección, calle o **Barrio**. Se registra dos veces: la que da la **Publicación** y la que alcanzó el geocodificador, que puede ser menor; el mapa usa la segunda. Si la nota da una dirección o una intersección y solo se encontró la calle, el **Hecho** no cuenta para el **Índice de seguridad**, porque su punto puede estar lejos del lugar.
_Code_: LocationPrecision (`address`, `intersection`, `street`, `neighborhood`, `none`); `locationPrecision` y `geocodedPrecision`

**Localidad**:
Ciudad o pueblo donde ocurrió un **Hecho**, según lo nombra la **Publicación**; si ninguna lo nombra, queda sin dato. Orienta al geocodificador y dice qué **Hechos** pueden ser el mismo, para lo que cada ciudad incluye sus distritos y barrios (Colastiné es parte de Santa Fe; Santo Tomé no). Decide la pertenencia al **Núcleo urbano** solo de un **Hecho** que no se pudo ubicar y nombra, sin dudas, una localidad de afuera.
_Avoid_: Ciudad, municipio
_Code_: locality (en la exportación), `localityHint` (en el **Hecho** guardado)

**Ciudad del núcleo**:
Cada una de las ciudades que forman un **Núcleo urbano**, con los distritos y barrios que las **Publicaciones** nombran en su lugar. Dos **Localidades** de la misma ciudad del núcleo pueden ser el mismo lugar.
_Code_: City

**Vehículo robado**:
Auto o moto que se llevaron en un **Hecho** de tipo `robo_vehiculo`; si ninguna **Publicación** lo dice, queda sin dato.
_Code_: Vehicle (`auto` → `car`, `moto` → `motorcycle`)

**Tipo de delito**:
Categoría de una taxonomía cerrada, inspirada en la del SNIC, a la que pertenece cada **Hecho**.
_Avoid_: Categoría, clase de delito
_Code_: CrimeType

**Gravedad**:
Peso numérico, público y versionado, asignado a cada **Tipo de delito**.
_Avoid_: Severidad, peso del delito
_Code_: severity

## Vivienda

**Aviso**:
Publicación de un inmueble en venta en un portal inmobiliario, con su precio pedido. La plataforma no los publica: solo muestra cuántos respaldan cada mediana. Uno repetido cuenta una sola vez.
_Avoid_: Listing, publicación inmobiliaria
_Code_: listing (`listingCount`)
