# El costo de vivienda se toma de Roomix, por Área de precio

El **Índice de costo de vivienda** no se calcula: se toma del [Índice Roomix](https://roomix.ai/roomix-index/ciudad-de-santa-fe), que publica cada mes la mediana del precio pedido de venta en USD/m² por barrio, distrito o ciudad, en CSV y con licencia CC BY 4.0. El mapa muestra un valor por **Área de precio**, no por **Celda**. Es una excepción a la [ADR 0001](0001-grilla-hexagonal-como-unidad-de-calculo.md), que sigue vigente para los índices que calcula la plataforma.

El motivo es que no hay **Avisos** que se puedan usar sin un permiso previo: la API de MercadoLibre no los da a terceros y los términos de los portales grandes prohíben extraerlos (`docs/relevamiento-fuentes-de-avisos.md`). El proyecto es abierto, y cualquiera tiene que poder reproducir la capa sin pedirle nada a nadie.

## Considered Options

- **Avisos propios por Celda**: es lo que pedía la spec original. Necesita un acuerdo con cada portal o inmobiliaria.
- **Pintar cada Celda con el valor de su barrio**: muestra una precisión que el dato no tiene, y pide límites de barrios que el repo no tiene.
- **Extraer los avisos que Roomix muestra**: sus [términos](https://roomix.ai/terms) prohíben la extracción masiva sin autorización. Solo se usa el índice que ofrece para reutilizar.

## Consequences

- La capa no tiene **Celdas**, **Franjas** ni **Zonas**, y no hacen falta deduplicación ni **Peso por antigüedad**.
- El cruce del **Índice de habitabilidad** suponía un costo por **Celda**. Hay que redefinirlo antes de construirlo.
- La licencia exige acreditar a Roomix con un enlace en todo lugar donde se muestren los valores.
- Hay cosas que no controlamos: Roomix mezcla casas y departamentos, usa la superficie informada, que puede no ser la cubierta, y puede cambiar o dejar de publicar.
- Roomix dice que indexa otros portales. Su licencia cubre su índice; si alcanza frente a esos portales no está claro.
- Si aparece una fuente de avisos con permiso, se puede volver al cálculo por **Celda**.
