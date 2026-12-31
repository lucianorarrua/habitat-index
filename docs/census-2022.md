# Viviendas del censo 2022

Para cada **Radio censal** del censo 2022 que toca el **Núcleo urbano**, la base guarda su geometría y su cantidad de viviendas. Con eso se decide en qué **Celdas** vive gente.

## Fuente

- **Dataset**: `nlebovits/censo-argentino`, en source.coop. Reúne los datos del censo del INDEC con las geometrías de los radios de Rodriguez y de Grande (CONICET).
- **Archivo**: `https://data.source.coop/nlebovits/censo-argentino/2022/radios.parquet`, un GeoParquet de 62 MB con los 66.502 radios del país, sin credenciales. Es el único que se usa. La ruta que cita la spec del índice de seguridad (`censo-argentino/2022`) ya no existe.
- **Columnas**: la geometría en WGS84, el código del radio (`COD_2022`) y las viviendas (`VIV_TOT_P`). En los 661 radios del núcleo, `VIV_TOT_P` coincide con la suma de los tipos de vivienda del archivo de variables (`census-data.parquet`) del mismo dataset (verificado el 2026-12-24).
- **Versión**: la propia del dataset, no una fecha. `https://data.source.coop/nlebovits/censo-argentino/2022/versions.json` publica la versión vigente y el sha256 de cada archivo. La fuente de verdad de lo que está cargado es `source` en `gran-santa-fe-census-2022.json`; al escribir este documento es la 1.3.1 (publicada el 2026-04-28), con sha256 `b1e88552ee823aeda29a276d733ef762005e0082f79085a7ba9c9f76fce29849`.

## Licencia y atribución

El dataset se contradice: su [README](https://data.source.coop/nlebovits/censo-argentino/README.md) dice [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/), pero su [`collection.json`](https://data.source.coop/nlebovits/censo-argentino/2022/collection.json) dice `proprietary` (leídos el 2026-12-24). El mantenedor decidió seguir el README y dar atribución:

> INDEC / Rodriguez & de Grande (CONICET) / Nissim Lebovits

CC-BY pide además indicar los cambios: acá se eligieron los radios que tocan el núcleo, se dejaron solo el código, las viviendas y la geometría, y las coordenadas se redondearon a 8 decimales (alrededor de un milímetro).

## Qué se guarda

- **677 radios**: los que comparten superficie con el polígono del núcleo. Van con la geometría entera, sin recortar, porque las viviendas se reparten sobre el área total del radio. Por eso hay también radios de municipios vecinos y de Entre Ríos que apenas entran.
- Los **661** que tienen más de la mitad de su área adentro suman **192.429 viviendas**. `apps/pipeline/test/census.test.ts` controla estas cifras contra PostGIS.
- En la base: `census_source` (nombre, atribución, versión y sha256; una fila por núcleo) y `census_tract` (código, viviendas y geometría).

## Celdas no residenciales

Las viviendas de cada radio se reparten de forma pareja sobre su superficie. Una **Celda** es no residencial si la parte que cae dentro del polígono del núcleo tiene menos de `minDwellingsPerKm2` viviendas por km² (10 en Gran Santa Fe). No se pide que tenga cero porque todos los radios del núcleo tienen alguna: en las islas hay entre 0,3 y 4 por km²; en el borde urbano, más de 35. A resolución 9 quedan 3.348 de las 5.296 Celdas.

La superficie del núcleo que no cubre ningún radio cuenta como 0 viviendas, a propósito: el censo no registra ninguna ahí. Esa superficie igual entra en el cálculo, así que baja la densidad de la Celda.

**Límite conocido**: el censo no dice en qué parte del radio están las viviendas, así que un parque, una laguna o una zona industrial dentro de un radio poblado figura como residencial.

## Cómo se genera

```sh
pnpm -F @habitat/pipeline extract-census-tracts   # descarga, verifica el sha256 y regenera el archivo
pnpm -F @habitat/pipeline pipeline seed   # reemplaza los radios y su fuente en la base
```

El script `apps/pipeline/scripts/extract-census-tracts.ts` baja la versión vigente, compara su sha256 con el de `versions.json` (si no coincide, falla sin escribir nada) y escribe `apps/pipeline/src/urban-areas/infrastructure/gran-santa-fe-census-2022.json`, con un radio por línea.

Hay que correrlo de nuevo si cambia el polígono del núcleo (`docs/gran-santa-fe-urban-area.md`), porque de él depende qué radios entran. Si la versión nueva o el polígono cambian las cifras, el test lo marca: hay que revisarlas y actualizarlas ahí y en este documento.
