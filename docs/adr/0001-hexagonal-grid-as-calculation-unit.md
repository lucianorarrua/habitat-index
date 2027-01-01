# Grilla hexagonal como unidad de cálculo

Los índices se calculan sobre **Celdas** hexagonales de igual área (H3) y no sobre barrios ni sobre clusters de puntos. Las **Zonas** no se definen de antemano: surgen de agrupar celdas contiguas que caen en la misma **Franja**, así que cada **Capa** calculada por **Celda** tiene sus propias zonas, como pide el producto. Además, cruzar capas calculadas por **Celda** es directo porque comparten la misma celda. Los **Barrios** quedan solo como referencia visual y como nivel de **Precisión de ubicación**. El **Índice de costo de vivienda** también se calcula por **Celda** ([ADR 0007](0007-housing-cost-by-cell-from-listings.md)).

## Considered Options

- **Barrios como unidad**: tienen tamaños muy distintos, sus límites son discutidos y obligan a que todas las capas compartan las mismas zonas.
- **Clustering libre de puntos**: produce zonas inestables (cambian con cada hecho nuevo), y cruzar dos capas con geometrías distintas es complejo.

## Consequences

- El tamaño de celda, el suavizado y el mínimo de datos se configuran por núcleo. Cambiarlos solo pide volver a exportar, pero el tamaño lo comparten todas las capas por **Celda**: con más de una, hay que recalcularlas juntas.

## Valores de Gran Santa Fe

Elegidos por el mantenedor el 2026-12-30, después de la carga histórica (#11), moviendo los valores sobre el mapa. Reemplazan a los del 2026-12-24 (#45), que eran provisorios.

| Valor | Elegido | Antes |
|---|---|---|
| Tamaño de celda | resolución H3 9 (0,08 km² en Santa Fe) | 8 (0,57 km²) |
| Suavizado | tres anillos de vecinas, con pesos 0,7, 0,5 y 0,25 | un anillo, con 0,5 |
| Reparto de las franjas de seguridad | el 10 % de las celdas con las sumas más altas en la 1; después, 15 %, 25 %, 25 % y 25 % | quintiles |
| Hechos ubicados solo por barrio | cuentan, repartidos entre las celdas con el centro a menos de 800 m de su punto | no contaban |
| Mínimo de datos ponderados | 2 | 2 |
| Vida media y corte | 12 y 24 meses | 12 y 24 meses |
| Umbral de celdas no residenciales | 10 viviendas por km² | 10 |

**Con qué datos**: 3.756 hechos, del 2024-12-30 al 2026-12-23. Los de diciembre se habían elegido con 149, casi todos de dos meses.

**Por qué se cambió**: con los valores anteriores, 40 de las 47 celdas de la franja 1 formaban una sola zona de 22,8 km², casi de punta a punta de la ciudad. Los quintiles juntaban en ella sumas de 223 a 476, y las celdas grandes unían focos separados.

| Combinación | Zona más grande de la franja 1 | Con datos insuficientes | Hechos siguientes en los 15 km² de suma más alta | Conserva la franja |
|---|---|---|---|---|
| La anterior | 22,8 km² | 29 % | 34 % | 81 % |
| La anterior, con los hechos por barrio | 30,1 km² | 20 % | 34 % | 83 % |
| La misma, con el reparto nuevo | 13,6 km² | 20 % | 34 % | 84 % |
| **La elegida** | **6,6 km²** | **22 %** | **37 %** | **83 %** |
| La elegida, con dos anillos (0,5 y 0,25) | 3,3 km² | 37 % | 38 % | 76 % |

- **Hechos siguientes**: se calculó la suma, sin la gravedad, con los hechos hasta tres fechas (31/3, 30/6 y 30/9 de 2026), y se miró dónde cayeron los 1.254 de los tres meses que siguen a cada una. Solo se contaron los que tienen un lugar más preciso que el barrio.
- **Conserva la franja**: porcentaje de celdas que quedan en la misma al sortear de nuevo los hechos, con reposición.

**Por qué cada valor**:

- **Tamaño y suavizado**: el detalle de las celdas chicas es real, porque anticipa un poco mejor dónde caen los hechos siguientes. Con tres anillos, el alcance es parecido al de antes (cerca de 1 km). Con dos hay más detalle, pero queda más ciudad sin franja y el mapa cambia más con pocos hechos.
- **Hechos solo por barrio**: son 636, el 17 %. Sin ellos, los barrios donde las notas casi nunca dan una calle parecían más seguros: en Alto Verde no contaban 77 de 91 hechos, y en Colastiné Norte, 42 de 73. El reparto es una aproximación, porque no hay polígonos de los barrios.
- **Hechos en cualquier punto de su calle** (decidido el 2027-01-01, #112): si la nota da una altura o una esquina y solo se encontró la calle, el Hecho se puede leer pero no cuenta, porque sumaría entero a una Celda que puede estar lejos. Los que la nota ubica solo por la calle siguen contando.
- **Mínimo**: se midió con las celdas anteriores. Con 2, ninguna le debe a un solo hecho más de la mitad de su suma. Subirlo a 5 dejaba 38 de 234 sin franja y pasaba otras 76 a una más segura, porque las franjas son relativas.
- **Gravedades**: no se tocan. Con los valores elegidos, subir o bajar en 1 todas las intermedias cambia de franja al 2,8 % o al 4,2 % de las celdas, siempre por una sola.
- **Umbral de viviendas**: ningún hecho que cuenta cae en una celda no residencial, medido con las celdas anteriores.

**Lo que no resuelven**: el índice es por superficie y no por habitante, así que las franjas más seguras coinciden bastante con las zonas menos pobladas.

El tamaño, el suavizado y el umbral son también los del **Índice de costo de vivienda**. Cómo quedan sus celdas no se pudo medir: todavía no hay una lectura completa de avisos ([ADR 0007](0007-housing-cost-by-cell-from-listings.md)).
