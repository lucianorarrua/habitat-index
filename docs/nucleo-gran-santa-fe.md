# Núcleo Gran Santa Fe

**Núcleo urbano** formado por la ciudad de Santa Fe de la Vera Cruz y Santo Tomé. El polígono vive en `apps/pipeline/src/urban-areas/infrastructure/gran-santa-fe.ts` y se carga en la base con `pnpm -F @habitat/pipeline pipeline seed`.

## Qué abarcan los ejidos

- **Santa Fe**: el ejido municipal incluye, además del casco urbano entre el río Salado y la laguna Setúbal, los distritos de la costa sobre la ruta 168 y la ruta 1: **Alto Verde**, **La Guardia** y **Colastiné** (Norte y Sur). Por el norte limita con Recreo y Monte Vera; por el este, con San José del Rincón.
- **Santo Tomé**: municipio propio, al oeste del río Salado, unido a Santa Fe por los puentes Carretero y de la autopista. Por el sur limita con Sauce Viejo.

Quedan afuera **Recreo**, **Monte Vera**, **San José del Rincón**, **Sauce Viejo** y **Paraná** (otra provincia, del otro lado del río).

## Fuentes consultadas

Consultadas el 2026-12-02. Ninguna da todavía el límite legal como geometría descargable; el polígono sigue siendo una aproximación a mano (ver abajo).

- **Santa Fe, distritos de la costa**: la Municipalidad de Santa Fe incluye Alto Verde, La Guardia y Colastiné Norte en su **Distrito La Costa** ([folleto municipal del Distrito La Costa](https://santafeciudad.gov.ar/wp-content/uploads/2026/06/Distrito-La-Costa.pdf)). Confirma que la costa es parte del municipio, no su límite exacto.
- **Santa Fe, límites de los distritos**: las Ordenanzas 11513 (división en ocho distritos) y 11859 (límites del Distrito La Costa) del Concejo Municipal aparecen en el sitio del Concejo (`concejosantafe.gov.ar`), pero sus PDF no se pudieron abrir al consultarlos: **sin fuente verificada todavía**.
- **Provincia (IDESF)**: la [Infraestructura de Datos Espaciales de Santa Fe](https://www.santafe.gob.ar/idesf/geoportal/paginas/la-idesf) publica capas base descargables con metadatos (límite provincial, departamentos, distritos). Es la fuente candidata para reemplazar el polígono; todavía no se descargó ni se comparó con el trazado.
- **Santo Tomé**: **sin fuente verificada todavía**. No se encontró en un sitio oficial (Municipalidad o Concejo de Santo Tomé) la ordenanza o el plano que fije su ejido ni el límite con Sauce Viejo.
- **Recreo, Monte Vera, San José del Rincón y Paraná**: quedan afuera por la mancha urbana; **sin fuente verificada todavía** para sus límites con Santa Fe.

## Cómo se trazó el polígono

Es un único polígono, trazado a mano sobre la mancha urbana de ambos ejidos y no sobre los límites legales completos: deja afuera islas, bañados y campo que no tienen viviendas. Es una aproximación de pocos vértices, suficiente para decidir pertenencia en el esqueleto; se reemplaza por el límite oficial recortado a la mancha urbana cuando se incorpore una fuente cartográfica (IGN o el SIG municipal).

Los tests de `apps/pipeline/test/urban-areas.test.ts` fijan puntos conocidos: el centro de Santa Fe, Colastiné, La Guardia, Alto Verde y Santo Tomé quedan adentro; Recreo y Paraná quedan afuera.
