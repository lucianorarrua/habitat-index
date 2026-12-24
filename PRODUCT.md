# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primario: quien busca dónde vivir en Gran Santa Fe. Compara barrios antes de mudarse, alquilar o comprar; mira con tiempo, vuelve varias veces y alterna entre celular y escritorio.

## Product Purpose

Muestra en un mapa dónde ocurrieron los **Hechos** que publicaron los medios locales, con su tipo, gravedad, fecha y lugar, y el enlace a cada **Publicación** que los respalda. Existe porque los datos oficiales no bajan del departamento y lo que sí tiene lugar y fecha está disperso en cientos de notas. Funciona si alguien puede mirar un lugar, entender qué pasó ahí y comprobarlo en la fuente.

## Positioning

Cada Hecho del mapa está ubicado en una dirección o una intersección y abre todas las publicaciones que lo cuentan. Cuando hay muchos cerca se muestran agrupados y se separan al acercarse. Un mismo hecho contado por varios medios aparece una sola vez.

## Operating Context

- Los datos son archivos estáticos por **Núcleo urbano** que exporta el pipeline: el mapa muestra la última exportación, no tiempo real (ADR 0003).
- Un Hecho ubicado solo por calle o barrio se exporta, pero no lleva marcador.
- Los Hechos pendientes de revisión no se exportan.

## Capabilities and Constraints

- Primera UI (#10): mapa, marcadores, detalle, atribución, y filtros por período y por tipo de delito. Los filtros los sumó el mantenedor al alcance del ticket.
- Vocabulario de `GLOSSARY.md`: Hecho, Publicación, Tipo de delito, Gravedad, Núcleo urbano. Interfaz en español rioplatense.
- Nunca se muestran nombres, apodos ni edades, ni el título original del medio.
- La Gravedad es un número público de la taxonomía v1 (1 a 10); el tipo `otro` no tiene.
- Atribución siempre visible: Georef (CC-BY 4.0), OpenStreetMap (ODbL) y la fuente del polígono del núcleo.
- Fuera de alcance: celdas, índices, franjas, zonas y capa de vivienda.

## Brand Commitments

- Nombre: Habitat Index. No hay logo ni identidad previa.
- No tiene que parecer un portal inmobiliario: no vende, no recomienda ni desaconseja barrios.

## Evidence on Hand

- `evals/golden-set/publicaciones.jsonl`: 326 publicaciones y 263 hechos etiquetados, reales.
- `packages/shared/src/taxonomy.ts`: tipos y gravedades.
- No hay testimonios, métricas de uso ni avales; no inventarlos.

## Product Principles

1. **Trazabilidad:** todo dato llega hasta su fuente original.
2. **Transparencia:** la metodología es pública y reproducible.
3. **Cobertura honesta:** lo que falta se dice, no se interpola en silencio.
4. **Mostrar, no aconsejar:** la conclusión sobre un barrio la saca quien mira.
