# Núcleo Gran Santa Fe

**Núcleo urbano** formado por la ciudad de Santa Fe de la Vera Cruz y Santo Tomé. El polígono vive en `apps/pipeline/src/nucleos/infrastructure/gran-santa-fe.ts` y se carga en la base con `pnpm -F @habitat/pipeline pipeline sembrar`.

## Qué abarcan los ejidos

- **Santa Fe**: el ejido municipal incluye, además del casco urbano entre el río Salado y la laguna Setúbal, los distritos de la costa sobre la ruta 168 y la ruta 1: **Alto Verde**, **La Guardia** y **Colastiné** (Norte y Sur). Por el norte limita con Recreo y Monte Vera; por el este, con San José del Rincón.
- **Santo Tomé**: municipio propio, al oeste del río Salado, unido a Santa Fe por los puentes Carretero y de la autopista. Por el sur limita con Sauce Viejo.

Quedan afuera **Recreo**, **Monte Vera**, **San José del Rincón**, **Sauce Viejo** y **Paraná** (otra provincia, del otro lado del río).

## Cómo se trazó el polígono

Es un único polígono, trazado a mano sobre la mancha urbana de ambos ejidos y no sobre los límites legales completos: deja afuera islas, bañados y campo que no tienen viviendas. Es una aproximación de pocos vértices, suficiente para decidir pertenencia en el esqueleto; se reemplaza por el límite oficial recortado a la mancha urbana cuando se incorpore una fuente cartográfica (IGN o el SIG municipal).

Los tests de `apps/pipeline/test/nucleos.test.ts` fijan puntos conocidos: el centro de Santa Fe, Colastiné, La Guardia, Alto Verde y Santo Tomé quedan adentro; Recreo y Paraná quedan afuera.
