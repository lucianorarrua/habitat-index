# Calibración de la deduplicación

Dos **Hechos** del mismo **Tipo de delito** son candidatos a ser el mismo cuando están a menos de **X = 1000 m** y sus fechas difieren en **N = 3 días** o menos. Entre los candidatos, los que están a menos de **150 m**, el mismo día exacto y ambos ubicados en una dirección o una intersección se fusionan sin consultar al modelo; el resto lo decide un LLM y, si duda aun después de leer las notas (ver "Los pares en duda"), quedan separados y pendientes como posible duplicado. Los valores viven en `apps/pipeline/src/incidents/domain/placement.ts`.

## Hechos sin fecha conocida

Un **Hecho** que la nota recuerda como pasado sin decir cuándo (`unknown_date`) guarda como provisoria la fecha de la **Publicación**. El crimen ocurrió bastante antes: a uno del último mes, más o menos, el extractor le pone una fecha aproximada, no desconocida. Primero se compara como los demás, a **N = 3 días** o menos de la nota. Si no coincide con ninguno, se lo busca **sin límite hacia atrás** entre los del mismo **Tipo de delito** ocurridos **30 días** o más antes de la nota (`UNDATED_PAST_DAYS`), y entre los otros sin fecha conocida:

- a menos de **X = 1000 m**; o
- cuando la distancia no dice nada (alguno está ubicado solo en la calle, las dos notas nombran el barrio en el que se ubicó a uno, o alguno no tiene ubicación), si las notas no nombran localidades distintas y nombran una calle, un barrio o un lugar en común.

Al revés también: un **Hecho** con fecha busca a los de fecha desconocida cuya nota es de 30 días después o más, y absorbe a todos los que el modelo reconozca. Después de cada unión la búsqueda sigue desde el **Hecho** que quedó, así que el orden de llegada casi nunca cambia qué se une ni con qué fecha queda. Las excepciones son el tope y los casos que figuran en los límites de abajo.

Cada **Hecho** hace a lo sumo **3** consultas de esta búsqueda (`RECALL_CANDIDATES`), para que el costo no crezca con la historia: primero los que están a menos de 150 m, ambos en una dirección o una intersección, después los que nombran un lugar en común y después los más cercanos. Decide siempre el LLM, que en esta búsqueda lee desde el principio el comienzo de una nota de cada **Hecho** (ver "Muestra con el comienzo de cada nota"), y solo "el mismo" une, y queda la fecha conocida. Un par que ya se consultó en la búsqueda común no se vuelve a consultar acá. Una duda no marca posible duplicado, para no sacar del mapa un **Hecho** confirmado.

Los 30 días evitan unir dos crímenes distintos del mismo lugar cuando una nota cuenta uno reciente y recuerda otro viejo ("esta semana le robaron tres veces; años atrás ya le habían robado"). Si se unen dos **Hechos** sin fecha, queda como provisoria la de la nota más vieja, para que un crimen cercano a ella tampoco entre después a través de la otra. No lo evita si el crimen se une a la otra nota antes de que llegue la más vieja (ver los límites).

### Prueba con casos reales

El 2026-12-24, sobre una copia de la base local (540 **Hechos**, 30 pendientes por fecha desconocida), se consultaron 22 pares a `claude-code/claude-sonnet-5-6@dedup-v5`, antes de que existiera el mínimo de 30 días. Tres eran controles que la búsqueda no compara porque salen de una misma nota. No se volvieron a ubicar los **Hechos**.

| Respuesta | Pares | Qué eran, leyendo las notas completas |
|---|---|---|
| el mismo | 8 | **7 correctos y 1 equivocado**: unió el robo a una heladería de "años atrás" con uno de esa misma semana, en la misma dirección |
| distintos | 12 | ninguno se unió; incluye dos robos en una misma cochera y daños de distintos años a las mismas letras corpóreas |
| duda | 2 | quedaron separados, sin sacar a nadie del mapa |

El juez se equivocó porque solo veía título, tipo, fecha y lugar, y el título ("Robo anterior de caños...") servía para los dos. Por eso se agregaron los 30 días: ese par ya no se le pregunta. Uno parecido con más días de diferencia sí, así que después se sumaron las notas a lo que ve en esta búsqueda. Con esa regla, `reprocess` une 7 pares, todos correctos según las notas:

- un homicidio de 2020 y otro de 2022, recordados por sus juicios;
- un geriátrico clandestino, un robo de fentanilo y daños en una plaza, con entre 56 días y 15 meses entre el **Hecho** y la nota;
- dos pares de notas sin fecha: una usurpación y unos puntos de venta de drogas. En el de la usurpación el juez dudó en una corrida y dijo "el mismo" en otra: la misma pregunta puede tener otra respuesta.

Una segunda corrida no encontró nada más. Es una muestra chica, de una base con poca historia: conviene repetirla después de la **Carga histórica**.

### Límites conocidos

- Un **Hecho** sin fecha ni ubicación cuya nota no nombra ningún lugar en común con la otra no se compara fuera de los **N = 3 días**. Puede unirse a través de otra nota de esos días que sí tenga lugar, pero solo si llega antes que ella.
- Un **Hecho** con fecha de entre 4 y 29 días antes de la nota no se compara, aunque sea el mismo. Tampoco uno de los **N = 3 días** cercanos que no sea candidato por las reglas comunes: los puntos de venta de drogas de Pompeya quedan separados del mismo **Hecho** cargado con la fecha del derribo.
- El orden de llegada cambia el resultado en estos casos:
  - **Una cadena con la regla de los 30 días.** Un crimen del 2026-11-17 y dos notas sin fecha, del 2026-12-01 y del 2027-02-01. Si las notas se unen primero, el crimen queda aparte, porque está a 14 días de la más vieja. Si la nota de febrero llega cuando está el crimen y todavía no la de diciembre, se une al crimen, y la de diciembre queda pendiente. Para que pase, el juez tiene que equivocarse o contradecirse, o el extractor haber dejado sin fecha un crimen del último mes.
  - **Un barrio que se pierde al unir.** Si un **Hecho** ubicado solo en el barrio se une con uno que tiene la dirección exacta, queda el lugar del segundo y se descarta el texto del primero, con el barrio. Una nota posterior sin ubicación que nombra ese barrio ya no lo encuentra; si llega antes de esa unión, sí.
  - **Un Hecho descartado porque no fue un delito** (`ruled_out`). Si el descarte llega primero, la nota sin fecha queda pendiente, porque no se compara con descartados. Si llega después, la nota queda descartada con él.
- Dentro de los **N = 3 días** sí se compara con las reglas comunes, así que ahí el juez todavía puede confundir un crimen viejo con uno de esos días.
- Solo se busca entre los del mismo **Tipo de delito**, no entre tipos que pueden ser el mismo caso.
- Si hay más de 3 candidatos y el correcto no está entre los primeros, queda pendiente para una revisión humana.

## El mismo hecho contado de otra manera

Si un **Hecho** no coincide con ninguno por tipo y distancia, se lo compara con hasta **3** confirmados de fechas que difieren en **N = 3 días** o menos (primero los que nombran una calle o un barrio en común, y después los más cercanos) en tres casos que aparecieron con notas reales el 2026-12-24:

- **Tipos que pueden ser el mismo caso**, a menos de **X**, aunque las notas nombren localidades distintas: un herido de bala que después muere, o un robo del que solo una nota menciona el arma. Los grupos están en `SAME_CRIME_TYPES`.
- **Ubicado solo en la calle**: el punto puede caer en cualquier parte de la calle, a kilómetros, así que la distancia no dice nada. Se comparan si las notas no nombran localidades distintas y, a más de **X**, solo si además nombran una calle o un barrio en común.
- **Ubicado solo en el barrio**: igual que con la calle, si las notas nombran un lugar en común la distancia no descarta el par ni se le dice al modelo. "Barrio Favaloro, Colastiné" quedó a 11 km de "Favaloro, Colastiné Norte". Si no nombran nada en común, se comparan solo a menos de **X**.

Para saber si dos notas nombran un lugar en común no cuentan las palabras genéricas ("vía pública", "galpón", "obra en construcción": `COMMON_PLACE_WORDS`). Si además nombran barrios distintos, una sola palabra en común tampoco alcanza.

Los dos tienen que estar confirmados. Por eso la corrida diaria no compara dos **Hechos** lejanos ubicados a nivel de barrio si alguno está pendiente de revisión. `reprocess` sí los compara cuando lo pendiente es solo un posible duplicado, porque reabre esa duda antes de comparar. Es una diferencia conocida y aceptada: un par así puede seguir separado hasta el próximo `reprocess`.

Al unir dos **Hechos** queda la ubicación más precisa y, si empatan, la del más viejo. La excepción es la que puso una persona (`resolve <id> locate`): gana siempre, aunque la otra sea más precisa. Si las dos las puso una persona, vale la regla general.

Decide siempre el LLM y solo "el mismo" fusiona: queda el **Tipo de delito** más grave, con el título que lo cuenta. Si el modelo duda, falla o no queda presupuesto, los dos quedan pendientes como posible duplicado, igual que con los del mismo tipo. La excepción es cuando ninguna distancia respalda la duda (alguno está ubicado solo en la calle, o en un barrio que las dos notas nombran, o están a más de **X**): los dos siguen confirmados. Vale solo para esta comparación: dos del mismo tipo a menos de **X** ya se compararon antes, por tipo y distancia, y ahí la duda los deja pendientes aunque alguno esté ubicado solo en la calle, salvo que el punto sea el de un barrio que las dos notas nombran.

En ningún caso una duda corta la búsqueda: si otro **Hecho** es el mismo según el modelo, se une a ese.

### Un Hecho que cambia se vuelve a comparar

Cuando una unión le cambia al **Hecho** el tipo, el lugar, la fecha o el estado, se lo compara de nuevo con los demás, en la misma corrida, hasta que ninguna unión lo cambie. Una duda que aparece recién ahí no saca a ninguno del mapa. Si la duda ya estaba, vale la última respuesta: si ahora el juez dice "distintos", los dos quedan en el mapa.

Si se unen dos **Hechos** que eran posible duplicado uno del otro, la duda queda resuelta: el que queda se confirma, salvo que siga pendiente por otro motivo que ninguno de los dos resuelve. Por ejemplo, si uno era una muerte con causa sin confirmar y el otro un homicidio que solo estaba pendiente por esa duda, el que queda se confirma.

Si el **Hecho** absorbido estaba en duda con un tercero, ese tercero sigue pendiente, ahora como posible duplicado del que queda. El que queda depende de cómo estaba:

- si estaba confirmado, sigue en el mapa y la duda la conserva solo el tercero;
- si estaba en duda con el absorbido, o si toma de él la fecha o la ubicación que no tenía, o la confirmación de la causa, también toma su duda, y los dos quedan pendientes;
- si ya estaba en duda con otro, conserva la suya;
- si estaba pendiente por otra cosa que el absorbido no resuelve, sigue como estaba.

Estar en duda con un tercero no impide confirmar la causa de una muerte: si uno de los dos es un homicidio seguro, el que queda ya no está pendiente por la causa, solo por esa duda si la tiene.

El próximo `reprocess` vuelve a comparar al tercero. Cuando la unión la hace una persona (`resolve <id> merge`), el que queda no toma esa duda, y el tercero que estaba en duda con el absorbido queda pendiente para que lo revise una persona, sin apuntar a ninguno.

Antes no se hacía (#75), y por eso quedaron separados en la **Carga histórica** tres pares que el juez reconoce: `a4ee70c2` con `f7311516` y con `0c27ed40` (la barbería de Espora al 3200), y `512de94e` / `4a4a020a` (San Lorenzo, 2026-05-31). En la barbería, dos notas contaron un herido y el juez dudó. Después llegó la nota de la muerte, que se unió a uno de los dos y lo convirtió en homicidio, pero nadie volvió a comparar ese homicidio con el otro herido. En San Lorenzo, tres notas del 31 de mayo contaron un herido y quedaron en dos **Hechos**: dos notas en uno y la tercera en el otro. El 14 de junio salieron dos notas de la muerte, a las 15:15 y a las 15:49, y cada una está en un **Hecho** distinto. Eso es compatible con que los dos hayan pasado a homicidio por separado, sin que nadie los volviera a comparar, pero no lo prueba: el orden de las uniones no quedó guardado.

En `duplicate_verdict` no hay ninguna respuesta para esos tres pares con los datos que tienen hoy: nunca se preguntó.

Queda un límite: si una nota nueva es la misma que dos **Hechos** ya separados, pero no le cambia nada al primero al que se une, no se la compara con el otro.

### Los pares en duda

El juez contesta primero sin ver las notas (`dedup-v5`). Si duda, y los dos **Hechos** tienen lugar y fecha conocida y ninguno está descartado, se le vuelve a preguntar con el comienzo de una nota de cada uno (`dedup-v8`). Vale la segunda respuesta: "el mismo" une, "distintos" cierra la duda y los dos quedan en el mapa, y si vuelve a dudar todo sigue como se describe arriba. Si no hubo respuesta o no alcanza el presupuesto, no se pregunta otra vez.

No se le muestran las notas desde el principio porque así unió dos robos distintos al mismo club (ver "Muestra con el comienzo de cada nota"). Sin las notas contesta "distintos" sobre ese par, así que la segunda pregunta nunca se hace.

Es menos de lo que pedía #75, que proponía mostrar las notas también cuando no hay una distancia útil. Es a propósito: sin distancia y sin duda, sería mostrarlas desde el principio, que es lo que unió mal ese par. Y si alguno no tiene lugar, una duda no saca a ninguno del mapa, así que no se vuelve a preguntar.

### Dos Hechos de una misma nota

Una **Publicación** no cuenta dos veces el mismo **Hecho**, y por eso ninguna búsqueda compara dos que comparten una. La excepción es un ataque contado por víctima: un muerto y un herido del mismo ataque son un solo `homicidio` (`docs/crime-type-taxonomy.md`). Se comparan solo si los dos están confirmados y ubicados, uno es un homicidio, el otro es de un tipo que puede ser el mismo caso, los separa **1 día** o menos (`SAME_ATTACK_DAYS`) y están cerca, con la misma regla que los de tipos distintos. Es la última comparación, tiene un tope de 3 preguntas y siempre se hacen con las notas: de cada **Hecho** se muestra, si hay, una que el otro no comparta. Solo "el mismo" tiene efecto.

El límite es de 1 día porque las notas no siempre coinciden en el día de un ataque ocurrido de noche: una lo pone en la fecha en que empezó la noche y otra en la siguiente.

Queda un límite: si en el ataque no murió nadie, sus **Hechos** no se comparan. Dos heridos de un mismo ataque que la nota cuenta por separado pueden quedar como dos **Hechos**, aunque la taxonomía diga que es uno solo.

### Muestra con el modelo real

El 2026-12-24 se probaron 16 pares con `claude-code:claude-sonnet-5-6` y el prompt `dedup-v4`, una consulta por par. El prompt actual de esas comparaciones es `dedup-v5`, que solo agrega cómo leer una fecha desconocida y no se volvió a probar con estos pares. **Es una muestra chica, no una calibración**: sirve para ver si el modelo une lo que no debe, no para estimar cuántas veces se equivoca.

- **7 pares del mismo hecho**: los dos casos reales del 2026-12-24 (la esquina de barrio Chalet y los heridos de Colastiné Norte), los 4 pares de tipos distintos de `dup-07` y `gs-0012` / `gs-0145` (`dup-43`, con la etiqueta corregida después: ver "Muestra con el comienzo de cada nota").
- **9 pares de hechos distintos** del conjunto de evaluación, de tipos que pueden ser el mismo caso, confirmados, del núcleo y con 3 días o menos de diferencia, con los títulos y lugares de las etiquetas y ubicados con los geocodificadores reales. Solo 1 pasa los filtros, así que de estos el pipeline solo consultaría ese. Los otros 8 no los pasan: se eligieron a mano entre los más cercanos en lugar y fecha, y 4 de ellos comparan los mismos dos hechos de barrio Guadalupe (un doble homicidio y un motociclista baleado un día después).

| Par | Distancia | Esperado | Respuesta |
|---|---|---|---|
| Barrio Chalet: "esquina de calles Lamadrid y Jujuy" / "Lamadrid y Jujuy" | sin dato (calle) | el mismo | el mismo |
| Colastiné Norte: heridos / homicidio | 0 m | el mismo | el mismo |
| `gs-0010` / `gs-0068` (`dup-07`) | 0 m | el mismo | el mismo |
| `gs-0010` / `gs-0237` (`dup-07`) | 0 m | el mismo | el mismo |
| `gs-0068` / `gs-0306` (`dup-07`) | 0 m | el mismo | el mismo |
| `gs-0237` / `gs-0306` (`dup-07`) | 0 m | el mismo | el mismo |
| `gs-0012` / `gs-0145` (`dup-43`, pasa los filtros) | sin dato (calle) | el mismo | duda |
| `gs-0202` / `gs-0285` (pasa los filtros) | 347 m | distintos | distintos |
| `gs-0213` / `gs-0255` | 1133 m | distintos | distintos |
| `gs-0197` / `gs-0255` | 1180 m | distintos | distintos |
| `gs-0255` / `gs-0262` | 1188 m | distintos | distintos |
| `gs-0049` / `gs-0173` | 1475 m | distintos | distintos |
| `gs-0053` / `gs-0197` | 1787 m | distintos | distintos |
| `gs-0001` / `gs-0302` | 2501 m | distintos | distintos |
| `gs-0149` / `gs-0255` | sin dato (calle) | distintos | distintos |
| `gs-0142` / `gs-0201` | sin dato (calle) | distintos | distintos |

Reconoció 6 de los 7 pares del mismo hecho, dudó en el otro y no unió ninguno distinto. La duda es sobre un par con un **Hecho** ubicado solo en la calle, así que los dos seguirían confirmados, pero separados.

### Muestra de las comparaciones sin distancia

Antes de activar las comparaciones por barrio y las de un **Hecho** sin ubicación con los ya ubicados, el 2026-12-24 se le preguntó a `claude-code:claude-sonnet-5-6` (prompt `dedup-v5`) por 40 pares reales, una consulta por par. Salen de un ensayo de `reprocess` sobre una copia de la base de desarrollo: son los pares que se comparan sin decirle la distancia al modelo y en los que alguno está ubicado solo en el barrio o sin ubicar. De 45 se dejaron afuera 5 distintos, casi repetidos de otros de la lista. Cada par se etiquetó a mano leyendo las notas.

**De 21 pares distintos no unió ninguno.** De 18 del mismo hecho unió 10, dudó en 7 y separó 1. Del par restante las notas no alcanzan para saberlo, y el modelo dudó.

Por eso las comparaciones quedan activadas para ese juez, y solo para ese (ver "Jueces medidos"), y la pregunta sigue llevando solo título, tipo, fecha y lugar. Agregar las notas recupera las 7 dudas, pero une un par distinto (ver "Muestra con el comienzo de cada nota"). Desde #75 se agregan solo cuando el juez duda.

| Par | Esperado | Respuesta |
|---|---|---|
| Daños a las letras corpóreas en enero de 2022 (2026-11-26) / Daños a golpes y con aerosol en una letra del cartel de Santa Fe en 2022 (2026-11-26) | el mismo | duda |
| Derriban inmuebles vinculados a la venta de drogas en barrio Pompeya (2026-11-26) / Derriban búnkeres de venta de drogas en barrio Pompeya (2026-11-26) | el mismo | duda |
| Traslado de una niña a Venezuela sin autorización del padre (2026-11-26) / Abandono de personas mayores en un geriátrico clandestino (2026-11-26) | distintos | distintos |
| Robo en una asociación que atiende a personas con discapacidad en Colastiné Norte (2026-11-28) / Robo de cables de iluminación en un club de Colastiné Norte (2026-11-25) | distintos | distintos |
| Robo en una asociación que atiende a personas con discapacidad en Colastiné Norte (2026-11-28) / Segundo robo de cables de iluminación en un club de Colastiné Norte (2026-11-28) | distintos | distintos |
| Robo de moto con golpes y disparos en la Costanera (2026-11-28) / Asalto armado en la Costanera con robo de una moto (2026-11-28) | el mismo | el mismo |
| Asalto armado con golpes y un disparo para robar una moto (2026-11-28) / Asalto armado en la Costanera con robo de una moto (2026-11-28) | el mismo | el mismo |
| Robo de cables de iluminación en un club de Colastiné Norte (2026-11-25) / Robo de cables en la cancha de un club de Colastiné Norte (2026-11-25) | el mismo | el mismo |
| Robo en una asociación que atiende a personas con discapacidad en Colastiné Norte (2026-11-28) / Robo de cables en la cancha de un club de Colastiné Norte (2026-11-25) | distintos | distintos |
| Segundo robo de cables de iluminación en un club de Colastiné Norte (2026-11-28) / Robo de cables en la cancha de un club de Colastiné Norte (2026-11-25) | distintos | duda |
| Robo de cables de iluminación en un club de Colastiné Norte (2026-11-25) / Segundo robo de cables en un club de Colastiné Norte (2026-11-28) | distintos | distintos |
| Robo en una asociación que atiende a personas con discapacidad en Colastiné Norte (2026-11-28) / Segundo robo de cables en un club de Colastiné Norte (2026-11-28) | distintos | distintos |
| Segundo robo de cables de iluminación en un club de Colastiné Norte (2026-11-28) / Segundo robo de cables en un club de Colastiné Norte (2026-11-28) | el mismo | el mismo |
| Homicidio en ocasión de robo en una agencia de turismo de la Galería Rivadavia (2020-02-11) / Asesinato de un empresario durante un asalto a una agencia de turismo (2020-02-11) | el mismo | el mismo |
| Homicidio de un empresario en una agencia de viajes del microcentro (2026-12-01) / Homicidio en la zona del Triángulo (2026-12-01) | distintos | distintos |
| Homicidio de un empresario en una agencia de viajes del microcentro (2026-12-01) / Homicidio en el sector de Güemes y Dorrego (2026-12-01) | distintos | distintos |
| Robo en banda de una motocicleta (2026-11-28) / Robo de una moto en un edificio de Villa Hipódromo (2026-12-01) | distintos | duda |
| Robo en banda de una motocicleta (2026-11-28) / Robo de una moto estacionada en la vereda en barrio El Triángulo (2026-12-01) | distintos | duda |
| Adolescente herido de bala en una plaza (2026-12-02) / Joven herido de bala en calle Arenales (2026-12-02) | el mismo | duda |
| Robo y daños en equipos de aire acondicionado del patio de la Imprenta Oficial (2026-11-18) / Roban elementos de equipos de climatización en el patio de la Imprenta Oficial (2026-11-15) | el mismo | el mismo |
| Arrebato de un celular a una joven en la vía pública (2026-12-02) / Roban caños de cobre de los aires acondicionados de la Imprenta Oficial (2026-11-30) | distintos | distintos |
| Roban caños de cobre de equipos de aire acondicionado en la Imprenta Oficial (2026-12-02) / Roban caños de cobre de los aires acondicionados de la Imprenta Oficial (2026-11-30) | el mismo | el mismo |
| Intento de robo en una vivienda de barrio Ciudadela (2026-12-06) / Intento de robo armado a una fábrica con un falso allanamiento (2026-12-07) | distintos | distintos |
| Intento de robo armado a una fábrica con un falso allanamiento (2026-12-07) / Intento de robo de ladrillos en una obra en construcción (2026-12-09) | distintos | distintos |
| Joven herido a balazos en barrio San Lorenzo (2026-12-10) / Amenazas y disparos con armas de fuego en la zona de barrio San Lorenzo (2026-12-10) | sin dato | duda |
| Disparos contra el frente de una vivienda tras una discusión (2026-12-11) / Amenazas y disparos con armas de fuego en la zona de barrio San Lorenzo (2026-12-10) | distintos | duda |
| Disparos contra el frente de una vivienda tras una discusión (2026-12-11) / Amenazas y disparos con armas de fuego en la zona de barrio San Lorenzo (2026-12-10) | distintos | duda |
| Robo de una bicicleta apoyada contra un local comercial (2026-12-13) / Robo de una bicicleta apoyada en la pared de un comercio en el centro (2026-12-13) | el mismo | duda |
| Homicidio de un adolescente en Santa Fe (2025-12-18) / Homicidio de un adolescente hallado en un galpón abandonado de barrio Chalet (2025-12-18) | el mismo | duda |
| Dos personas heridas de bala en el bañado de Colastiné Norte (2026-12-19) / Homicidio a tiros en una vivienda de Colastiné Norte (2026-12-19) | el mismo | duda |
| Dos personas heridas de bala en el bañado de Colastiné Norte (2026-12-19) / Dos personas baleadas en una vivienda de barrio Favaloro, en Colastiné (2026-12-19) | el mismo | duda |
| Homicidio a tiros en una vivienda de Colastiné Norte (2026-12-19) / Dos personas baleadas en una vivienda de barrio Favaloro, en Colastiné (2026-12-19) | el mismo | el mismo |
| Homicidio a tiros en una vivienda de Colastiné Norte (2026-12-19) / Homicidio a tiros en una vivienda del barrio Favaloro de Colastiné (2026-12-18) | el mismo | el mismo |
| Dos personas baleadas en una vivienda de barrio Favaloro, en Colastiné (2026-12-19) / Homicidio a tiros en una vivienda del barrio Favaloro de Colastiné (2026-12-18) | el mismo | el mismo |
| Dos personas heridas de bala en el bañado de Colastiné Norte (2026-12-19) / Homicidio a tiros en una vivienda del barrio Favaloro de Colastiné (2026-12-18) | el mismo | distintos |
| Dos personas baleadas en una vivienda de barrio Favaloro, en Colastiné (2026-12-19) / Joven herido de bala en la vía muerta de Colastiné (2026-12-21) | distintos | distintos |
| Homicidio a tiros en una vivienda de Colastiné Norte (2026-12-19) / Joven herido de bala en la vía muerta de Colastiné (2026-12-21) | distintos | distintos |
| Dos personas heridas de bala en el bañado de Colastiné Norte (2026-12-19) / Joven herido de bala en la vía muerta de Colastiné (2026-12-21) | distintos | duda |
| Intento de robo de un vacuno en la zona de la Costa (2026-12-21) / Intento de robo en una vivienda de calle Gaboto (2026-12-23) | distintos | distintos |
| Hurto de productos en un bazar (2026-12-21) / Hurto de un árbol de Navidad en el hall de un edificio (2026-12-23) | distintos | distintos |

Límites: es una muestra chica, de un solo mes y con Sonnet. No dice qué haría otro modelo. El juez por defecto (`anthropic:claude-haiku-5-5`) no se pudo medir, porque la licencia de Claude Code no lo ofrece y no había clave de API: **antes de habilitarle estas comparaciones, a él o a cualquier otro juez, hay que repetir la muestra**. Photon no respondía durante el ensayo, así que los **Hechos** que dependen de él conservaron la ubicación que ya tenían. Los pares equivalentes del conjunto de evaluación tampoco se pudieron medir por eso; se hace con `calibrate-dedup --judge`.

### Muestra con el comienzo de cada nota

El 2026-12-24 el juez tenía dos prompts; el tercero, `dedup-v8`, se explica en "Los pares en duda". El de siempre (`dedup-v5`) ve título, tipo, fecha y lugar. El de la búsqueda de **Hechos** sin fecha conocida (`dedup-v7`) ve además, de cada **Hecho**, el comienzo de una nota: la primera publicada, hasta 6000 caracteres (`EXCERPT_CHARS`), que alcanzan para la nota entera en 9 de cada 10. Si no hay texto, el prompt lo dice. El texto va marcado como cita, para que nada escrito en una nota pase por una instrucción. Cada prompt guarda sus respuestas aparte.

El 2026-12-24 se probó con `claude-code:claude-sonnet-5-6` darle las notas en todas las comparaciones, con 76 pares y una consulta por par:

- los 16 de "Muestra con el modelo real";
- los 40 de "Muestra de las comparaciones sin distancia";
- 20 con algún **Hecho** sin fecha, tomados de las respuestas de `dedup-v5` que habían quedado guardadas ese día, sin repetir los de la muestra anterior. No son los 22 de "Prueba con casos reales": 15 están en esa prueba y 5, todos distintos, son de otras corridas. De los 22 quedaron afuera los 3 controles de una misma nota y otros 4, que no se probaron con las notas: 3 distintos y uno igual, el de los puntos de venta de drogas sin fecha. En el de la usurpación, la respuesta sin las notas es la de la corrida que dijo "el mismo", no la duda de esa tabla.

La primera corrida (`dedup-v6`) unió un par distinto cuyas notas contaban los mismos dos robos. Se le aclaró al prompt que primero resuelva cuál de los crímenes de su nota es cada **Hecho** (`dedup-v7`) y se corrió una segunda y última vez. **Lo volvió a unir.**

| El mismo / duda / distintos | Sin las notas (`dedup-v4` y `v5`) | `dedup-v6` | `dedup-v7` |
|---|---|---|---|
| 42 pares distintos | **1** / 6 / 35 | **1** / 0 / 41 | **1** / 1 / 40 |
| 33 pares del mismo hecho | 23 / 9 / 1 | 33 / 0 / 0 | 33 / 0 / 0 |
| 1 par que las notas no aclaran | 0 / 1 / 0 | 0 / 1 / 0 | 0 / 1 / 0 |
| De ellos, con algún **Hecho** sin fecha: 15 distintos | **1** / 0 / 14 | 0 / 0 / 15 | 0 / 1 / 14 |
| De ellos, con algún **Hecho** sin fecha: 10 iguales | 7 / 3 / 0 | 10 / 0 / 0 | 10 / 0 / 0 |

- **El par que unió mal con las notas**: "Robo de cables de iluminación en un club de Colastiné Norte" (2026-11-25) y "Segundo robo de cables en un club de Colastiné Norte" (2026-11-28). Las dos notas cuentan los dos robos y se parecen mucho. Sin las notas respondía "distintos". Los dos tienen fecha y están a 3 días, así que esa pregunta la hace la búsqueda común.
- **Por eso las notas se usan desde el principio solo en la búsqueda de Hechos sin fecha**, donde no unió ningún par distinto. El resto sigue con `dedup-v5`, que las lee recién si duda (#75).
- **Una etiqueta corregida**: cuando se hizo la muestra, `gs-0012` / `gs-0145` figuraba como distinto en el conjunto de evaluación, pero las dos notas cuentan el mismo asalto del 28 de septiembre en barrio Yapeyú. Se vio después de que el juez lo uniera, y acá ya se contaba como igual. La etiqueta se corrigió el 2026-12-26 (`dup-43`, #22), así que la tabla no cambia. Con la etiqueta vieja serían 43 distintos (sin las notas 1 / 7 / 35, `dedup-v6` 2 / 0 / 41, `dedup-v7` 2 / 1 / 40) y 32 iguales (23 / 8 / 1, y 32 / 0 / 0 con los dos). No es de los que tienen un **Hecho** sin fecha.

La evidencia es chica:

- Entre los 15 distintos con algún **Hecho** sin fecha, el único difícil es el de la heladería, que dio "distintos" con `dedup-v6` y duda con `dedup-v7`. Hoy ni siquiera se consulta, por los 30 días.
- De esos 25 pares, con las reglas actuales solo 7 llegan a la búsqueda que lee las notas: 6 iguales y 1 distinto, todos bien respondidos. A los demás les pregunta la búsqueda común con `dedup-v5`, si están a 3 días o menos, o no los compara ninguna. También llega a esa búsqueda el par de los puntos de venta de drogas, que no se probó con las notas.
- Son los mismos pares con los que se decidieron las reglas, y el prompt se corrigió después de ver la primera corrida.
- En los **Hechos** que ya se habían unido no quedó guardado de qué nota salió cada uno: se usó la nota cuyas palabras repite su lugar guardado.

### Muestra de los pares en duda y los de una misma nota

`dedup-v8` es `dedup-v7` más dos aclaraciones: qué es un solo ataque, y en qué detalles suelen diferir dos notas del mismo crimen. El 2026-12-30 se probó con `claude-code:claude-sonnet-5-6` sobre 60 pares de la base real, una consulta por par. Las etiquetas se pusieron antes de preguntar, leyendo el comienzo de las notas y más cuando no alcanzaba:

- 31 pares al azar de los 452 en duda que se le volverían a preguntar. El segundo sorteo dejó afuera los de venta de drogas y los del mismo día a menos de 400 m, para sumar distintos. Del total sorteado quedaron afuera 9 que las notas no aclaran, y no se preguntaron 14 iguales, para gastar menos;
- los 23 pares de una misma nota que hoy cumplen la regla: son todos, no una muestra;
- 5 de la tabla de #75, los que estaban en duda y no comparten nota;
- 1 de control: los dos robos al club de Colastiné Norte, el par que unió mal `dedup-v7`.

| El mismo / duda / distintos | Distintos | Del mismo hecho |
|---|---|---|
| En duda | 0 / 2 / 13 | 16 / 0 / 0 |
| De una misma nota | 0 / 0 / 18 | 5 / 0 / 0 |
| De la tabla de #75 | | 5 / 0 / 0 |
| Control | 0 / 1 / 0 | |
| **Total** | **0 / 3 / 31** | **26 / 0 / 0** |

**De 34 pares distintos no unió ninguno, y reconoció los 26 del mismo hecho.** El prompt no se tocó después de ver las respuestas.

**Dos etiquetas se corrigieron después de ver las respuestas.** Figuraban como distintos, el juez dijo "el mismo" y al leer las notas completas tenía razón. Con las etiquetas originales serían 2 uniones equivocadas de 36:

- `07881cd2` / `30aa0aa1`, el robo a una vecinal: una nota la llama "Roque Sáenz Peña" y la otra "de barrio Alfonso", en la esquina de Roque Sáenz Peña. Las dos citan a la misma presidenta y casi la misma lista de cosas robadas. En contra, las fechas no cierran: la primera nota, del viernes 9 de enero, ya cuenta el robo, y la segunda, del miércoles 14, dice que lo descubrieron al llegar "el sábado". Es el mejor argumento para que fueran dos robos. Se dejó como el mismo porque pesan más las otras coincidencias.
- `41bece1f` / `d45728cc`, un robo en Colastiné Norte: el segundo **Hecho** no es el intento de robo que cuenta su nota, que tiene el suyo, sino el "robo en otra vivienda" de ese fin de semana que recuerda al final.

Límites: es una muestra chica, con un solo modelo y una consulta por par, y quien escribió el prompt también puso las etiquetas. Además quedaron afuera los 9 pares que las notas no aclaran, que son justo donde es más probable que el juez se equivoque: esta muestra no dice qué contesta ahí.

**Los 11 pares de la tabla de #75 son del mismo hecho y se unen todos; ninguno queda separado.** Se comprobó en una base de pruebas, con una copia de los 483 **Hechos** de esos días y con las respuestas guardadas y las de esta muestra, sin consultar al modelo: los 16 **Hechos** quedan en 7 y no se une ningún otro. En la base real hace falta correr `reprocess`.

| Par | Por qué se une ahora |
|---|---|
| `a4ee70c2` / `f7311516`, `a4ee70c2` / `0c27ed40`, `512de94e` / `4a4a020a` | se vuelve a comparar el que cambió |
| `f7311516` / `0c27ed40`, `3cdcfe0c` / `7e24963b`, `665d5193` / `ee5904fe`, `229f7dbd` / `495a15b2`, `f4e8ed74` / `10c16a0c` | se le muestran las notas |
| `e16dbd68` / `f4e8ed74`, `e16dbd68` / `10c16a0c`, `9abd5a7b` / `3d925a71` | un ataque de una misma nota es un solo **Hecho** |

### Cuántas consultas más hace

Medido el 2026-12-30 sobre la base real, con 24 meses cargados y 8.381 respuestas guardadas de `dedup-v5` (unas 350 por mes):

| Qué se agrega | En los 24 meses | Por mes |
|---|---|---|
| Segunda pregunta sobre un par en duda | 452 con los datos de hoy; a lo sumo 1.848, todas las dudas que hubo | entre 19 y 77 |
| Volver a comparar un **Hecho** que cambió | hasta 69 | hasta 3 |
| Dos **Hechos** de una misma nota | 23 | 1 |

Son entre 23 y 81 consultas más por mes, entre un 7 % y un 23 %. Las que llevan notas pesan más: unos 4.800 tokens de entrada en promedio. El primer `reprocess` hace casi todas juntas, unas 540, además de las que ya hacía sobre los pares cuyos datos cambiaron. Las respuestas quedan guardadas, así que repetirlo no las vuelve a pedir.

Estos números, y los de las uniones de la tabla de #75, se midieron antes de #76, que agregó barrios, lugares y esquinas conocidos. Con esas ubicaciones cambian las distancias y los datos de algunos pares, así que el primer `reprocess` puede preguntar y unir otra cosa. La lista real de uniones la muestra `reprocess` sin `apply`, que no cambia nada. Las muestras anteriores (las del 2026-12-24 y la medición de los umbrales del 2026-12-26) tampoco se repitieron.

### Jueces medidos

Las comparaciones que agregó #38 y que ninguna distancia respalda corren solo con un juez de la lista `MEASURED_JUDGES` (`apps/pipeline/src/incidents/domain/measured-judges.ts`). Cada entrada es proveedor, modelo y versión del prompt, y vale para un solo uso. Hoy hay una por uso: `claude-code/claude-sonnet-5-6@dedup-v5` para las comparaciones comunes (`pairs`), `claude-code/claude-sonnet-5-6@dedup-v7` para la búsqueda de **Hechos** sin fecha conocida (`recall`) y `claude-code/claude-sonnet-5-6@dedup-v8` para los pares en duda y los de una misma nota (`doubts`). Las dos últimas no corren con un juez que no esté en su lista. El proveedor cuenta: el mismo modelo por la API de Anthropic no se midió, así que es otro juez.

Con cualquier otro, incluido el juez por defecto, no se comparan:

- dos **Hechos** a más de **X**, con alguno ubicado solo en el barrio y ninguno solo en la calle;
- un **Hecho** sin ubicación con uno ya ubicado que llegó antes, ni con uno de otro tipo;
- dos **Hechos**, con alguno ubicado solo en la calle o sin ubicación, cuyas notas nombran distintas partes de una misma ciudad ("Colastiné" y "Santa Fe");
- un **Hecho** con fecha desconocida con otro fuera de los **N = 3 días** (ver "Hechos sin fecha conocida");
- dos **Hechos** de una misma nota, ni por segunda vez un par en duda;
- ningún par sin distancia, una vez que el modelo dudó de otro **Hecho** más cercano.

El resto de las comparaciones corre igual. Vale para la corrida diaria, `backfill` y `reprocess`, y el comando avisa al empezar que el juez no está medido. El `worker` no acepta jueces `claude-code`, así que hoy nunca hace estas comparaciones: solo se hacen con `assess`, `place`, `backfill` y `reprocess`.

## Hechos pendientes sin ubicación

Un **Hecho** pendiente de revisión que no tiene ubicación no puede ser candidato por distancia. Si una **Publicación** posterior no coincide con ningún **Hecho** ubicado, se la compara además con hasta **3** pendientes sin ubicación del mismo **Tipo de delito**, con fechas que difieren en **N = 3 días** o menos (primero los que nombran un lugar en común, y después los más cercanos en fecha). Si los dos nombran una localidad, tiene que ser la misma ciudad, contando lo que incluye cada una (`docs/gran-santa-fe-urban-area.md`): "Colastiné" y "Santa Fe" lo son, "Santo Tomé" y "Santa Fe" no. Si alguno no la nombra, puede estar en cualquiera. También se comparan los de tipos que pueden ser el mismo caso, si además nombran un lugar en común. Quedan afuera los que comparten una **Publicación** con el entrante y los que tienen abierta una duda de posible duplicado.

Sin distancia no hay fusión "segura": decide siempre el LLM, que recibe el lugar tal como lo escribe cada nota y sabe que no hay distancia. Solo "el mismo" fusiona. El **Hecho** acumula las **Publicaciones** y toma el lugar del seguimiento si lo tiene. Si sigue sin ubicación, una confirmación no lo confirma: queda pendiente, ahora solo por la ubicación. Un descarte sí lo descarta. Si el modelo duda o dice que son distintos, quedan separados y **no** se marcan como posible duplicado, para que coincidir solo en la localidad nunca saque del mapa un **Hecho** confirmado. Con el presupuesto mensual agotado, también quedan separados.

La dirección inversa funciona igual: un **Hecho** entrante sin ubicación se compara con hasta **3** ya ubicados, los más cercanos en fecha primero, pero solo si las notas nombran un lugar en común. Si son el mismo, queda uno con la ubicación conocida.

## Cómo se midió

Con `pnpm -F @habitat/pipeline calibrate-dedup`, el 2026-12-26, sobre las etiquetas de `evals/golden-set/` (sin los textos): se geocodificaron los 263 hechos etiquetados igual que en el pipeline, con **Georef como geocodificador principal y Photon de respaldo**, más la lista corta de lugares conocidos y, al final, la búsqueda de la localidad en Georef. Después se armaron todos los pares del mismo tipo que vienen de publicaciones distintas. 219 hechos quedaron ubicados con más detalle que la localidad: 126 por Georef, 84 por Photon y 9 por la lista de lugares conocidos. De los otros 44 solo se encontró la localidad. Ningún geocodificador falló durante la corrida; el comando avisa si alguno falla, porque entonces la medición no sirve. Son 93 pares de duplicados (mismo `grupo_duplicado`) y 1905 pares distintos.

| Radio | ±días | Pares de duplicados que son candidatos (de 93) | Pares distintos que son candidatos |
|---|---|---|---|
| 150 m | 0 | 70 | 1 |
| 500 m | 3 | 77 | 8 |
| 750 m | 3 | 83 | 9 |
| **1000 m** | **3** | **83** | **9** |
| 1500 m | 3 | 84 | 9 |
| 2000 m | 3 | 84 | 14 |
| 3000 m | 3 | 84 | 46 |

Desde la medición anterior (2026-12-23: 91 pares de duplicados, 81 de ellos candidatos, los mismos 9 pares distintos y 51 fusiones "seguras") cambiaron dos cosas. El efecto de la etiqueta se aisló corriendo el comando con la vieja y con la nueva sobre las mismas respuestas de los geocodificadores; el resto se atribuye a las ubicaciones:

- **La etiqueta de `gs-0012` / `gs-0145`** (`dup-43`) no mueve ningún número de la tabla, ni la regla "seguro", ni el caso inverso, porque ahí solo se comparan **Hechos** del mismo tipo y estos son `robo` y `robo_con_arma`. Solo cambia los pares que se comparan sin distancia: de 11 del mismo **Hecho** y 20 distintos pasan a ser 12 y 19.
- **Las ubicaciones** explican el resto de la tabla: las demás etiquetas y la forma de armar los pares son las mismas. Entre las dos mediciones cambió cómo se ubica (#31 y #38), y las respuestas de los servicios también pueden cambiar. En el caso inverso cambió además qué localidades se consideran compatibles.

**Los tres umbrales quedan confirmados, sin cambios:**

- **N = 3**: pasar de 0 a 3 días suma 5 pares de duplicados, y pasar a 5 no suma ninguno.
- **X = 1000 m**: de 750 a 1000 m no cambia nada y deja margen para los centroides de barrio. Subir a 1500 m sumaría un solo par de duplicados ("Dorrego al 3100" contra el centroide de Candioti Sur, a 1156 m). En este conjunto no cuesta consultas de más, pero solo porque tiene pocos **Hechos** por día: con ventanas de 14 y 30 días, que simulan más densidad, los candidatos falsos pasan de 29 a 41 y de 50 a 79. Y una duda del modelo deja pendientes a los dos **Hechos**, así que un candidato falso no cuesta solo una consulta.
- **Regla "seguro" (150 m, mismo día, ambos precisos)**: fusiona 51 pares de duplicados sin modelo y ningún par distinto. El único par distinto a menos de 150 m el mismo día está a 128 m y tiene un **Hecho** ubicado solo en el barrio, así que la regla no lo alcanza. Entre los que sí cumplen el resto de la regla, el margen es amplio: el par de duplicados más separado está a 38 m, y el par distinto más cercano, a 1600 m.
- Un par distinto que es candidato no se fusiona solo: cuesta una consulta al modelo. Con X = 1000 m y N = 3, son 9 en todo el conjunto.

## Qué queda afuera y por qué

Los 10 pares de duplicados que no llegan a ser candidatos son casi todos errores de ubicación, no de umbral: "vivienda en barrio Sur" ubicada por Photon a 9 km de "3 de Febrero al 3300"; "Terminal de Ómnibus", que sin la dirección Photon ubica en ese mismo punto equivocado, a 8,3 km de "Terminal de Ómnibus, Belgrano al 2900"; "barrio Santa Lucía" a 8,5 km de "Corrientes al 4100"; "Sauce Viejo" como barrio contra "calles 18 y 31", que Georef no conoce y Photon ubica solo en la calle; "búnker en barrio Punta Norte" a 3,3 km de "Pasaje Braille al 9900". Agrandar el radio no los recupera sin multiplicar los candidatos falsos.

Cuando la nota da solo el nombre de una calle, Georef devuelve un tramo cualquiera de ella (el primero de 125, en Facundo Zuviría), que puede quedar a varios kilómetros del lugar. Por eso la precisión `street` nunca entra en la regla "seguro".

## El caso inverso

Esta medición sirvió para decidir que un **Hecho** entrante sin ubicación se compare con los ya ubicados. No aplica toda la regla, que además pide que las notas nombren un lugar en común. El mismo comando mide cuántas veces pasa, con las reglas del caso directo: mismo tipo, N = 3 días, localidades compatibles, otra **Publicación** y hasta 3 candidatos, los más cercanos en fecha primero.

- De los **15** hechos del núcleo que quedaron sin ubicación, **3** tienen al menos un **Hecho** ubicado, publicado el mismo día o antes, con el que compararse. En los 3 el correcto está entre los candidatos, y es el primero.
- De los hechos etiquetados fuera del núcleo se encontró al menos la localidad, así que ninguno quedaría pendiente por falta de ubicación.
- Costaría **3 consultas** más al modelo si reconoce cada uno, y **9** como máximo.
- Evitaría **1 pendiente** repetido, no 3: las tres notas cuentan el mismo **Hecho** y nombran el mismo barrio, así que el caso directo ya puede unirlas entre sí.

La regla se decidió con la medición del 2026-12-23, cuando los geocodificadores ubicaban menos: 21 hechos sin ubicación, 4 con candidatos (de 2 **Hechos** reales), entre 4 y 11 consultas y unos 2 pendientes evitados. Otros 13, de fuera del núcleo, quedaban sin localidad.

Límites de la medición: son 3 notas de un solo **Hecho** real. Se hizo sobre las etiquetas a mano de publicaciones reales, no sobre lo que extrae el LLM (no había `ANTHROPIC_API_KEY`), y el conjunto es una muestra: con todas las publicaciones de cada día habrá más candidatos por **Hecho**, siempre con el tope de 3 consultas. Las etiquetas no dicen la hora, así que un candidato del mismo día pudo haber llegado después. Conviene repetirla con **Hechos** extraídos cuando haya volumen.

## Cuándo recalibrar

- Cuando cambie el prompt del extractor o el geocodificador.
- Cuando cambie el prompt o el modelo del juez de duplicados: repetir las muestras con el modelo real. Si une aunque sea un par distinto de los de ese uso, no activar el cambio. Si no une ninguno, agregarlo a `MEASURED_JUDGES` para ese uso; hasta entonces, las comparaciones sin distancia no corren con él.
- Cuando se agreguen grupos de duplicados al conjunto de evaluación.
