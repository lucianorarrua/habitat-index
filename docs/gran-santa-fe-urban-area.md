# Núcleo Gran Santa Fe

**Núcleo urbano** formado por los municipios de Santa Fe de la Vera Cruz y Santo Tomé. Su polígono es la unión de los dos límites municipales que publica el Instituto Geográfico Nacional (IGN).

## Qué abarca

- **Santa Fe**: el municipio incluye, además del casco urbano entre el río Salado y la laguna Setúbal, los distritos de la costa sobre la ruta 168 y la ruta 1: **Alto Verde**, **La Guardia** y **Colastiné** (Norte y Sur), y las islas y bañados del este. Por el norte limita con Recreo y Monte Vera; por el este, con San José del Rincón.
- **Santo Tomé**: municipio propio, al oeste del río Salado, unido a Santa Fe por los puentes Carretero y de la autopista. Por el sur limita con Sauce Viejo.

Quedan afuera **Recreo**, **Monte Vera**, **San José del Rincón**, **Sauce Viejo** y **Paraná** (otra provincia, del otro lado del río).

El polígono sigue el límite legal completo de los dos municipios, no la mancha urbana: incluye islas, bañados y campo casi sin viviendas, y un hecho ubicado ahí cuenta como del núcleo. Las **Celdas** de esas zonas tienen menos de 10 viviendas por km² según el censo, así que se tratan como **Celdas no residenciales** (ver `docs/census-2022.md`).

## Qué localidades incluye cada ciudad

Las notas nombran la localidad de muchas maneras: un **Hecho** de Colastiné puede decir "Colastiné" o "Santa Fe". La lista de lo que pertenece a cada ciudad está una sola vez, en `apps/pipeline/src/urban-areas/infrastructure/gran-santa-fe-places.ts` (`GRAN_SANTA_FE_CITIES`), y la usan la ubicación y la comparación de **Hechos**:

- **Santa Fe** incluye los distritos de la costa (Colastiné, Alto Verde, La Guardia) y sus barrios. **Santo Tomé** es otra ciudad, con los suyos: un **Hecho** de una no se compara por localidad con uno de la otra.
- Un **distrito** no se confunde con otra ciudad, así que alcanza para buscar el lugar en Santa Fe. Un **barrio** nombrado como localidad puede ser también una ciudad de otro lado ("San Lorenzo", "Abasto"): no alcanza para ubicarlo en Santa Fe ni para descartarlo, y el **Hecho** queda pendiente.
- Los barrios son los que dibuja OpenStreetMap en la ciudad más los que aparecen en las notas guardadas (2026-12-30). Si una nota nombra uno que falta, hay que agregarlo.
- Un nombre que existe en las dos ciudades ("Loyola", "Sargento Cabral") va en las dos listas: dado como localidad puede ser cualquiera de ellas, salvo que la nota diga cuál ("Loyola, Santo Tomé"). Su punto es siempre el de una sola ciudad: el "Loyola" de la lista no ubica un **Hecho** de Santo Tomé, ni uno sin localidad, que puede ser de cualquiera de las dos.

El mismo archivo tiene los lugares que Georef y Photon no conocen o ubican mal (`GRAN_SANTA_FE_PLACES`), cada uno con el origen de su punto: OpenStreetMap, o una dirección que las notas ubican ahí y que Georef conoce. También tiene las esquinas que Georef no encuentra, por sus dos calles, con el punto donde se cruzan en OpenStreetMap. Un **barrio** de la lista se reconoce por su nombre entero ("Barranquitas Oeste" no es "Barranquitas"), y un lugar, como un hospital o un estadio, cuando la nota lo menciona. Lo que la nota nombra solo como referencia no cuenta: si da el **barrio** del **Hecho**, no se busca otro en el texto del lugar ("barrio Candioti Norte, cerca de barrio Barranquitas"), y si ese texto también nombra el **barrio** dado, no se usa el lugar ("barrio Candioti Norte, a diez cuadras del Parque del Sur"). Tampoco se usa si el texto sigue con el nombre de otra localidad ("Terminal de Ómnibus de Rosario"). Tampoco si antes da una distancia o un tramo ("a veinte cuadras del Hospital Cullen", "entre el Puente Oroño y ChangoMás") o si el lugar solo dice dónde queda un barrio ("barrio ubicado detrás del hospital Sayago"), ni si el texto nombra dos lugares de la lista a más de 300 m uno del otro: no dice en cuál fue. Un nombre que se repite en otras ciudades ("Plaza España", "Hospital Italiano", "Casa de Gobierno") va marcado con `isCommonName`: vale solo si el **Hecho** dice la localidad.

Se agrega uno cuando su punto se puede verificar y, además, un **Hecho** guardado quedaría sin ubicar por él o aparece seguido en las notas. Quedaron afuera, revisados el 2026-12-27, el 2026-12-30 y el 2026-12-31:

- **Más de un lugar con ese nombre**: "Nueva Esperanza" (las notas ubican uno sobre la ruta 168, entre El Pozo y La Guardia, y otro en el norte, a más de 8 km), "Escuela Bolivia", "Escuela Normal" y "Liceo Municipal" (más de un edificio), los supermercados con varios locales, el Puente Carretero cuando no se sabe de qué lado (sus dos cabeceras están en la lista, una por ciudad) y "Colastiné" a secas (puede ser Norte o Sur, a 4 km uno del otro, y las direcciones que dan las notas se reparten a lo largo de la ruta 1).
- **Fuera del área**: "Villa California" y "La Loma", que las notas ponen en San José del Rincón. Las 10 ubicaciones guardadas de Villa California con esa localidad caen fuera del polígono.
- **Sin un punto verificable**: "La Nueva Tablada" (OpenStreetMap solo tiene La Vieja Tablada, y las notas dan manzanas, no calles), el Club Los Piratitas de Santo Tomé, la Villa Olímpica y la Bajada Di Stéfano. Del Jockey Club, OpenStreetMap tiene la cancha de golf, y las notas hablan de su acceso por la Circunvalación.
- **No son un punto**: "la Costanera" y la Circunvalación Oeste (miden kilómetros), el macrocentro y el microcentro (sin límite claro) y la Estación Sur (las notas nombran su jurisdicción, no el edificio).

La lista de cada ciudad también dice qué calles nombran las notas de una manera que Georef no conoce (`streets`): en Santa Fe, "Bulevar" a secas puede ser Gálvez o Pellegrini, así que vale solo si la otra calle o la altura existe en uno de los dos.

Un **barrio** partido en dos que se tocan, como Loyola o Candioti, sí tiene punto: una dirección que las notas ubican en él, entre las dos partes.

El punto de **Punta Norte** es aproximado. De las 7 direcciones y esquinas que las notas ponen ahí, 3 caen a menos de 250 m del punto ("Doldán y Azopardo", que es el punto mismo, y otras dos) y 4 a unos 1,3, 1,5, 2,4 y 5,7 km.

## Fuente

- **Servicio**: WFS del IGN, `https://wms.ign.gob.ar/geoserver/wfs` (WFS 1.1.0, salida GeoJSON en EPSG:4326).
- **Capa**: `ign:municipio` (MultiPolygon). Cada polígono trae como origen (`fdc`) el Servicio de Catastro e Información Territorial de la provincia de Santa Fe.
- **Municipios**, filtrados por el código `in1` y nunca por nombre, porque hay otro Santo Tomé en Corrientes (`in1` 180448). Los códigos coinciden con los ids de la API Georef.

| Municipio | `in1` | Uso |
|---|---|---|
| Santa Fe | 820147 | Núcleo |
| Santo Tomé | 820154 | Núcleo |
| Recreo | 820142 | Test de borde |
| San José del Rincón | 820143 | Test de borde |
| Sauce Viejo | 820158 | Test de borde |
| Monte Vera | 823001 | Test de borde |

- **Versión**: la fecha de descarga. Los datos del IGN no traen fecha de vigencia, así que la descarga es la versión. La fuente de verdad es `downloadedOn` en `gran-santa-fe.json`, que el script escribe en cada descarga; la versión vigente al escribir este documento es la del 2026-12-07.
- **Licencia**: [Términos y Condiciones de Uso del IGN](https://www.ign.gob.ar/descargas/tyc1.html) (licencia propia del IGN, no Creative Commons; leídos el 2026-12-07). Permiten copiar, modificar, combinar y redistribuir los datos y sus obras derivadas, siempre que se compartan de manera libre y gratuita, se cite la fuente, se mencione la fecha de los datos originales en los productos derivados y no se sugiera que el IGN participa, patrocina o apoya el uso. El uso comercial solo se permite en obras derivadas que usen la información como insumo de un producto nuevo. Por eso la geometría se versiona en el repositorio. Los PDF de «licencia de uso» de la página [Capas SIG](https://www.ign.gob.ar/NuestrasActividades/InformacionGeoespacial/CapasSIG) (por ejemplo, [Argentina Continental – QGIS](https://www.ign.gob.ar/archivos/sig250/Instrucciones-y-licencia-de-uso_Continental_QGIS.pdf), de 2017) son los de las plantillas de mapa base: repiten la atribución y la distribución libre y gratuita, y agregan que no se altere la información descargada, para no romper la normalización de la plantilla. La unión no modifica ningún límite exterior de los municipios: solo quita el borde interno entre Santa Fe y Santo Tomé.
- **Atribución** (texto exigido): «FUENTE: Instituto Geográfico Nacional de la República Argentina», con la fecha de descarga (`downloadedOn`).

## Cómo se genera

El script `apps/pipeline/scripts/trace-gran-santa-fe.ts` descarga los seis municipios del WFS y escribe dos archivos:

- `apps/pipeline/src/urban-areas/infrastructure/gran-santa-fe.json`: la unión de Santa Fe y Santo Tomé, un único polígono porque comparten el borde del río Salado. Es la geometría de `GRAN_SANTA_FE`.
- `apps/pipeline/test/fixtures/gran-santa-fe-neighbors.json`: Recreo, San José del Rincón, Sauce Viejo y Monte Vera, solo para los tests de borde.

Ambos archivos llevan la fuente, la capa, la fecha de descarga y la atribución. Al cargar el núcleo (`seed`), la atribución y la fecha de descarga se guardan con el polígono en `urban_area` (`source_name`, `source_attribution`, `source_version`); `export` las escribe en `urban-area.json`, junto a `incidents.json`, y la web muestra en la atribución del mapa el texto de atribución completo con la fecha de descarga entre paréntesis. Para actualizar la geometría:

```sh
pnpm -F @habitat/pipeline trace-gran-santa-fe   # descarga y regenera los dos archivos
pnpm -F @habitat/pipeline extract-census-tracts   # vuelve a elegir los radios del censo que tocan el polígono (docs/census-2022.md)
pnpm -F @habitat/pipeline pipeline seed   # reemplaza el polígono y su fuente en la base
pnpm -F @habitat/pipeline pipeline export   # vuelve a exportar urban-area.json con la versión nueva
```

## Tests

`apps/pipeline/test/urban-areas.test.ts` fija puntos conocidos. El centro de Santa Fe, Colastiné, La Guardia, Alto Verde, Santo Tomé y su extremo oeste quedan adentro. Paraná queda afuera. Recreo, San José del Rincón, Sauce Viejo y Monte Vera quedan afuera, y cada punto se verifica primero contra el límite IGN de su propio municipio, para que no pueda pasar el test por caer en otro lado.

## Otras fuentes

- **IDESF** (provincia): el WMS `https://aswe.santafe.gov.ar/idesf/wms` publica la capa `rmyc_municipios_comunas` con los mismos municipios. Sirve para un chequeo cruzado punto por punto (`GetFeatureInfo`), pero la descarga vectorial está restringida a la Administración Pública Provincial y no hay WFS público.
- **Ordenanzas 11513 y 11859** del Concejo de Santa Fe ([11513](https://web.archive.org/web/20240802213219/https://www.concejosantafe.gov.ar/wp-content/uploads/Ordenanza/Ordenanza_11513.pdf), [11859](https://web.archive.org/web/20240806003350/https://www.concejosantafe.gov.ar/wp-content/uploads/Ordenanza/Ordenanza_11859.pdf), copias en Wayback Machine): dividen la ciudad en distritos y fijan los límites del Distrito La Costa. Son límites de distritos administrativos, no del ejido.
- **OpenStreetMap**: respaldo solo si el IGN deja de servir.
