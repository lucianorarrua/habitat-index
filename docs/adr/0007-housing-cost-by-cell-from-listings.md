# El costo de vivienda se calcula por Celda, con Avisos

El **Índice de costo de vivienda** es la mediana del precio pedido de venta en USD por m² cubierto de los **Avisos** cercanos a cada **Celda**. Se calcula tres veces: con todas las viviendas, que es lo que se ve por defecto, solo con casas y solo con departamentos. Los Avisos son los publicados en un buscador inmobiliario. Reemplaza a la [ADR 0006](0006-housing-cost-by-price-area.md), que tomaba una mediana ya calculada por barrio.

El 2026-12-26 el mantenedor pidió autorización al buscador y se la dieron, según informó: usar lo que su web ya muestra de cada Aviso, con su ubicación aproximada, leyéndolo de la web. El 2026-12-30 informó que también aceptaron que se lean todos. Con eso la capa usa la misma unidad que la de seguridad ([ADR 0001](0001-hexagonal-grid-as-calculation-unit.md)), y el **Índice de habitabilidad** se puede cruzar Celda por Celda.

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
| Precios de relleno | los formados solo por unos, de 3 cifras o más (111, 1.111, 111.111), y 123.456 y 1.234.567 exactos no cuentan. Cualquier otro cuenta, también 99.999, 999.999 y 222.222: pueden ser reales |
| Valores imposibles | fuera de 100 a 6.000 USD/m² no cuentan |
| Celdas y suavizado | los de la capa de seguridad: resolución 9 y tres anillos de vecinas, con pesos 0,7, 0,5 y 0,25 |
| Valor de la Celda | mediana ponderada por el peso del anillo |
| Mínimo de datos | 3 avisos ponderados |
| **Franjas** | quintiles entre las Celdas con precio, por separado para todas, casas y departamentos, de la 1, el precio más alto, a la 5, el más bajo |

No hay **Peso por antigüedad**: solo cuentan avisos activos.

**El mínimo se fijó el 2026-12-31, con la primera lectura completa**: 2.137 avisos de los 2.141 que la fuente decía tener (99,8 %), de los que cuentan 1.735 (789 casas y 946 departamentos y PH). El criterio se había elegido el 2026-12-30, antes de ver esos datos: el más bajo entre 3, 5 y 8 con el que al menos el 90 % de las Celdas con precio son estables, a la vez con todas las viviendas, con casas y con departamentos. Una Celda es estable si, al sortear de nuevo sus avisos cercanos, en al menos 9 de cada 10 sorteos queda a una Franja o menos de la original. Los tres lo cumplen, así que queda el 3. Celdas con precio y, entre paréntesis, qué parte es estable:

| Mínimo | Todas | Casas | Departamentos |
|---|---|---|---|
| **3** | **992 (97,9 %)** | **950 (95,4 %)** | **473 (96,4 %)** |
| 5 | 798 (99,6 %) | 735 (95,2 %) | 402 (96 %) |
| 8 | 643 (100 %) | 544 (96,6 %) | 329 (95,7 %) |

Hasta entonces era de 5, elegido con una muestra incompleta que no se publicó.

**Los topes quedaron como estaban**, revisados con la misma lectura. Dejan afuera 54 avisos, que parecen datos mal cargados: la mayoría tiene un precio o una superficie de 1. Los que cuentan van de 124 a 5.714 USD/m², y los de afuera más cercanos tienen 81 y 7.500: mover un poco los topes no cambia nada.

**Los precios de relleno se descartan desde el 2026-12-31** ([#101](https://github.com/lucianorarrua/habitat-index/issues/101)), porque los topes no alcanzan: un precio inventado puede dar un valor por m² creíble. En esa lectura son 3, todos casas, y uno contaba porque su valor por m² caía dentro de los topes. Los números de arriba ya están medidos sin ellos, y el mínimo sigue en 3. La regla se aplica al calcular y no al armar el archivo de avisos, para que sea pública y los comandos listen cada aviso que saca.

## Consequences

- **La capa depende de un permiso y no se puede regenerar solo con el repo.** El código y las reglas son públicos, pero los avisos no se publican, y quien quiera leerlos por su cuenta necesita su propia autorización. Es una excepción a la reproducibilidad que busca el proyecto, y la metodología lo dice. Si el permiso se retira o la fuente deja de estar disponible, la capa se saca.
- **No se publican Avisos**: el archivo exportado lleva solo, por Celda, y para todas, casas y departamentos, la mediana, la cantidad de avisos que cuentan y la Franja. Tampoco se suben al repo los avisos ni las muestras.
- **La fuente se describe sin nombrarla ni enlazarla**: «avisos publicados en un buscador inmobiliario», donde se muestren los valores. Es una decisión del mantenedor, que confirmó que el permiso no exige acreditarla. Es una excepción a la trazabilidad del proyecto y vale solo para esta fuente. No se le atribuyen los datos a otra fuente ni se dice que tengan una licencia abierta.
- **El lector de avisos vive en un repo aparte y privado**, porque su código dejaría ver cuál es la fuente. Entre los dos repos solo pasa el archivo de avisos ([`housing-listings-file.md`](../housing-listings-file.md)).
- **Una lectura incompleta no sirve**: con menos del 95 % de los avisos que la fuente dice tener, se rechaza ([#81](https://github.com/lucianorarrua/habitat-index/issues/81)).
- **Los precios vencen**: se publican hasta 3 meses después del mes de sus avisos ([#82](https://github.com/lucianorarrua/habitat-index/issues/82)).
- La ubicación es aproximada: un aviso puede caer en la Celda de al lado. El anillo de vecinas lo suaviza, no lo corrige.
- Son precios pedidos, no de cierre, y la superficie es la que informa el aviso.
- **Riesgo aceptado**: el buscador reúne avisos de otros portales, y los derechos son de quien los publicó. La autorización puede no alcanzar frente a ellos. Se publica solo el agregado; si hay un reclamo, la capa se retira.
