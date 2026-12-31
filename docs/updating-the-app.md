# Actualizar la app

Paso a paso para traer datos nuevos y volver a publicar el mapa en <https://lucianorarrua.github.io/habitat-index/>. El detalle de cada comando está en el [README](../README.md#desarrollo).

- [Con un solo comando](#con-un-solo-comando): `pnpm refresh`, para el día a día.
- [A. Actualización habitual](#a-actualización-habitual): lo mismo, paso a paso y a mano.
- [B. Carga histórica de 24 meses](#b-carga-histórica-de-24-meses): una sola vez, para [#11](https://github.com/lucianorarrua/habitat-index/issues/11).
- [C. Precios de vivienda](#c-precios-de-vivienda): una vez por mes.

## Con un solo comando

En el checkout principal, en `main` y sin cambios ni commits sin subir, con la base levantada (`docker compose --profile local start db`) y el `worker` frenado:

```sh
pnpm refresh
```

Trae `main`, hace el backup, corre `setup`, busca las Publicaciones nuevas, las procesa con los modelos de `.env.local`, actualiza los precios si les toca, muestra un resumen y publica. Al empezar muestra el modelo de cada etapa y pregunta si tiene que consultar antes de publicar (`ask`) o seguir solo hasta el final (`auto`). Con estas opciones no pregunta:

- `--ask` o `--auto`: la respuesta a esa pregunta. Sin una terminal donde preguntar, solo corre con `--auto`.
- `--prices` actualiza los precios aunque no les toque, y `--no-prices` los deja como están.

Lo que conviene saber:

- **Si algo falla, se corta, dice en qué paso y no publica.** Al volver a correrlo, sigue desde lo que ya estaba hecho. Hay dos excepciones que no lo cortan, y el resumen las dice: un feed que no se pudo escanear, que deja quieta la fecha de los Hechos, y los precios. También dice cuántas Publicaciones faltan porque no se pudo leer su página, y cuántas no pudo responder el modelo, que no se reintentan.
- **Se lo puede frenar con Ctrl+C.** Espera a que termine lo que está corriendo antes de soltar el bloqueo. Si tarda, un segundo Ctrl+C se lo pide de nuevo.
- **Si se llega al límite de la suscripción de Claude,** se corta y no publica: hay que volver a correrlo cuando se renueve.
- **Precios:** se actualizan cuando los de este checkout se leyeron hace más de 15 días. Los avisos los trae el programa de `LISTINGS_COMMAND`, en `.env.local`: recibe la ruta del archivo a escribir ([formato](housing-listings-file.md)) y termina con 0 si lo escribió. Puede tardar unos minutos, y sus mensajes se ven en la terminal. Al empezar avisa si parece que no está o que no se puede ejecutar, pero igual lo intenta. Si falta o falla, se publican igual los Hechos, con los precios anteriores mientras [no hayan vencido](#cuándo-vencen-los-precios). Los que ya no se pueden publicar quedan aparte, en `.ignore/refresh/`. En ese caso, si no hay otros nuevos y los publicados tienen precios, `--auto` no publica, tampoco en las corridas siguientes, hasta que se publique una vez sin precios con `--ask` o se consigan precios nuevos.
- **Si el resultado es raro,** con `--auto` no publica y termina con error. Con `--ask` lo avisa antes de preguntar. Es raro que haya más de un 10 % menos de Hechos o de Celdas con precio que en lo publicado, que los Hechos o los precios sean de una fecha anterior a la publicada, o que no se haya podido escanear ningún feed.
- **Backups:** van a `.ignore/backups/`, con un nombre que empieza con `refresh-`. Cada uno tarda unos 5 minutos y ocupa cerca de 2 GB. Quedan los últimos 5 y el primero de cada mes. Los demás se borran después de comprobar que el nuevo se puede leer entero. Los archivos con otro nombre no se tocan. Para volver a uno, [abajo](#backup-de-la-base).
- **No corre dos veces a la vez,** ni junto con el `worker`, `backfill` o `reprocess`.
- **Los pendientes de revisar** no los resuelve: dice cuántos hay, y se resuelven con el [paso 4](#a-actualización-habitual) de los pasos a mano.

Lo que sigue son los pasos a mano, para hacer solo una parte o para cuando el comando no alcanza.

## Antes de empezar

- **Todo se corre en el checkout principal, en `main`.** `pnpm publish:pages` publica el código y los datos exportados del checkout donde corre. Si los comandos se corren en un worktree, la exportación queda en ese worktree, y desde el principal se publicarían datos viejos.
- **Lo publicado es público.** Cualquiera puede ver y copiar los datos: conviene mirar el mapa antes de publicar.
- **`scan` y `worker` no arrancan si `.env.local` tiene un modelo `claude-code:` o `:batch`.** No hace falta editar el archivo: alcanza con vaciar esas variables solo para ese comando, como hacen los pasos de abajo. `.env.local` queda igual, y `assess` y `backfill` siguen usando los modelos de ahí.

  Vacías, las variables `LLM_` toman el valor por defecto, y el del clasificador, el extractor y el juez es de pago. Por eso se vacía también la clave: así `scan` y `worker` solo guardan las Publicaciones, sin gastar. Los jobs que iban a leerlas con el modelo fallan, y es lo esperado: esas Publicaciones quedan esperando a `assess`.

- **La carga histórica va con el Photon local.** `backfill` hace miles de consultas, y el Photon público bloquea a quien abusa. Para la actualización habitual no hace falta. Cómo prenderlo, [abajo](#photon-local-para-los-trabajos-grandes).

### Photon local, para los trabajos grandes

Después de actualizar el repo, si ya se lo había usado antes, rehacer la imagen: los comandos de abajo usan la que ya existe, aunque `docker/photon/` haya cambiado. Los datos importados no se pierden.

```sh
docker compose --profile photon build photon
```

La primera vez, importar los datos (baja 1,1 GB, tarda cerca de media hora y necesita 5 GB de disco y 3 GB de memoria libres):

```sh
docker compose --profile photon run --rm photon import
```

Cada vez, prenderlo antes del trabajo, ponerle la dirección adelante a cada comando y apagarlo al final:

```sh
docker compose --profile photon up -d --wait photon
PHOTON_URL=http://127.0.0.1:2322 pnpm -F @habitat/pipeline pipeline backfill
docker compose --profile photon stop photon
```

- **`reprocess` y `calibrate-dedup`** también se pueden correr así, con la misma variable adelante (en `reprocess`, también al aplicar: `reprocess apply`). Pero el local no ubica siempre igual que el público, y `reprocess` propondría mover Hechos por eso: mientras sean unos cientos, conviene el público, que tarda unos 10 minutos la primera vez y nada las siguientes.
- Si el Photon local está apagado, el pipeline no usa el público: los Hechos que ningún otro geocodificador ubica quedan esperando, y se ubican al volver a correr el comando con el local prendido. Otros pueden quedar ubicados solo por el barrio, y esos no se vuelven a buscar solos: se corrigen con `reprocess` y `reprocess apply`, con la misma `PHOTON_URL`.

El detalle y lo medido están en «Photon local» del [README](../README.md#desarrollo).

### Backup de la base

Con la base levantada (si no lo está, `docker compose --profile local start db`), y fuera del repo, porque un archivo nuevo adentro impide publicar:

```sh
mkdir -p ~/habitat-backups
docker compose --profile local exec -T db pg_dump -U habitat -Fc habitat > ~/habitat-backups/habitat-$(date +%F-%H%M).dump
```

Los que hace `pnpm refresh` están en `.ignore/backups/`. Para volver a un backup, con el `worker` frenado. **Borra la base actual** y la reemplaza por la del archivo:

```sh
docker compose --profile local exec -T db dropdb -U habitat --force habitat
docker compose --profile local exec -T db createdb -U habitat habitat
docker compose --profile local exec -T db pg_restore -U habitat -d habitat --exit-on-error < ~/habitat-backups/<archivo>.dump
```

## A. Actualización habitual

1. **Traer `main`:**

   ```sh
   git switch main && git pull --ff-only
   ```

   **Hacer el [backup](#backup-de-la-base)** y recién después correr `setup`, que aplica las migraciones y carga las Fuentes nuevas:

   ```sh
   pnpm install
   pnpm -F @habitat/pipeline pipeline setup
   ```

2. **Buscar Publicaciones nuevas:**

   ```sh
   LLM_FILTER= LLM_CLASSIFIER= LLM_EXTRACTOR= LLM_DEDUPLICATOR= ANTHROPIC_API_KEY= pnpm -F @habitat/pipeline pipeline scan
   ```

   Al final dice cómo terminó cada feed:

   - `reached_end`: se leyó hasta lo último publicado.
   - `stopped_short`: frenó en su tope y puede quedar más. Pasa con LT10, que recorre hasta 300 IDs por corrida, unos tres días.
   - `failed`: falló, y dice por qué.

   Debajo están los comandos para repetir los que no llegaron al final, por ejemplo `scan 'https://www.lt10.com.ar/noticia/{id}--x'`. Correrlos con las mismas variables vacías adelante, hasta que cada uno diga `reached_end`.

   La fecha de un feed es la del comienzo de su último escaneo que llegó al final, aunque no haya encontrado nada. Uno que frena antes o falla no la mueve. La web dice «Hechos al…» con la del feed más atrasado, y no la muestra mientras a alguno le falte, por ejemplo a uno recién agregado. Para ver la de cada uno, `lastScannedAt` en `pnpm -F @habitat/pipeline pipeline backfill summary`, que solo lee.

3. **Procesarlas de a 20,** y repetir hasta que diga `Assessed 0`, antes de publicar (si además dice `deferred`, no terminó: se gastó el techo mensual):

   ```sh
   pnpm -F @habitat/pipeline pipeline assess 20
   ```

   La fecha de los Hechos dice hasta cuándo se buscaron las Publicaciones, no que ya estén procesadas: si quedan sin procesar, el mapa muestra una fecha al día a la que le faltan Hechos. Por eso cada exportación avisa cuántas Publicaciones actuales faltan (`current Publications are not assessed yet`).

   Con `claude-code:` usa la suscripción de Claude: conviene mirar `/usage` entre tandas. Al terminar, cada corrida ubica los Hechos, une los duplicados y exporta. Si frena antes, por ejemplo por el límite de la suscripción, no llega a hacerlo: hay que volver a correrla cuando se renueve o, para publicar lo que ya se extrajo, correr `pnpm -F @habitat/pipeline pipeline place`, que también usa el modelo para los duplicados.

4. **Revisar los pendientes,** que no salen en el mapa hasta que se los resuelve:

   ```sh
   pnpm -F @habitat/pipeline pipeline pending
   pnpm -F @habitat/pipeline pipeline resolve <id> confirm   # o dismiss, merge <id-destino>, locate <lon> <lat>
   ```

   Unir dos Hechos (`merge`) no se puede deshacer. A uno sin ubicación o sin fecha conocida no se lo puede confirmar: el comando dice qué hacer. No hace falta resolverlos todos para publicar.

5. **Mirar el mapa** en <http://localhost:5173>. `pnpm dev` vuelve a exportar al arrancar; se frena con Ctrl+C.

   ```sh
   pnpm dev
   ```

6. **Publicar:**

   ```sh
   pnpm publish:pages
   ```

   Muestra, además de `scannedOn` y `readOn`, que son las fechas que se ven en la web, la de exportación de cada archivo: tiene que ser la de hoy, salvo la de `housing-cost-layer.json`, que es la del último [cálculo de los precios](#c-precios-de-vivienda). No publica si hay cambios sin commitear, o si falta algún archivo de datos o no es válido. El de los precios puede faltar: sin él, el sitio sale solo con la Capa de seguridad, aunque el publicado antes los tuviera. Si está pero los precios [vencieron](#cuándo-vencen-los-precios) o se calcularon con otra grilla que la Capa de seguridad, no publica nada. Si nada cambió desde la última vez, lo dice y no sube nada.

   Si el error dice `it was exported in another format`, el archivo es de una versión anterior: el mismo mensaje da el comando para volver a exportarlo. El de los precios necesita otra vez el archivo de avisos.

   Si una exportación se cortó de golpe y dejó un archivo `.tmp` en `apps/web/public/data/`, se puede borrar: con un archivo que no espera, no publica.

7. **Abrir <https://lucianorarrua.github.io/habitat-index/>** uno o dos minutos después y mirar las fechas debajo del nombre, «Hechos al 31 dic · Precios al 31 dic»: hasta qué día se buscaron los Hechos y qué día se leyeron los avisos. Volver a exportar no las cambia. En los archivos son `scannedOn`, de `incidents.json`, y `readOn`, de `housing-cost-layer.json`.

### Qué pasa con lo publicado antes

La rama `gh-pages` tiene un solo commit, sin historial: cada corrida que sube algo crea uno nuevo, sin padre, y reemplaza al anterior con un push forzado. No se puede volver a una versión anterior desde esa rama; hay que publicarla de nuevo, con los datos de un backup si hace falta. Tampoco es un borrado inmediato: GitHub puede seguir mostrando el commit viejo por su SHA durante un tiempo.

Si alguien más publicó en el medio, el push se rechaza en vez de pisarlo: hay que volver a correr el comando.

## B. Carga histórica de 24 meses

Cubre las Publicaciones del 2024-12-01 al 2026-11-30. Se corre una sola vez, porque lo ya procesado no se rehace si después cambian los modelos o la taxonomía. Terminó el 2026-12-30, con 60.386 Publicaciones procesadas: los pasos quedan para repetirla en otra base. Antes de empezar, correr el chequeo de Fuentes sobre los 24 meses, que tarda cerca de media hora y no toca la base:

```sh
pnpm -F @habitat/pipeline check-sources --history
```

Si termina con algún `failure`, o avisa de una sección que falta, resolverlo antes de seguir (skill `/check-sources`): si no, se bajan dos años con una sección equivocada.

1. **Elegir los modelos y el presupuesto** en `.env.local`. `backfill` no arranca sin `LLM_CLASSIFIER` y `LLM_EXTRACTOR`; el README explica cómo compararlos con `evaluate`.
   - Con clave de API, conviene `:batch` en esos dos (mitad de precio). `BACKFILL_BUDGET_USD` es lo máximo que puede gastar la carga en total: 10 USD si está vacío, 50 como mucho.
   - Con `claude-code:`, el costo se registra como 0 y ese presupuesto no la frena: solo el límite de la suscripción. Si la cuenta tiene activados los créditos de uso (`/usage-credits`), sigue de largo y eso sí se cobra.

2. **Preparar la base:** el paso 1 de la [actualización habitual](#a-actualización-habitual), con su backup.

3. **Reiniciar las marcas de lectura,** con el `worker` frenado. Están adelantadas, y sin esto no se lee lo anterior. Volver a leer lo ya guardado no lo duplica.

   ```sh
   docker compose --profile local exec -T db psql -U habitat -c "update feed set scanned_until = null where url like '%sitemap%' or url like '%elsantotomesino%' or url like '%{id}%'"
   ```

   Con las Fuentes de hoy responde `UPDATE 7`. No toca la fecha del último escaneo: la de LT10 queda quieta hasta que el recorrido llega al final, pero los demás feeds la mueven en su primer escaneo.

4. **Dejar corriendo el `worker` cerca de un día y medio,** con la computadora encendida:

   ```sh
   LLM_FILTER= LLM_CLASSIFIER= LLM_EXTRACTOR= LLM_DEDUPLICATOR= ANTHROPIC_API_KEY= pnpm -F @habitat/pipeline pipeline worker
   ```

   Lo que más tarda es LT10. Los sitemaps se leen entre las 5 y las 6 de la mañana, así que tiene que estar corriendo a esa hora. Si se corta, al volver a correrlo sigue desde donde quedó.

5. **Ver cuánto se guardó,** desde otra terminal y sin gastar nada:

   ```sh
   pnpm -F @habitat/pipeline pipeline backfill summary
   ```

   Está completo cuando el `scannedUntil` de LT10 deja de avanzar de a 300, los sitemaps tienen fecha y `publications` ya no crece. Si `undated` no es 0, hay notas viejas guardadas sin fecha, que `backfill` no procesa: ver «Carga histórica» en el README antes de seguir.

6. **Frenar el `worker`** con Ctrl+C. No puede correr a la vez que `backfill`, que mientras tanto no arranca.

7. **Prender el [Photon local](#photon-local-para-los-trabajos-grandes) y procesar primero 100:**

   ```sh
   PHOTON_URL=http://127.0.0.1:2322 pnpm -F @habitat/pipeline pipeline backfill max 100
   ```

   Revisar el gasto (o `/usage`) y los Hechos que salieron. Si está bien, **procesar el resto:**

   ```sh
   PHOTON_URL=http://127.0.0.1:2322 pnpm -F @habitat/pipeline pipeline backfill
   ```

   Va de lo más nuevo a lo más viejo y puede tardar días. Si frena por el presupuesto o por el límite de la suscripción, se vuelve a correr y sigue desde ahí. Si pide `backfill batch`, ver «Carga histórica» en el README.

8. **Procesar lo actual y revisar los pendientes:** los pasos 3 y 4 de la actualización habitual. El `worker` también guardó Publicaciones desde el 2026-12-01, que `backfill` no procesa.

9. **Revisar los valores del Índice de seguridad.** Se hizo el 2026-12-30: los elegidos y lo medido están en la [ADR 0001](adr/0001-hexagonal-grid-as-calculation-unit.md). Para volver a medir:

   ```sh
   pnpm -F @habitat/pipeline pipeline analyze
   ```

   Solo lee la base. Cambiar un valor es un cambio de código: va por PR, y después hay que traer `main` y correr `pnpm -F @habitat/pipeline pipeline export`.

10. **Mirar el mapa y publicar:** los pasos 5 a 7 de la actualización habitual.

## C. Precios de vivienda

La Capa del Índice de costo de vivienda se calcula aparte, una vez por mes, con un archivo de avisos. **El lector que arma ese archivo no está en este repo:** va en uno aparte y privado. Para desarrollo hay un generador de avisos inventados, que no se pueden publicar. Mientras no exista la exportación, la web muestra solo la Capa de seguridad.

1. **Dejar el archivo de avisos fuera del repo,** por ejemplo en `~/habitat-listings/`. No se sube ni se publica. El formato está en [`housing-listings-file.md`](housing-listings-file.md).

2. **Calcular la Capa,** en el checkout principal y con la base levantada y `setup` ya corrido, porque usa las viviendas del censo:

   ```sh
   pnpm -F @habitat/pipeline pipeline housing-cost ~/habitat-listings/2026-12.json
   ```

   Dice cuántos avisos contaron, cuántos quedaron afuera y por qué, con el precio, los m² y el tipo de cada uno que tenía un precio de relleno, y cuántas Celdas tienen precio con todas las viviendas, con casas y con departamentos. Si muchos quedaron afuera por el mismo motivo, conviene revisar el archivo antes de seguir. Si termina con error, queda la exportación anterior.

3. **Revisar el mínimo de avisos,** si cambian mucho los avisos o la forma de calcular. Es de 3, fijado con la primera lectura completa; el criterio está en la ADR 0007, y este comando lo mide con el mismo archivo:

   ```sh
   pnpm -F @habitat/pipeline pipeline analyze-housing-cost ~/habitat-listings/2026-12.json
   ```

   Solo lee, y puede tardar cerca de un minuto. Dice, para 3, 5 y 8 avisos, cuántas Celdas tienen precio y qué parte es estable, y termina con el mínimo recomendado (`Recommended minimum`). Si dice `No minimum is enough`, la Capa no se publica: hay que borrar `apps/web/public/data/gran-santa-fe/housing-cost-layer.json` y volver a discutir el criterio.

   Si recomienda otro que el actual, se configura en `housingCost`, en `apps/pipeline/src/urban-areas/infrastructure/gran-santa-fe.ts`. Cambiarlo va por PR, y después se repite el paso 2.

4. **Mirar el mapa y publicar:** los pasos 5 a 7 de la actualización habitual. En el mapa, mirar la fecha de «Precios al…» y, con «Costo de vivienda», el mes. `pnpm dev` vuelve a exportar los Hechos, pero no toca los precios.

### Cuándo vencen los precios

Los precios se pueden publicar durante el mes de sus avisos y los 3 siguientes, en hora de Santa Fe: los de diciembre, hasta el 31 de marzo. Desde el 1 de abril, `pnpm publish:pages` no publica nada, tampoco los Hechos, y el error dice de qué mes son. Hay dos salidas:

- **Volver a calcularlos** con avisos nuevos: los pasos 1 y 2.
- **Publicar solo la Capa de seguridad:** borrar `apps/web/public/data/gran-santa-fe/housing-cost-layer.json` y publicar de nuevo.

Los precios que ya están publicados no se retiran solos al vencer: siguen en el sitio hasta la próxima publicación.

## Más de 24 meses

No es una opción de los comandos, es un cambio de código, porque hay dos límites distintos:

- `EXPORT_WINDOW_MONTHS` (`packages/shared/src/export-window.ts`): el mapa muestra solo los 24 meses anteriores a cada exportación. Los Hechos más viejos van saliendo del mapa, pero siguen en la base.
- `GRAN_SANTA_FE_HISTORY` (`apps/pipeline/src/sources/infrastructure/gran-santa-fe-sources.ts`): `backfill` procesa un rango fijo, del 2024-12-01 al 2026-11-30, que no se mueve con el tiempo. Para ir más atrás también hay que bajar el `startId` de LT10, en el mismo archivo, y repetir los pasos 3 a 7 de la carga histórica: sin reiniciar las marcas, no se lee nada más viejo.
