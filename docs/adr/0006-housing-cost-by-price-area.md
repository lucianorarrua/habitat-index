# El costo de vivienda se toma de Roomix, por Área de precio

> **Reemplazada el 2026-12-26** por la [ADR 0007](0007-housing-cost-by-cell-from-roomix-listings.md): Roomix autorizó usar sus avisos y el índice se calcula por **Celda**. Lo de abajo es la decisión original, sin cambios.

El **Índice de costo de vivienda** no se calcula: se toma del [Índice Roomix](https://roomix.ai/roomix-index/ciudad-de-santa-fe), que publica cada mes la mediana del precio pedido de venta en USD/m² por barrio, distrito o ciudad, en CSV y con licencia CC BY 4.0. El mapa muestra un valor por **Área de precio**, no por **Celda**. Es una excepción a la [ADR 0001](0001-hexagonal-grid-as-calculation-unit.md), que sigue vigente para los índices que calcula la plataforma.

El motivo es que no hay **Avisos** que se puedan usar sin un permiso previo: según la evidencia disponible, la API de MercadoLibre no los da a terceros (falta confirmarlo con un token propio), y los términos de los portales grandes prohíben extraerlos (`docs/listing-sources-survey.md`). El proyecto es abierto, y cualquiera tiene que poder volver a generar la capa sin pedirle nada a nadie.

## Considered Options

- **Avisos propios por Celda**: es lo que pedía la spec original. Necesita un acuerdo con cada portal o inmobiliaria.
- **Pintar cada Celda con el valor de su barrio**: muestra una precisión que el dato no tiene, y pide límites de barrios que el repo no tiene.
- **Extraer los avisos que Roomix muestra**: sus [términos](https://roomix.ai/terms) prohíben la extracción masiva sin autorización. Solo se usa el índice que ofrece para reutilizar.

## Consequences

- La capa no tiene **Celdas**, **Franjas** ni **Zonas**, y no hacen falta deduplicación ni **Peso por antigüedad**.
- El cruce del **Índice de habitabilidad** suponía un costo por **Celda**. Hay que redefinirlo antes de construirlo.
- Cada área muestra el valor del último mes cerrado, el mismo mes para todas. Si ese mes no trae valor, figura sin datos: no se completa con un mes anterior.
- Las áreas son una lista fija por núcleo. Santa Fe ciudad no se muestra como un área más.
- Distrito Centro y Distrito La Costa están en la lista, pero su mediana no parece resumir a sus barrios: [tienen menos avisos que alguno de ellos](../listing-sources-survey.md#índice-roomix). El detalle del área y la metodología tienen que decirlo.
- No hay un mínimo de avisos propio: se adopta el corte de Roomix, que deja sin valor a las áreas con pocos avisos. [Se observó en 10](../listing-sources-survey.md#índice-roomix), pero no es una regla documentada ni garantizada. La cantidad de avisos se muestra siempre.
- Hay que acreditar a Roomix en todo lugar donde se muestren los valores, con enlaces a la fuente y a la licencia. El nombre y los dos enlaces viajan en el archivo exportado.
- La trazabilidad llega hasta el CSV de Roomix. Cualquiera puede descargarlo y volver a generar la capa, pero no recalcular la mediana, porque Roomix no publica qué avisos hay detrás.
- Hay cosas que no controlamos: Roomix mezcla casas y departamentos, usa la superficie informada, que puede no ser la cubierta, y puede cambiar o dejar de publicar.
- **Riesgo aceptado**: Roomix indexa portales cuyos términos restringen la extracción o la reutilización, y no está claro si su licencia alcanza frente a ellos. Se acepta porque el proyecto usa solo el agregado que Roomix licencia con CC BY 4.0. Si hay un reclamo, la capa se retira.
- Si aparece una fuente de avisos con permiso, se puede volver al cálculo por **Celda**.
