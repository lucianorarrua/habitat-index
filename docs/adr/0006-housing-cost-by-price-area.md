# El costo de vivienda se toma por barrio, de un índice ya publicado

> **Reemplazada el 2026-12-26** por la [ADR 0007](0007-housing-cost-by-cell-from-listings.md): el índice se calcula por **Celda**, con avisos. Queda solo un resumen de la decisión original.

El **Índice de costo de vivienda** no se calculaba: se tomaba una mediana mensual de USD/m² ya publicada por barrio, distrito o ciudad, y se mostraba como un punto por área, sin **Celdas**, **Franjas** ni **Zonas**. El motivo era que las fuentes de **Avisos** revisadas no los daban a terceros o prohibían extraerlos (`docs/listing-sources-survey.md`).

Se descartó el mismo día porque daba 13 valores sin límites, mezclaba casas y departamentos, y no se podía cruzar con la seguridad para el **Índice de habitabilidad**.
