# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primario: quien busca dónde vivir en Gran Santa Fe. Compara barrios antes de mudarse, alquilar o comprar; mira con tiempo, vuelve varias veces y alterna entre celular y escritorio.

## Product Purpose

Muestra en un mapa dónde ocurrieron los **Hechos** que publicaron los medios locales, con su tipo, gravedad, fecha y lugar, y el enlace a cada **Publicación** que los respalda. Sobre ese mapa, la **Capa** del **Índice de seguridad** compara las partes de la ciudad entre sí. Otra Capa, la del **Índice de costo de vivienda**, compara el precio pedido de venta por m² de las viviendas, y una tercera, «Habitabilidad», muestra los dos datos de cada lugar a la vez. Existe porque los datos oficiales no bajan del departamento, lo que sí tiene lugar y fecha está disperso en cientos de notas, y los precios están repartidos en miles de avisos sueltos. Funciona si alguien puede mirar un lugar, entender qué pasó ahí y comprobarlo en la fuente.

## Positioning

Cada Hecho del mapa está ubicado en una dirección o una intersección y abre todas las publicaciones que lo cuentan. Cuando hay muchos cerca se muestran agrupados y se separan al acercarse. Un mismo hecho contado por varios medios aparece una sola vez.

## Operating Context

- Los datos son archivos estáticos por **Núcleo urbano** que exporta el pipeline: el mapa muestra la última exportación, no tiempo real (ADR 0003).
- Un Hecho ubicado solo por calle o barrio se exporta, pero no lleva marcador. Los dos cuentan para el Índice de seguridad: el que se conoce solo por el Barrio, repartido entre las Celdas cercanas a su punto. No cuenta el que quedó en cualquier punto de su calle aunque la nota da una altura o una esquina.
- La mayor parte del mapa queda sin **Franja**: son **Celdas** con datos insuficientes o no residenciales.
- Los Hechos pendientes de revisión no se exportan.
- Los precios salen de los avisos publicados en un buscador inmobiliario, activos el día de la corrida, una vez por mes (ADR 0007). No se publica ningún aviso, solo la mediana y la cantidad por Celda.

## Capabilities and Constraints

- Primera UI (#10): mapa, marcadores, detalle, atribución, y filtros por período y por tipo de delito. Los filtros los sumó el mantenedor al alcance del ticket.
- Capa del Índice de seguridad (spec #2), con el diseño acordado en #46: Celdas coloreadas por Franja, Zonas, paneles de Celda, de Zona y de Barrio, y una página pública de metodología. Sus valores se eligieron sobre el mapa con los 24 meses de la carga histórica (#11, ADR 0001).
- La Franja compara dentro del núcleo, con los Hechos de 24 meses. Los filtros no la cambian.
- Capa del Índice de costo de vivienda (spec #3), ya construida, pero sin publicar hasta tener avisos reales: Celdas coloreadas por Franja, con todas las viviendas por defecto y la opción de ver solo casas o solo departamentos, con Zonas, paneles, lista y su parte de la metodología. Se ve una Capa por vez, y con la de costo no se ven los Hechos. El mínimo de avisos se fijó con la primera lectura completa (ADR 0007).
- Capa «Habitabilidad» (spec #4): cruza en cada Celda los Hechos y el precio de todas las viviendas, con tres niveles por dato y nueve colores, y da a cada una un puntaje de 0 a 100 según cuánto pesa cada dato, que elige quien mira, y lista los diez de puntaje más alto. La web la calcula con las dos Capas exportadas, así que aparece solo si hay precios. Describe los dos datos y no recomienda lugares.
- Vocabulario de `GLOSSARY.md`: Hecho, Publicación, Tipo de delito, Gravedad, Núcleo urbano, Capa, Franja, Zona, Barrio, Aviso. En la interfaz, una Celda se llama «hexágono». Interfaz en español rioplatense.
- Nunca se muestran nombres, apodos ni edades, ni el título original del medio.
- La Gravedad es un número público de la taxonomía v1 (1 a 10); el tipo `otro` no tiene.
- Atribución: en el escritorio, completa y siempre visible. En el celular y la tableta se ven siempre «© OpenStreetMap» y «OpenMapTiles», con sus enlaces, y «Fuentes» abre el texto completo (lo decidió el mantenedor el 31/12/2026, #102). El texto completo nombra a OpenStreetMap (ODbL), OpenMapTiles, OpenFreeMap, MapLibre, la fuente del polígono del núcleo, la del censo y las de la Capa elegida: Georef (CC-BY 4.0) en la de seguridad, en la de costo, «avisos publicados en un buscador inmobiliario», y en la de Habitabilidad, las dos. Es la única fuente que se describe por su tipo y no por su nombre (ADR 0007).
- Fuera de alcance: otros factores de habitabilidad (transporte, servicios, escuelas), alquileres, avisos individuales y evolución mensual de los precios.

## Brand Commitments

- Nombre: Habitat Index. No hay logo ni identidad previa.
- No tiene que parecer un portal inmobiliario: no vende, no recomienda ni desaconseja barrios.

## Evidence on Hand

- `evals/golden-set/publications.jsonl`: 326 publicaciones y 263 hechos etiquetados, reales.
- `packages/shared/src/taxonomy.ts`: tipos y gravedades.
- No hay testimonios, métricas de uso ni avales; no inventarlos.

## Product Principles

1. **Trazabilidad:** todo dato llega hasta su fuente original. La única excepción es el precio: se dice de qué tipo es la fuente y cuántos avisos lo respaldan, pero no se nombra la fuente ni se enlaza cada aviso (ADR 0007).
2. **Transparencia:** la metodología es pública y reproducible; la de los precios se puede revisar, pero los avisos con los que se calcula no se publican.
3. **Cobertura honesta:** lo que falta se dice, no se interpola en silencio.
4. **Mostrar, no aconsejar:** la conclusión sobre un barrio la saca quien mira.
