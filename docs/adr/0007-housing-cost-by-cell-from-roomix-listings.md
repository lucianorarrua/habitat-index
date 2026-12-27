# El costo de vivienda se calcula por Celda, con los Avisos de Roomix

El **Índice de costo de vivienda** es la mediana del precio pedido de venta en USD por m² cubierto de los **Avisos** cercanos a cada **Celda**. Se calcula tres veces: con todas las viviendas, que es lo que se ve por defecto, solo con casas y solo con departamentos. Los Avisos se leen de la web de [Roomix](https://roomix.ai) con su autorización. Reemplaza a la [ADR 0006](0006-housing-cost-by-price-area.md), que tomaba una mediana ya calculada por barrio.

La 0006 dejaba abierta esta opción si aparecía una fuente de avisos con permiso. El 2026-12-26 el mantenedor pidió autorización a Roomix y se la dieron, según informó: usar lo que su web ya muestra de cada aviso, con su ubicación aproximada, leyéndolo de la web. Con eso la capa usa la misma unidad que la de seguridad ([ADR 0001](0001-hexagonal-grid-as-calculation-unit.md)), y el **Índice de habitabilidad** se puede cruzar Celda por Celda.

## Considered Options

- **Seguir con una mediana por barrio (ADR 0006)**: no pide permiso y cualquiera la puede regenerar, pero son 13 valores sin límites y no se cruza con la seguridad.
- **Dar a cada Celda el precio de su barrio**: repite un mismo valor en todo el barrio y depende de límites que habría que validar.
- **Mostrar solo casas y departamentos por separado**: obliga a elegir un tipo a quien solo quiere saber dónde cuesta más vivir, y el mapa casi no cambia. En la muestra, de las 131 Celdas con precio en los dos mapas, el de todas las viviendas y el de casas dan la misma Franja en 89, una de diferencia en 41 y más de una en 1.
- **Mostrar solo todas juntas**: la mediana es de 783 USD/m² en casas y 1.720 en departamentos, así que el valor mezclado depende también de qué tipo predomina y no dice cuánto cuesta una casa o un departamento en ese lugar. Por eso se puede elegir el tipo.

## Reglas de cálculo

| Regla | Valor |
|---|---|
| Qué cuenta | Avisos de venta activos el día de la corrida, una vez por mes: casas, departamentos y PH. Los PH cuentan como departamentos |
| Precio | USD por m² **cubierto**. Sin superficie cubierta, el aviso no cuenta: dividir por la total incluye el terreno |
| Repetidos | mismo lugar, precio y superficie cuentan una vez |
| Valores imposibles | fuera de 100 a 6.000 USD/m² no cuentan |
| Celdas y suavizado | los de la capa de seguridad: resolución 8 y un anillo de vecinas con peso 0,5 |
| Valor de la Celda | mediana ponderada por el peso del anillo |
| Mínimo de datos | 5 avisos ponderados |
| **Franjas** | quintiles entre las Celdas con precio, por separado para todas, casas y departamentos, de la 1, el precio más alto, a la 5, el más bajo |

No hay **Peso por antigüedad**: solo cuentan avisos activos.

El mínimo y los topes son **provisorios**. Se eligieron con una muestra del 2026-12-26: 1.509 avisos de todo tipo, de los que cuentan 959 (484 casas y 475 departamentos y PH). Sobre las 328 Celdas residenciales, y entre paréntesis las que además tienen Franja de seguridad (99 en total):

| Mínimo | Todas | Casas | Departamentos |
|---|---|---|---|
| 3 | 169 (86) | 161 (84) | 83 (55) |
| **5** | **138 (76)** | **131 (75)** | **63 (46)** |
| 8 | 111 (67) | 94 (61) | 51 (40) |

**La muestra de Santa Fe está incompleta**: la web respondió 410 en la página 21, después de unos 1.030 avisos de todo tipo, incluidos terrenos y cocheras. Antes de construir la ingesta hay que acordar con Roomix cómo leer el resto, y volver a mirar el mínimo.

## Consequences

- **La capa depende de un permiso.** Sin él, nadie más puede regenerarla desde el origen, aunque el código y las reglas sean públicos. Es una excepción a la reproducibilidad que buscaba la 0006, y la metodología lo dice. Si Roomix lo retira, la capa se saca o se vuelve a la 0006.
- **No se publican Avisos**: el archivo exportado lleva solo, por Celda, y para todas, casas y departamentos, la mediana, la cantidad de avisos que cuentan y la Franja. Tampoco se suben al repo los avisos ni las muestras.
- **Se acredita a Roomix**, con un enlace, donde se muestren los valores. La licencia CC BY 4.0 es de su índice y no cubre los avisos, así que esta capa no la cita.
- La lectura va de a un pedido, con pausas, un User-Agent genérico y respetando `robots.txt`. Si la web responde con un error o un límite, la corrida termina y queda la exportación anterior.
- La ubicación es aproximada: un aviso puede caer en la Celda de al lado. El anillo de vecinas lo suaviza, no lo corrige.
- Son precios pedidos, no de cierre, y la superficie es la que informa el aviso.
- **Riesgo aceptado**: Roomix reúne avisos de otros portales, y sus términos dicen que los derechos son de quien los publicó. Su autorización puede no alcanzar frente a ellos. Se publica solo el agregado; si hay un reclamo, la capa se retira.
