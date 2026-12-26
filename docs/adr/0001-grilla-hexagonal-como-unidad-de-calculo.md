# Grilla hexagonal como unidad de cálculo

Los índices se calculan sobre **Celdas** hexagonales de igual área (H3) y no sobre barrios ni sobre clusters de puntos. Las **Zonas** no se definen de antemano: surgen de agrupar celdas contiguas que caen en la misma **Franja**, así que cada **Capa** calculada por **Celda** tiene sus propias zonas, como pide el producto. Además, cruzar capas calculadas por **Celda** es directo porque comparten la misma celda. Los **Barrios** quedan solo como referencia visual y como nivel de **Precisión de ubicación**. La excepción es el **Índice de costo de vivienda**, que es un dato externo ya calculado y va por **Área de precio**, así que su cruce para el **Índice de habitabilidad** no es directo ([ADR 0006](0006-costo-de-vivienda-por-area-de-precio.md)).

## Considered Options

- **Barrios como unidad**: tienen tamaños muy distintos, sus límites son discutidos y obligan a que todas las capas compartan las mismas zonas.
- **Clustering libre de puntos**: produce zonas inestables (cambian con cada hecho nuevo), y cruzar dos capas con geometrías distintas es complejo.

## Consequences

- El tamaño de celda, el suavizado y el mínimo de datos se configuran por núcleo. Cambiarlos solo pide volver a exportar, pero el tamaño lo comparten todas las capas por **Celda**: con más de una, hay que recalcularlas juntas.

## Valores de Gran Santa Fe

Elegidos el 2026-12-24 por el mantenedor con un prototipo sobre el mapa (#45). Son **provisorios**: se revisan después de la carga histórica (#11). Para repetir la comparación, el prototipo está en el tag `prototype-45-cell-size`, fuera de `main`, y se corre con `pnpm -F @habitat/web prototype:cell-size`.

| Valor | Elegido | Se comparó con |
|---|---|---|
| Tamaño de celda | resolución H3 8 (~0,7 km²) | 9 (~0,1 km²) y 7 (~5 km²) |
| Suavizado | un anillo de vecinas, con peso 0,5 | sin vecinas, y dos anillos (0,5 y 0,25) |
| Mínimo de datos ponderados | 2 | de 0,5 a 5 |

**Con qué datos**: 149 hechos que entran al índice, del 2024-12-25 al 2026-12-23. 134 son de noviembre y diciembre de 2026, así que las franjas de hoy muestran sobre todo esos dos meses.

Con el mínimo en 2, sobre las celdas residenciales:

| Tamaño | Suavizado | Con datos insuficientes | Con franja | Zonas | Zonas de una sola celda |
|---|---|---|---|---|---|
| 9 | un anillo | 98 % | 35 | 25 | 18 |
| 9 | dos anillos | 95 % | 100 | 48 | 27 |
| 8 | sin vecinas | 95 % | 15 | 15 | 15 |
| **8** | **un anillo** | **70 %** | **99** | **44** | **19** |
| 8 | dos anillos | 52 % | 156 | 40 | 14 |
| 7 | un anillo | 36 % | 39 | 20 | 7 |

- **Tamaño**: con 9 casi todo queda con datos insuficientes y con 7 buena parte de la ciudad se vuelve un solo bloque.
- **Suavizado**: dos anillos cubren más, pero con hechos ocurridos a unos 2 km, y el mapa parecería más completo de lo que los datos permiten afirmar. Se eligió el valor que probablemente quede cuando haya más hechos.
- **Mínimo**: con 2, ninguna celda debe su franja a un solo hecho, y en una sola de las 99 un hecho aporta más de la mitad de la suma. Con 1 pasa en 23 de 143 (56 % con datos insuficientes); con 5, en ninguna, pero solo 28 celdas llevan franja (91 %). Es el valor más atado a la cantidad de hechos: con la carga histórica puede quedar bajo.

De paso se revisó el umbral de 10 viviendas por km² de las celdas no residenciales, que se mantiene: llevarlo de 5 a 20 cambia 22 de las 810 celdas, y ningún hecho que entra al índice cae en una no residencial.
