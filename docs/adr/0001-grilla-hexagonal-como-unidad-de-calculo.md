# Grilla hexagonal como unidad de cálculo

Los índices se calculan sobre **Celdas** hexagonales de igual área (H3) y no sobre barrios ni sobre clusters de puntos. Las **Zonas** no se definen de antemano: surgen de agrupar celdas contiguas que caen en la misma **Franja**, así que cada **Capa** tiene sus propias zonas, como pide el producto. Además, el cruce para el **Índice de habitabilidad** es directo porque ambas capas comparten la misma celda. Los **Barrios** quedan solo como referencia visual y como nivel de **Precisión de ubicación**.

## Considered Options

- **Barrios como unidad**: tienen tamaños muy distintos, sus límites son discutidos y obligan a que todas las capas compartan las mismas zonas.
- **Clustering libre de puntos**: produce zonas inestables (cambian con cada hecho nuevo), y cruzar dos capas con geometrías distintas es complejo.

## Consequences

- El tamaño de celda todavía no está decidido. Se elige con un prototipo sobre datos reales, comparando celdas de ~0,1, ~0,7 y ~5 km², junto con el suavizado entre celdas vecinas y el mínimo de datos por vecindario.
