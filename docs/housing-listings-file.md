# Archivo de avisos

De acá sale la **Capa** del **Índice de costo de vivienda**: un archivo JSON con los **Avisos** de venta activos el día en que se leyeron. Lo recibe este comando:

```sh
pnpm -F @habitat/pipeline pipeline housing-cost <archivo.json>
```

Lo arma un lector que vive en un repo aparte y privado, porque su código dejaría ver cuál es la fuente, que no se nombra (ADR 0007). **Los avisos no se publican ni se suben al repo:** el archivo se guarda afuera. A la web solo llegan la mediana y la cantidad de avisos de cada **Celda**. Las reglas del cálculo están en la ADR 0007.

## Formato

```json
{
  "version": 1,
  "source": "synthetic",
  "readOn": "2026-12-26",
  "expectedCount": 2,
  "listings": [
    { "propertyType": "house", "price": 95000, "currency": "USD", "coveredM2": 110, "location": [-60.7, -31.63] },
    { "propertyType": "ph", "price": 60000, "currency": "USD", "coveredM2": null, "location": [-60.71, -31.64] }
  ]
}
```

Los dos avisos del ejemplo son inventados.

| Campo | Qué es |
|---|---|
| `version` | La versión de este formato: `1` |
| `source` | `property_search` si son avisos publicados en un buscador inmobiliario; `synthetic` si son inventados |
| `readOn` | El día en que se leyeron, `AAAA-MM-DD`. De ahí salen el día («Precios al…») y el mes que muestra la web. No puede ser futuro |
| `expectedCount` | Cuántos avisos en total dice la fuente que hay para lo que se leyó. Un entero mayor que 0. Es obligatorio con `property_search` y opcional con `synthetic` |
| `propertyType` | `house`, `apartment`, `ph` o, para lo que no es una vivienda, `other` |
| `price` | El precio pedido de venta, tal como está publicado. Los de relleno, como 111.111, van igual: los descarta el cálculo (ADR 0007) |
| `currency` | El código ISO de la moneda. Solo cuentan los que están en `USD`: los demás no se convierten |
| `coveredM2` | Los m² cubiertos, o `null` si el aviso no los dice. El campo va siempre |
| `location` | `[longitud, latitud]`, aproximada |

Cualquier otro campo se ignora: conviene no guardar lo que no se usa, como la dirección, el texto o los datos de quien publica.

## Qué pasa si algo está mal

- **Un aviso mal formado** no cuenta, y el comando dice cuántos hay y, de los primeros 20, su fila (la primera es la 1) y el motivo.
- **Más de un 10 % mal formados** es un error: lo más probable es que haya cambiado el origen, y el precio saldría de una parte de los avisos.
- **Una lectura incompleta** es un error: si las filas de `listings`, con las mal formadas incluidas, son menos del 95 % de `expectedCount`, el comando dice cuántas se leyeron y cuántas se esperaban. El margen es por los avisos que se dan de baja durante la lectura. Hay que volver a leerlos todos.
- **También son errores** un archivo que no se puede leer o no tiene este formato, y uno con el que ninguna Celda llega al mínimo de avisos; en este caso, el error dice por qué quedó afuera cada uno.

Con cualquier error, la exportación anterior queda como estaba.

`analyze-housing-cost`, que mide qué mínimo de avisos conviene, lee el mismo archivo y lo rechaza por los mismos motivos.

## Avisos inventados, para desarrollo

```sh
pnpm -F @habitat/pipeline fake-listings ~/habitat-listings/fake.json
```

Escribe siempre los mismos avisos, con `source: "synthetic"`. Esa marca pasa a la Capa: la web avisa sobre el mapa que los precios son inventados, y `pnpm publish:pages` se niega a publicarlos. Para volver a ver la web sin precios, alcanza con borrar `apps/web/public/data/gran-santa-fe/housing-cost-layer.json`.
