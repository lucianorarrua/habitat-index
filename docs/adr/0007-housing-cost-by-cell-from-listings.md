# El costo de vivienda se calcula por Celda, con Avisos

El **Índice de costo de vivienda** es la mediana del precio pedido de venta en USD por m² cubierto de los **Avisos** cercanos a cada **Celda**. Se calcula tres veces: con todas las viviendas, que es lo que se ve por defecto, solo con casas y solo con departamentos. Los Avisos son los publicados en un buscador inmobiliario. Reemplaza a la [ADR 0006](0006-housing-cost-by-price-area.md), que tomaba una mediana ya calculada por barrio.

El 2026-12-26 el mantenedor pidió autorización al buscador y se la dieron, según informó: usar lo que su web ya muestra de cada Aviso, con su ubicación aproximada, leyéndolo de la web. El 2026-12-30 informó que también aceptaron que se lean todos los avisos con varias búsquedas más chicas, porque la web corta cada una cerca de los 1.030. Con eso la capa usa la misma unidad que la de seguridad ([ADR 0001](0001-hexagonal-grid-as-calculation-unit.md)), y el **Índice de habitabilidad** se puede cruzar Celda por Celda.

## Considered Options

- **Seguir con una mediana por barrio (ADR 0006)**: ya viene calculada, pero son 13 valores sin límites y no se cruza con la seguridad.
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
| Celdas y suavizado | los de la capa de seguridad: resolución 9 y tres anillos de vecinas, con pesos 0,7, 0,5 y 0,25 |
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

La tabla es de cuando las Celdas eran de resolución 8 con un solo anillo, antes del cambio del 2026-12-30 ([ADR 0001](0001-hexagonal-grid-as-calculation-unit.md)). Con las de ahora no se volvió a medir.

**La muestra de Santa Fe está incompleta**: la web del buscador respondió 410 en la página 21, después de unos 1.030 avisos de todo tipo, incluidos terrenos y cocheras. Además puede estar sesgada, porque se ven los avisos que el buscador ordena primero. Por eso no se publica: hasta tener una lectura completa, el sitio sale solo con la capa de seguridad.

**El mínimo se fija con la primera lectura completa**, con un criterio elegido el 2026-12-30, antes de ver esos datos: el más bajo entre 3, 5 y 8 con el que al menos el 90 % de las Celdas con precio son estables, a la vez con todas las viviendas, con casas y con departamentos. Una Celda es estable si, al sortear de nuevo sus avisos cercanos, en al menos 9 de cada 10 sorteos queda a una Franja o menos de la original. Si ninguno alcanza, la capa no se publica y se vuelve a discutir.

## Consequences

- **La capa depende de un permiso y no se puede regenerar solo con el repo.** El código y las reglas son públicos, pero los avisos no se publican, y quien quiera leerlos por su cuenta necesita su propia autorización. Es una excepción a la reproducibilidad que busca el proyecto, y la metodología lo dice. Si el permiso se retira o la fuente deja de estar disponible, la capa se saca.
- **No se publican Avisos**: el archivo exportado lleva solo, por Celda, y para todas, casas y departamentos, la mediana, la cantidad de avisos que cuentan y la Franja. Tampoco se suben al repo los avisos ni las muestras.
- **La fuente se describe sin nombrarla ni enlazarla**: «avisos publicados en un buscador inmobiliario», donde se muestren los valores. Es una decisión del mantenedor, que confirmó que el permiso no exige acreditarla. Es una excepción a la trazabilidad del proyecto y vale solo para esta fuente. No se le atribuyen los datos a otra fuente ni se dice que tengan una licencia abierta.
- **El lector de avisos vive en un repo aparte y privado**, porque su código dejaría ver cuál es la fuente. Entre los dos repos solo pasa el archivo de avisos ([`housing-listings-file.md`](../housing-listings-file.md)).
- **Una lectura incompleta no sirve**: con menos del 95 % de los avisos que la fuente dice tener, se rechaza ([#81](https://github.com/lucianorarrua/habitat-index/issues/81)).
- **Los precios vencen**: se publican hasta 3 meses después del mes de sus avisos ([#82](https://github.com/lucianorarrua/habitat-index/issues/82)).
- La lectura va de a un pedido, con pausas, un User-Agent genérico y respetando `robots.txt`. Si la web del buscador responde con un error o un límite, la corrida termina y queda la exportación anterior.
- La ubicación es aproximada: un aviso puede caer en la Celda de al lado. El anillo de vecinas lo suaviza, no lo corrige.
- Son precios pedidos, no de cierre, y la superficie es la que informa el aviso.
- **Riesgo aceptado**: el buscador reúne avisos de otros portales, y los derechos son de quien los publicó. La autorización puede no alcanzar frente a ellos. Se publica solo el agregado; si hay un reclamo, la capa se retira.
