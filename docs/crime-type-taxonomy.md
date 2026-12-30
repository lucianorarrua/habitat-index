# Taxonomía de Tipos de delito — v1

> Estado: **aprobada (v1)**. Los códigos y gravedades viven en `packages/shared/src/taxonomy.ts`; este documento queda como explicación de la metodología. Las gravedades intermedias se revisan con una prueba de sensibilidad cuando haya datos reales.

Inspirada en las categorías del SNIC (Sistema Nacional de Información Criminal), recortada a lo que importa para quien elige dónde vivir: delitos que ocurren en un lugar del espacio urbano y que dicen algo sobre la seguridad de quien vive cerca. La **Gravedad** va de 1 (leve) a 10 (máxima).

| Código | Tipo de delito | Gravedad | Ref. SNIC | Notas |
|---|---|---|---|---|
| `homicidio` | Homicidio doloso | 10 | 1 | Cuenta siempre, sin importar el lugar ni la relación entre las personas: femicidios, homicidios dentro de una vivienda, etc. |
| `abuso_sexual` | Abuso sexual | 8 | 10, 11 | Con o sin acceso carnal: los medios no lo distinguen. Los intrafamiliares se excluyen. |
| `herido_arma_fuego` | Herido de bala | 8 | 2 | Cualquier persona herida de bala, haya robo o no. |
| `robo_con_lesiones` | Robo con lesiones | 8 | 17 | Lesiones que no son de bala (golpes, arma blanca). |
| `secuestro` | Secuestro o privación ilegítima de la libertad | 8 | 14, 21 | |
| `entradera` | Robo en vivienda con moradores | 7 | 15 | Entradera, escruche con gente adentro. |
| `balacera_sin_heridos` | Disparos sin heridos | 6 | 22 | Balaceras intimidatorias contra frentes, tiros en conflictos. |
| `robo_con_arma` | Robo con arma, sin heridos | 6 | 15 | Arma de fuego o blanca. |
| `lesiones` | Lesiones dolosas | 5 | 5 | Golpizas, riñas, apuñalados sin robo. Las intrafamiliares se excluyen. |
| `extorsion` | Extorsión | 5 | 21 | Amenazas a comercios con exigencia de pago. |
| `venta_estupefacientes` | Punto de venta de drogas | 5 | 28 | Búnker, kiosco narco. Lo revela un allanamiento o un derribo, y se fecha con el primero de esos procedimientos que se conozca. |
| `robo` | Robo sin arma | 4 | 15 | Arrebato, motochorros, con violencia o intimidación pero sin arma. |
| `robo_vehiculo` | Robo o hurto de auto o moto | 3 | 15, 19 | El dato opcional `vehiculo` (auto o moto) se muestra en el detalle. |
| `usurpacion` | Usurpación | 3 | 21 | |
| `robo_bicicleta` | Robo o hurto de bicicleta | 2 | 15, 19 | |
| `hurto` | Hurto | 2 | 19 | Sin violencia: escruche en casa vacía, robo de cables o medidores. |
| `tentativa_robo` | Tentativa de robo o hurto | 2 | 16, 18, 20 | |
| `amenazas` | Amenazas | 2 | 13 | Solo las que ocurren en un lugar identificable. Las intrafamiliares se excluyen. |
| `danos` | Daños | 1 | 21 | Vandalismo, incendio intencional de vehículos. |
| `otro` | Otro | — | — | No entra en el índice; queda **pendiente de revisión**. |

## Reglas

- **Un herido de bala siempre es `herido_arma_fuego`**, aunque haya habido un robo. La única excepción es el `homicidio`: si alguien murió de un disparo, el **Hecho** sigue siendo `homicidio`, porque es el tipo de mayor **Gravedad** y el herido de bala ya está contenido en él.
- **Un ataque es un solo Hecho, con todas sus víctimas**: si deja un muerto y uno o más heridos, es un `homicidio`, y los heridos no son otros **Hechos**, aunque una nota los cuente por separado. Lo que pasó antes o después es otro **Hecho**: el robo que originó la pelea, la persecución, los tiros a una casa en represalia o un segundo ataque horas más tarde. Hay un límite: cuando una misma nota deja dos **Hechos**, el pipeline solo los compara si uno es un `homicidio`, así que dos heridos de un ataque sin muertos pueden quedar como dos **Hechos** (ver `docs/deduplication-calibration.md`).
- **Un búnker no cambia un homicidio**: un punto de venta de drogas revelado por un allanamiento o un derribo se registra como `venta_estupefacientes`, salvo que el **Hecho** sea un `homicidio`, que se mantiene como tal.
- **Violencia intrafamiliar**: las lesiones, amenazas y abusos entre familiares, convivientes, parejas o exparejas no son **Hechos**. La exclusión depende del tipo, no de la relación: cualquier otro tipo (homicidio, herido de bala, balacera, secuestro…) cuenta aunque ocurra entre familiares, porque también pone en riesgo a los vecinos.
- **Búnker de drogas**: el allanamiento y el derribo de un mismo punto de venta son **Publicaciones** del mismo **Hecho** `venta_estupefacientes`. Si solo se conoce el derribo, ese derribo crea el **Hecho**. Cualquiera de los dos casos marca el lugar.
- **Muertes con causa sin confirmar** ("hallaron muerta…", "cayó de un techo…"), aunque la nota no dé ningún indicio de delito: se registran como **Hecho pendiente de revisión** y no entran al índice. Si una publicación posterior confirma un delito, el hecho se reclasifica y entra al índice. Si confirma un accidente o un suicidio, se descarta.
- **Una Publicación puede respaldar varios Hechos** (por ejemplo, "una banda hizo tres entraderas en Guadalupe"). Cada uno se evalúa por separado y cuenta solo si se puede fechar y ubicar.

## Excluidos

No son **Hechos** aunque sean delitos, porque no dicen nada de un lugar del **Núcleo urbano**:

- Accidentes viales y homicidios o lesiones culposas.
- Suicidios.
- Estafas telefónicas o virtuales y otros delitos digitales sin lugar físico relevante (por ejemplo, material de abuso sexual infantil).
- Delitos contra el honor, la administración pública, la fe pública y el orden económico.
- Tenencia de armas o de drogas detectada en un control, salvo que revele otro tipo de la tabla.
- Lesiones, amenazas y abusos entre familiares, convivientes, parejas o exparejas.

## Motivos de descarte de una Publicación

`no_delito`, `agregado` (habla de varios hechos sin fecha ni lugar propio), `estadistica`, `opinion`, `sin_hecho_ubicable` (juicios o detenciones cuyo hecho original no se puede fechar ni ubicar), `accidente_vial`, `excluido_taxonomia`, `otro`.

En el código cada motivo tiene un nombre en inglés (`DiscardReason`, en `apps/pipeline/src/incidents/domain/extraction.ts`); el golden set (`evals/golden-set/`) usa los códigos en castellano.

| Código | En el código |
|---|---|
| `no_delito` | `not_crime` |
| `agregado` | `aggregate` |
| `estadistica` | `statistics` |
| `opinion` | `opinion` |
| `sin_hecho_ubicable` | `no_locatable_incident` |
| `accidente_vial` | `road_accident` |
| `excluido_taxonomia` | `excluded_by_taxonomy` |
| `otro` | `other` |
