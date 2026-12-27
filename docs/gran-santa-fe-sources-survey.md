# Relevamiento de Fuentes — Gran Santa Fe

Relevamiento de las **Fuentes** que la plataforma puede monitorear para obtener **Publicaciones** de las que extraer **Hechos** en el **Núcleo urbano** "Gran Santa Fe" (Santa Fe capital + Santo Tomé). Todo lo que figura acá se verificó con pedidos HTTP reales el 2026-12-01, salvo lo marcado como **sin verificar**. Los volúmenes son estimaciones gruesas: salen de contar URLs de sitemaps y feeds y de filtrar slugs por palabras clave como robo, baleado o detenido. Sirven para comparar Fuentes entre sí, no como cifras exactas.

Recordatorios del MVP: habrá un adaptador RSS genérico y uno de sitemap genérico, y los scrapers a medida quedan para cuando ninguno de los dos sirva. El backfill objetivo es de 24 meses (desde 2024-12). Una misma **Fuente** puede exponer varios feeds (por ejemplo, Aire tiene un feed de policiales y otro de Santa Fe). El adaptador tiene que aceptar N URLs por Fuente y deduplicar **Publicaciones** por URL.

El pipeline no lee robots.txt: lo que dice cada uno se revisó a mano y está anotado abajo. Hay que volver a revisarlo al agregar una **Fuente** o cuando cambian las rutas que se leen de una.

## Resumen priorizado

| Fuente | Tipo | Adaptador (diario / backfill) | Backfill 24 m | Notas de delitos/día sobre el núcleo (est.) | Prioridad |
|---|---|---|---|---|---|
| Aire de Santa Fe | portal (radio/TV web) | rss / sitemap | sí | 4–5 (≈8 policiales totales) | 1 |
| El Litoral | diario | sitemap / sitemap | sí (el faltante del 1–20 dic 2024 ya se publicó) | 4–6 (≈10 sucesos totales) | 1 |
| LT10 | radio web | rss (polling frecuente) / html-custom (por ID) | sí, por enumeración de IDs | ≈3–5 | 1 |
| Uno Santa Fe | diario | rss / sitemap | sí | 1–2 (≈3 policiales totales) | 1 |
| El Santotomesino | diario digital (Santo Tomé) | rss / rss (el feed trae todo el archivo) o WP REST | sí | ≈1,5 | 1 |
| Humanews | portal hiperlocal | rss / sitemap | no (archivo desde sep 2026) | ≈1 (con intersección exacta) | 1 |
| MPA (Ministerio Público de la Acusación) | prensa oficial | html-custom (por ID) / html-custom | sí | 0,5–1 (≈2,3 en toda la provincia) | 2 |
| LT9 | radio web | rss / WP REST | parcial (desde mar 2025) | ≈1–2 (≈2,7 policiales totales) | 2 |
| Santo Tomé Al Día | diario digital (Santo Tomé) | rss / html-custom (por ID) | sí | **sin verificar** (≈1) | 2 |
| Notife | diario digital | rss (Atom) / sitemap | sí | ≈1 | 2 |
| SNIC – SAT Homicidios | dataset oficial | descarga CSV anual | sí (hasta 2025) | ≈0,1 (≈40 homicidios/año) | 2 |
| Santa Fe Actual | agencia / blog | rss (Blogger) | **sin verificar** (etiqueta con 170 notas) | ≈1,5 | 3 |
| Sin Mordaza | portal provincial | rss / sitemap o WP REST | sí | <1 | 3 |
| Gobierno de Santa Fe (incluye Min. de Seguridad) | prensa oficial | html-custom (por ID) | sí | **sin verificar** (<1) | 3 |
| Santa Fe Noticias (Municipalidad) | prensa oficial | rss / WP REST | sí | ≈0 (86 notas de "seguridad" en total) | 3 |
| La Capital / Rosario3 | diarios de Rosario | sitemap | sí | ≈0 sobre el núcleo | 3 (descartar en el MVP) |

Propuesta para el MVP (5–10 Fuentes con backfill): Aire, El Litoral, LT10, Uno, El Santotomesino, MPA, LT9 y Santo Tomé Al Día, más Humanews solo para ingesta diaria. El SAT de homicidios sirve como dataset oficial de validación.

## Detalle por Fuente

### Aire de Santa Fe — https://www.airedesantafe.com.ar
- **Tipo**: portal de medios (Aire Digital, radio/TV web).
- **RSS**: el índice está en `/contenidos/rss.html` y hay un feed por sección en `/rss/pages/<seccion>.xml`. Los verificados responden 200:
  - `/rss/pages/policiales.xml`: 20 ítems, cubre ≈1,5 días (30/11 → 01/12). Es el feed principal. `/rss/policiales.xml` es un alias con el mismo contenido.
  - `/rss/pages/santa-fe.xml`: 20 ítems, ≈1 día. Trae algunos delitos locales que no salen en policiales, por ejemplo "atrincherado en un comercio de Santo Tomé en un intento de robo". En nov 2026 hubo ≈26 slugs de delitos en santa-fe/actualidad/sociedad contra 234 en policiales. Conviene incluirlo: aporta ≈10 % extra, y el clasificador descarta el resto.
  - `/rss/pages/ultimas-noticias.xml`: 10 ítems, ≈3 h. Mezcla todas las secciones y no suma nada si ya se leen policiales y santa-fe. No hace falta.
  - `/rss/pages/actualidad.xml` y `/rss/pages/sociedad.xml`: responden, pero lo que traen es casi todo nacional. No hace falta.
  - Los feeds cubren poco tiempo, así que hay que leerlos cada 1–2 h.
- **Sitemap**: robots.txt declara `/sitemap.xml`, `/sitemap-news.xml` y `/sitemap/news-full/sitemap-index.xml`. Este último lista **un .xml.gz por mes** (`sitemap-YYYYMM.xml.gz`) desde 2010-08. Se verificaron 202412 (2685 URLs, 290 de policiales), 202506 y 202611 (234 de policiales). La sección va en la URL (`/policiales/...-nNNNNNN`), así que se puede filtrar sin bajar la nota.
- **Paginación de sección**: `/policiales/N` funciona del lado del servidor, con ≈12–14 notas por página. La página 600 llega a 2024-10. Sirve como alternativa, pero el sitemap es más limpio.
- **Volumen**: ≈8 notas de policiales por día. ≈60 % menciona Santa Fe, Santo Tomé o un barrio en el slug.
- **Bloqueos**: hay **filtro por User-Agent** detrás de Cloudflare. Devuelve 403 a `curl/x` y `python-requests/x`, y 200 a cualquier UA que empiece con `Mozilla/5.0`, incluso `Mozilla/5.0 (compatible; habitat-index/0.1)`. Eso explica el "fetch vacío" de antes. **No requiere navegador headless**: la nota viene renderizada en el servidor, con `articleBody` en JSON-LD e `isAccessibleForFree: true`. No hay paywall. robots.txt no restringe nada.
- **Secciones (medido el 2026-12-27 con `check-sources` sobre los 25 sitemaps desde 2024-12)**: además de policiales y santa-fe se guardan `judiciales` (355 notas en 24 meses, ≈14 por mes; 51 % de los títulos parecen delitos) y las notas **sin sección**, publicadas directo en la raíz (`/titulo-nNNNNNN`): 1486 en 24 meses, ≈60 por mes, 16 % con títulos de delitos, casi la misma proporción que santa-fe (13 %). Entre ellas hay hechos del núcleo que no están en otra sección, como una entradera en un country de Santo Tomé (mayo de 2026). Se dejan afuera `actualidad` (44 % parecen delitos, pero son nacionales: 46 de 2146 nombran Santa Fe o un barrio), `internacionales` y `rosario`.
- **Adaptador**: rss (policiales + santa-fe) para lo diario y sitemap (news-full mensual, filtrando `/policiales/`, `/santa-fe/`, `/judiciales/` y las notas sin sección) para el backfill.

### El Litoral — https://www.ellitoral.com
- **Tipo**: diario.
- **RSS**: no se encontró ninguno. `/rss`, `/rss.xml`, `/feed` y `/arc/outboundfeeds/rss/` dan 404, y la home no anuncia ningún feed.
- **Sitemap**: robots.txt declara `/sitemaps/sitemap_google_news.xml`, que tiene ≈280 URLs de las últimas ≈48 h y sirve para lo diario, y `/sitemaps/index.xml`. Este último incluye `index_news.xml`, con 717 sitemaps **por mes y por tercio de mes** (`news-YYYY-MM-{0,1,2}.xml`, donde 0 = días 21–fin, 1 = 11–20 y 2 = 1–10) desde 2004. Cada uno trae ≈900–1000 URLs, de las cuales ≈100 son de `/sucesos/`.
- **Agujero**: en el índice de diciembre solo aparece `news-YYYY-12-0`. `news-2025-12-1` y `news-2025-12-2` existen igual (responden 200), pero `news-2024-12-1` y `-2` dan **400**. Quedan sin cubrir del 1 al 20 de diciembre de 2024, justo el borde de la carga histórica. **Actualización 2026-12-23**: el agujero ya no está. `news-2024-12-1` y `-2` responden 200, figuran en el índice y traen 1731 notas fechadas del 1 al 20 de diciembre de 2024 (224 de sucesos). La carga histórica las toma como cualquier otro tercio de mes.
- **Sección**: `/seccion/sucesos`. `?page=N` y `?p=N` devuelven siempre lo mismo y `/seccion/sucesos/2` da 404, así que **no hay paginación útil** (probablemente carga por JS).
- **Volumen**: ≈10 notas de sucesos por día (incluyen el resto de la provincia). En nov 2025, ≈1/3 tenía santa-fe, santo-tome o barrio en el slug. Estimado: 4–6 por día sobre el núcleo. La sección `/area-metropolitana/` suma algunas más.
- **Bloqueos**: ninguno. Responde 200 incluso a `python-requests`. Las notas son abiertas (`isAccessibleForFree: true`, aunque aparece un "Suscribite") y las de 2024 siguen en línea.
- **Adaptador**: sitemap (google_news para lo diario, news-YYYY-MM-N para el backfill, filtrando `/sucesos/` y `/area-metropolitana/`).

### LT10 — https://www.lt10.com.ar
- **Tipo**: radio web (Radio y TV de la UNL).
- **Home**: `/` es una página de 230 bytes que redirige por JavaScript a `/Portada`. Por eso un fetch simple "no trae contenido". `/Portada` y las secciones vienen en HTML del servidor.
- **RSS**: `https://www.lt10.com.ar/lt10.rss` responde 200 a cualquier UA, incluso `python-requests`. Trae **solo 5 ítems**, que cubren ≈2 h, y no hay feed por sección. Para no perder notas hay que leerlo cada ≈30 min, o leer además `/seccion/policiales` como página.
- **Sitemap**: `/sitemap.xml` (no está en robots.txt) trae ≈90 URLs del día. No sirve para backfill.
- **Paginación de sección**: `/seccion/policiales?pagina=N` (≈14 notas por página) funciona, pero **se corta cerca de la página 100–150, alrededor de abril de 2026**. Las páginas siguientes repiten la última. No alcanza para 24 meses.
- **Backfill por ID**: las notas son `/noticia/{id}--{slug}` con ID secuencial, y el slug puede ser cualquier cosa (`/noticia/515320--x` devuelve la nota). El ID 451000 es del 26/11/2024 y el 515321 del 01/12/2026: son ≈64 000 IDs en 24 meses (≈88 por día, de todas las secciones). La página trae la fecha ("Martes 01 de Diciembre de 2026 - 19:27 hs") y la sección. Los IDs que no existen devuelven 200 con el título "Página no encontrada".
- **Volumen**: ≈3–5 notas de policiales por día. Hay también una sección `judiciales`. **Las secciones cambiaron alrededor de abril de 2026**: antes, los policiales estaban en `sucesos` y las notas locales en `interes-general`.
- **Bloqueos**: ninguno. No hace falta headless. Robots solo prohíbe `/admin/`.
- **Adaptador**: rss con polling frecuente para lo diario y html-custom (enumerar IDs y filtrar por sección policiales/judiciales/locales, más sucesos/interes-general para lo anterior a abril de 2026) para el backfill. Si hiciera falta, el sitemap del día sirve de red de seguridad.

### Uno Santa Fe — https://www.unosantafe.com.ar
- **Tipo**: diario (mismo CMS que Aire y La Capital).
- **RSS**: `/rss/pages/home.xml` y `/rss/pages/policiales.xml` dan 20 ítems; el de policiales cubre ≈6 días. **Ojo**: `/rss/policiales.xml` responde, pero quedó congelado en 2019. Hay que usar `/rss/pages/...`.
- **Sitemap**: robots.txt declara `/sitemap/news-full/sitemap-index.xml`, con un `.xml.gz` por mes desde 2008. Se verificaron 202412 (2020 URLs, 61 de policiales) y 202611 (1919 URLs, 87 de policiales). También declara `/sitemap-news.xml` (≈160 URLs).
- **Sección**: `/policiales` y `/policiales/N` dan 404. **Sin verificar** cuál es la URL real de la sección. No hace falta, porque el sitemap alcanza.
- **Volumen**: ≈3 notas de policiales por día; ≈1–2 sobre el núcleo. La sección `/santa-fe/` (≈500 por mes) trae más delitos locales.
- **Bloqueos**: el mismo filtro por UA que Aire: 403 a `curl` y `python-requests`, 200 con `Mozilla/5.0 (compatible; ...)`. Las notas vienen renderizadas en el servidor y son abiertas. No hace falta headless.
- **Secciones (medido el 2026-12-27 con `check-sources` sobre los 25 sitemaps desde 2024-12)**: además de policiales y santa-fe se guardan `judiciales` (683 notas en 24 meses, ≈27 por mes; 71 % de los títulos parecen delitos) y las notas **sin sección**, publicadas directo en la raíz (`/titulo-nNNNNNNNN.html`): 919 en 24 meses, ≈37 por mes, 12 % con títulos de delitos. Entre ellas hay hechos del núcleo, como "Barrio Siete Jefes: asaltaron a un hombre, le dispararon en una mano y le robaron la moto" (24/12/2026). La página tampoco dice la sección, así que no hay de dónde sacarla. La carga histórica sumará además unas 245 notas de 2020 a 2024 que el sitio volvió a fechar (muchas, publicidad de casinos), que quedan fuera del período por la fecha de su página.
- **Índice de sitemaps**: el sitio actualizó el `<lastmod>` de todos los meses a la vez a fines de noviembre de 2026, así que esa fecha no sirve para saber cuáles cambiaron.
- **Adaptador**: rss (`/rss/pages/policiales.xml`) para lo diario y sitemap (news-full mensual, filtrando `/policiales/`, `/santa-fe/`, `/judiciales/` y las notas sin sección) para el backfill.

### El Santotomesino — https://www.elsantotomesino.com.ar
- **Tipo**: diario digital de Santo Tomé y la región (WordPress).
- **RSS**: `/feed/` y, sobre todo, `/seccion/policiales/feed/`, que devolvió **los 4418 ítems de la categoría** (desde 2017) en una sola respuesta. Sirve para lo diario y para el backfill a la vez. Es pesado, conviene pedirlo con poca frecuencia.
- **WP REST**: `/wp-json/wp/v2/posts?categories=136&after=...` funciona. Hay 1155 notas de policiales desde 2024-12 (≈1,6 por día) y 51 en noviembre de 2026.
- **Sitemap**: robots.txt declara `/sitemap_index.xml` (Yoast). No hizo falta revisarlo en detalle.
- **Bloqueos**: ninguno; responde a `python-requests`.
- **Adaptador**: rss (feed de categoría). Si el feed completo deja de funcionar, la WP REST con `after/before` sirve para el backfill.

### Humanews — https://humanews.info
- **Tipo**: portal hiperlocal de Santa Fe ("sucesos" con intersecciones exactas en el título, por ejemplo "Saavedra y La Rioja"). Tiene Instagram propio.
- **RSS**: `/rss.xml` da 30 ítems y cubre ≈7 días (24/11 → 01/12). Responde a `python-requests`.
- **Sitemap**: `/sitemap.xml` (no está en robots.txt) trae 356 URLs, 348 de ellas notas `/n/...`. El lastmod más viejo es **2026-09-10**.
- **Paginación**: `/pagina/N` llega hasta ≈19 (la 20 da 404) y `/sucesos/pagina/N` llega a pocas páginas. El archivo completo es de ≈3 meses.
- **Volumen**: ≈4 notas por día en total, de las cuales ≈1 es un delito; el resto son accidentes, incendios y curiosidades.
- **Bloqueos**: es Cloudflare. robots.txt permite `*`, pero declara `Content-Signal: search=yes, ai-train=no, use=reference` y bloquea ClaudeBot, GPTBot y otros. No hay paywall ni JS obligatorio.
- **Adaptador**: rss para lo diario y sitemap desde el 2026-11-24. **No sirve para backfill de 24 meses** porque el sitio es reciente. El mantenedor decidió sumarla el 2026-12-24: el acceso general está permitido, y el proyecto no entrena modelos, sino que extrae los datos y enlaza la nota. Tiene muy buena **Precisión de ubicación** (intersección).

### MPA — Ministerio Público de la Acusación — https://www.mpa.santafe.gov.ar
- **Tipo**: prensa oficial (gacetillas de imputaciones, preventivas y condenas). Suelen traer calles o intersecciones y la fecha del hecho.
- **RSS**: no tiene.
- **Sitemap**: `/sitemap.xml` está en robots.txt, pero solo trae 7 URLs institucionales. robots.txt prohíbe `/mpa` y `/admin`; las notas están en `/noticias`, que no está prohibido.
- **Listado**: `/noticias` es Next.js y trae los IDs más recientes en el HTML.
- **Backfill por ID**: `/noticias/noticia/{id}` es secuencial. El 1800 es del 2024-12-14 y el 3429 del 2026-11-30: son ≈1630 notas en 24 meses (≈2,3 por día en toda la provincia). La página trae título, `og:description` y fecha ISO. Las notas son de las 5 Fiscalías Regionales; para el núcleo hay que filtrar la Regional 1 (La Capital) y la localidad.
- **Bloqueos**: ninguno; responde a `python-requests`. La página viene renderizada en el servidor (RSC), así que no hace falta headless.
- **Adaptador**: html-custom (enumerar IDs, sirve igual para lo diario y para el backfill).

### LT9 — https://www.lt9.com.ar
- **Tipo**: radio web (WordPress).
- **RSS**: `/feed/` (10 ítems, ≈5 h) y `/category/policiales/feed/` (10 ítems).
- **WP REST**: la categoría `policiales` (id 5194) tiene 1333 notas, pero **la más vieja es del 2025-03-24**, así que el backfill es parcial (≈20 meses). En noviembre de 2026 hubo 80 notas, ≈2,7 por día con el resto de la provincia incluido.
- **Sitemap**: robots.txt declara sitemaps de **otro dominio** (`elconfidencialonline.com`). Parece un error de configuración, así que no conviene usarlos.
- **Bloqueos**: ninguno.
- **Adaptador**: rss (feed de categoría) para lo diario y WP REST para el backfill.

### Santo Tomé Al Día — https://santotomealdia.com.ar
- **Tipo**: diario digital de Santo Tomé.
- **RSS**: `/data/rss/home.xml` (anunciado en la home) da 25 ítems y cubre ≈2 días. Las fechas vienen en formato no estándar (`01.12.2026 | 18:18 -0300`), así que el adaptador RSS tiene que tolerarlo. No se encontró feed por sección.
- **Sitemap**: `/sitemap.xml` da 404 y robots.txt no declara ninguno.
- **Backfill por ID**: `/nota/{id}-{slug}` acepta cualquier slug. El 120000 es de 2023-06 y el 134865 de 2026-12-01, a ≈11–12 IDs por día. Para 24 meses hay que recorrer ≈8500 IDs.
- **Volumen**: **sin verificar**. Hay notas de robos locales ("Otro robo a metros de las Cinco Esquinas"); se estima ≈1 por día.
- **Adaptador**: rss para lo diario y html-custom (enumerar IDs) para el backfill.

### Notife — https://www.notife.com
- **Tipo**: diario digital de Santa Fe.
- **Feed**: es Atom, en `https://notifeapiv3.eleco.com.ar/feed-notes` (anunciado en la home). Trae 20 entradas y cubre ≈1,5 días, con categorías (santa-fe, región, país, AfterNews). Los `<title>` vienen vacíos en el Atom, así que hay que sacar el título de la nota. No se verificó un feed de policiales.
- **Sitemap**: robots.txt declara `/sitemap.xml` (índice) y `/sitemap-news.xml`. El índice lista `/sitemap.xml/notes/YYYY/M` **desde 2003-04**; se verificaron 2024/12 (853 URLs), 2025/6 y 2026/11 (260 URLs). Las URLs no traen la sección.
- **Volumen**: en noviembre de 2026, ≈34 de 260 slugs eran delitos, muchos nacionales. Sobre el núcleo, ≈1 por día o menos.
- **Bloqueos**: ninguno. robots.txt prohíbe `/api/`.
- **Adaptador**: rss (Atom) para lo diario y sitemap mensual para el backfill. Como la URL no trae la sección, hay que bajar todo y clasificar, o prefiltrar por slug.

### SNIC — Sistema de Alerta Temprana, Homicidios dolosos (datos.gob.ar)
- **Tipo**: dataset oficial (Ministerio de Seguridad de la Nación).
- **URL**: `https://cloud-snic.minseg.gob.ar/Bases/SAT/HD/SAT-HD-BU.csv` (≈18 MB, last-modified 2026-10-16). La ficha está en datos.gob.ar con el id `homicidios-dolosos-sistema-de-alerta-temprana-estadisticas-criminales-en-la-republica-argentina1`.
- **Contenido**: microdatos con una fila por víctima o imputado. Trae `fecha_hecho`, `hora_hecho`, `localidad_nombre`, `radio_censal` y `latitud_radio`/`longitud_radio` (centroide del radio censal), tipo de lugar y arma. Cubre **2017–2025**; 2026 todavía no está publicado.
- **Volumen en el núcleo**: Santa Fe tuvo 30 víctimas en 2024 y 37 en 2025; Santo Tomé, 5 por año.
- **Uso**: **Hechos** oficiales de homicidio con **Precisión de ubicación** a nivel radio censal. Sirve también para validar la cobertura de los medios. El resto del SNIC (`snic-departamentos-anual.csv` y `snic-departamentos-mes-sexo.csv`) es agregado por departamento y no sirve para el mapa.
- **Adaptador**: descarga anual del CSV (ninguno de los adaptadores genéricos).

### Santa Fe Actual — https://www.santafeactual.com
- **Tipo**: agencia de noticias (Blogger).
- **RSS**: `/rss.xml` y `/feeds/posts/default?alt=rss` (25 ítems, ≈1 día). La etiqueta `Policiales` (`/feeds/posts/default/-/Policiales?alt=rss&max-results=50`) devolvió 50 ítems, que llegan al 28/10/2026, y un `totalResults` de 170.
- **Backfill**: con `published-max` no devolvió nada. La profundidad del archivo queda **sin verificar**.
- **Adaptador**: rss. Prioridad baja.

### Sin Mordaza — https://sinmordaza.com
- **Tipo**: portal de noticias de toda la provincia (WordPress).
- **RSS**: `/feed` (15 ítems, ≈5 h). `/noticia/category/de-interes/policiales-de-interes/feed` (15 ítems, **20 días**: muy poco volumen). `/noticia/category/ciudades/santa-fe-menu/santa-fe/feed` (≈4 días). `/noticia/category/ciudades/santa-fe-menu/santo-tome/feed` (15 ítems, de enero a noviembre de 2026).
- **Sitemap**: `/wp-sitemap.xml` y `/sitemap_index.xml` (Yoast) con 172 `post-sitemapN.xml` de 1000 URLs cada uno. **No están particionados por fecha**: el 150 es de mayo de 2025 y el 160 de diciembre de 2025. Además hay `/news-sitemap.xml`.
- **WP REST**: funciona, por ejemplo `?before=2025-01-01`.
- **Bloqueos**: es Cloudflare, con el mismo Content-Signal que Humanews (`ai-train=no`). Responde a `python-requests`.
- **Adaptador**: rss (feeds por ciudad). Prioridad baja por volumen.

### Gobierno de Santa Fe (incluye Ministerio de Seguridad) — https://www.santafe.gob.ar/noticias/
- **Tipo**: prensa oficial.
- **RSS**: `/noticias/rss/` es una página HTML (índice por área: "Justicia y Seguridad", etc.), no XML. **Sin verificar** las URLs de los feeds por área.
- **Backfill por ID**: `/noticias/noticia/{id}/` es secuencial. El 280000 es del 2024-03-31 y el 288013 del 2026-11-25: ≈11 notas por día en todas las áreas. El `<title>` es genérico, así que hay que parsear el cuerpo.
- **Sitemap**: robots.txt da 404.
- **Volumen de seguridad con ubicación**: **sin verificar**. Son sobre todo operativos y anuncios.
- **Adaptador**: html-custom (enumerar IDs). Prioridad baja.

### Santa Fe Noticias (Municipalidad de Santa Fe) — https://santafenoticias.gob.ar
- **Tipo**: prensa oficial municipal (WordPress; es el sitio de prensa de la gestión Poletti, no un medio privado).
- **RSS**: `/feed/` (10 ítems). Funcionan la WP REST y el sitemap `wp-sitemap.xml`.
- **Volumen**: la categoría `seguridad` tiene 86 notas en total y `alerta` 209 (clima). Es casi irrelevante para **Hechos**.
- **Adaptador**: rss. Prioridad baja.

### La Capital y Rosario3 (Rosario)
- **La Capital** (`/sitemap-news.xml`, mismo CMS que Uno): ≈20 de 166 URLs nombran a "Santa Fe", pero son de política provincial. No se vieron delitos de la ciudad.
- **Rosario3**: `/sitemap-googlenews.xml` y `/sitemap-daily.xml` están en robots.txt, pero dan 404 (S3). `/sitemap/sitemap-index.xml` responde y apunta a archivos .txt viejos.
- **Recomendación**: no incluirlos en el MVP.

### Otros vistos sin relevar a fondo
- **Pausa** (https://www.pausa.com.ar, WordPress, `/feed/`, `news-sitemap.xml`): periodismo de investigación de Santa Fe, sin categoría policiales. Prioridad baja.
- **Mirador Provincial** (https://www.miradorprovincial.com, WordPress, `/feed/`, `news-sitemap.xml`): la categoría `policiales` tiene solo 81 notas en total. Prioridad baja.
- **Municipalidad de Santo Tomé** (https://www.santotome.gob.ar): **sin verificar**.
- **Diario Santo Tomé** (`diariosantotome.com.ar`): el dominio no resuelve.
- **Datos abiertos provinciales** (`datos.santafe.gob.ar`): no resuelve. El Observatorio de Seguridad Pública de Santa Fe publica informes **sin verificar** (posiblemente en PDF y agregados).

## Redes sociales (post-MVP)

Todo **sin verificar** (no se consultaron las cuentas):

- **Oficiales**: Policía de la Provincia de Santa Fe, Ministerio de Seguridad de Santa Fe, MPA Santa Fe (Fiscalía Regional 1), Unidad Regional I La Capital, 911 Santa Fe, Municipalidad de Santa Fe y Municipalidad de Santo Tomé (Instagram, X y Facebook).
- **Medios con mucha actividad en redes**: Humanews (Instagram `@humanews.info`, el enlace está en su sitio), Aire de Santa Fe, El Litoral, LT10 y Uno.
- **Alertas y vecinales**: grupos de Facebook de vecinales por **Barrio** (Candioti, Guadalupe, Barranquitas, Santa Rosa de Lima, Las Flores, etc.) y de Santo Tomé, páginas tipo "Alerta Santa Fe" e "Inseguridad en Santa Fe", y canales de WhatsApp de medios.
- **Consideraciones**: las APIs son restrictivas (Meta, X), suele haber duplicados de notas de medios, la ubicación es aproximada y aparecen datos personales de víctimas o acusados.

## Problemas encontrados

1. **Filtro por User-Agent (Aire, Uno y probablemente La Capital, todos del mismo CMS)**: devuelven 403 a `curl/x` y `python-requests/x`. Con un UA que empiece con `Mozilla/5.0` (por ejemplo `Mozilla/5.0 (compatible; habitat-index/0.1)`) dan 200. No hace falta navegador headless. Hay que fijar ese UA en los adaptadores.
2. **LT10**: la home redirige por JS y el RSS tiene solo 5 ítems. La paginación de la sección se corta cerca de abril de 2026. El backfill depende de enumerar ≈64 000 IDs.
3. **El Litoral**: no tiene RSS. Al sitemap de diciembre de 2024 le faltan los días 1 a 20 (`-1` y `-2` dan 400).
4. **Humanews**: el archivo solo llega a septiembre de 2026, así que no hay backfill de 24 meses. Tiene el mismo Content-Signal de Cloudflare que Sin Mordaza.
5. **Content-Signals de Cloudflare** (Humanews y Sin Mordaza): `ai-train=no, use=reference`, y bloquean ClaudeBot y GPTBot. Extraer con un LLM sin entrenar sería `ai-input`, que no declaran, así que en principio no está prohibido. Igual conviene **revisarlo** antes de usarlos y no redistribuir el texto completo.
6. **Uno**: `/rss/policiales.xml` está congelado en 2019 (hay que usar `/rss/pages/policiales.xml`). No se encontró la URL de la sección policiales.
7. **LT9**: su robots.txt apunta a sitemaps de otro dominio y el archivo de policiales empieza en marzo de 2025.
8. **Formatos no estándar**: Santo Tomé Al Día usa la fecha `dd.mm.yyyy | hh:mm -0300` en el RSS y Notife deja los títulos vacíos en el Atom.
9. **Cobertura provincial**: El Litoral, Aire, LT9, MPA y Sin Mordaza mezclan toda la provincia. La localidad tiene que salir de la extracción (ver ADR 0002), no de la Fuente.
10. **Enumeración por ID** (LT10, MPA, Santo Tomé Al Día, Gobierno): hay que limitar la frecuencia de pedidos (por ejemplo, 1 por segundo) y guardar el último ID visto por Fuente.
