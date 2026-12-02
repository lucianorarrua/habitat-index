# Conjunto de evaluación (golden set)

326 **Publicaciones** de medios locales de Santa Fe (humanews, El Litoral y Uno Santa Fe), etiquetadas a mano con los términos de `GLOSSARY.md` y los `codigo` de `docs/taxonomia-tipos-de-delito.md`. Sirve para medir (a) el recall de un prefiltro barato y (b) la precisión y el costo de clasificadores y extractores con LLM.

- `publicaciones.jsonl`: una publicación por línea, solo metadatos y etiquetas. **No contiene texto de notas** (derechos de terceros). Se commitea.
- `textos/<id>.txt`: título + cuerpo en texto plano, para correr evals offline. Está en `.gitignore`; no se commitea.

El título original publicado por el medio no se versiona (puede incluir nombres propios): vive solo en `textos/<id>.txt`, que está fuera de git. Las etiquetas (`titulo_neutro`, `notas`, `ubicacion_texto`) no llevan nombres, apodos ni edades.

## Esquema

| Campo | Descripción |
|---|---|
| `id` | `gs-0001`... (orden aleatorio con semilla fija) |
| `url`, `fuente`, `fecha_publicacion` | Datos de la publicación. `fuente`: `humanews`, `ellitoral`, `unosantafe`. En El Litoral la fecha viene del sitemap (UTC), puede adelantarse un día. |
| `es_hecho` | `true` si es un **Hecho** (delito concreto, fechable y ubicable) |
| `motivo_descarte` | Si `es_hecho=false`: `no_delito`, `agregado`, `estadistica`, `opinion`, `juicio_sin_ubicacion`, `accidente_vial`, `excluido_taxonomia`, `otro` |
| `en_nucleo` | `true` si cae en el núcleo `gran-santa-fe` (Santa Fe + Santo Tomé); `false` para Hechos fuera (Rosario, Recreo, Sauce Viejo...); `null` en no-Hechos |
| `localidad` | `Santa Fe`, `Santo Tomé` u otra localidad |
| `tipo_delito` | `codigo` de la taxonomía (solo Hechos) |
| `fecha_hecho`, `fecha_aproximada` | Fecha resuelta contra la publicación; `true` si hubo que aproximarla (ej. "este fin de semana") |
| `ubicacion_texto`, `barrio`, `precision` | `direccion`, `interseccion`, `calle`, `barrio`, `ninguna`. Los puntos de referencia sin calle (plaza, club, comercio sin dirección) se etiquetan `barrio` |
| `titulo_neutro` | Título propio, sin datos personales |
| `grupo_duplicado` | `dup-NN` si el mismo Hecho aparece en 2 o más notas; `null` si no |
| `dificultad` | `facil`, `media`, `dificil` |
| `notas` | Por qué es difícil o ambiguo |

## Composición lograda

- Total: 326 (Uno 161, El Litoral 94, humanews 71).
- Hechos en el núcleo (`en_nucleo=true`): 169 (Santa Fe 154, Santo Tomé 15). Fecha aproximada: 22.
- Hechos fuera del núcleo (`en_nucleo=false`): 50 (Rosario 12, Recreo 9, Sauce Viejo 5, Calchaquí 4, La Guardia 4, otras 16).
- No-Hechos (`es_hecho=false`): 107.
- Grupos de duplicados: 46 (38 de Hechos, 8 de no-Hechos); 41 tienen notas de al menos 2 medios distintos. Los grupos de un solo medio son notas de seguimiento del mismo diario.
- Dificultad: fácil 63, media 127, difícil 136.

**Tipos de delito, Hechos en el núcleo (169):** homicidio 29, hurto 20, daños 12, herido_arma_fuego 11, venta_estupefacientes 11, lesiones 9, tentativa_robo 9, amenazas 9, entradera 8, robo_con_lesiones 8, robo_con_arma 8, robo 6, robo_vehiculo 6, otros_abusos_sexuales 5, balacera_sin_heridos 5, secuestro 4, otro 4, usurpacion 4, extorsion 1.
No hay casos de `abuso_sexual_con_acceso` (ninguna nota aclara si hubo acceso carnal; ver ambiguos).

**Tipos de delito, fuera del núcleo (50):** homicidio 17, balacera_sin_heridos 6, robo_con_arma 6, daños 4, hurto 4, otro 4, venta_estupefacientes 2, lesiones 2, y 1 de robo_con_lesiones, herido_arma_fuego, robo, otros_abusos_sexuales, entradera.

**Precisión de ubicación, núcleo:** direccion 55, barrio 52, interseccion 38, calle 15, ninguna 9. (Fuera del núcleo: barrio 32, calle 7, ninguna 6, interseccion 3, direccion 2.)

**Motivos de descarte (107):** no_delito 32, juicio_sin_ubicacion 24, excluido_taxonomia 15, accidente_vial 13, agregado 10, otro 6, opinion 4, estadistica 3. Incluye negativos difíciles: juicios de casos viejos, detenciones sin hecho fechable, incendios, desaparecidos encontrados, estafas, tenencia de armas en controles, violencia intrafamiliar, operativos sin delito, notas de opinión y noticias sin relación.

**Jerga local presente en los textos** (conteo de textos): balacera 10, búnker 8, entradera 6, motochorro 6, arrebato 5, faca 4, trapito/cuidacoche 3, tiratiros 3, escruche 1, "le sacaron" 1, robo piraña 1, quemacoches 1. "Lo bajaron" no apareció en ninguna nota de la muestra.

## Criterios de etiquetado aplicados

- Robo con herido de bala: si el robo se consuma, `robo_con_lesiones`; si se frustra, `herido_arma_fuego`; si hay arma sin heridos, `robo_con_arma`.
- Allanamientos: cuentan como el delito que revelan y se fechan con el procedimiento. Si reúnen varios hechos sin fecha ni lugar propio, son `agregado`.
- Detenciones o audiencias cuyo hecho original no se puede fechar y ubicar: `juicio_sin_ubicacion` (se usa también para detenciones, no solo juicios).
- Violencia intrafamiliar: se descartó como `excluido_taxonomia` siguiendo la propuesta de la pregunta abierta 1, y se marcó `dificil`.
- Incendio intencional de vehículo: `danos`. Intento de robo sin consumar: `tentativa_robo`.
- Colastiné Norte y Colastiné se trataron como parte de la ciudad de Santa Fe (a confirmar).

## Cómo regenerar los textos

Los textos no se commitean. Para regenerarlos: por cada línea de `publicaciones.jsonl`, bajar la `url` y guardar el título (`<h1>` o `og:title`) y los párrafos del cuerpo en `textos/<id>.txt`. Cuerpo por fuente:

- humanews: párrafos `<p>` dentro de `<article>`.
- El Litoral: párrafos `<p>` dentro de `<article>`.
- Uno Santa Fe: párrafos dentro del bloque que sigue a `nota-bajada` y precede a `nota-right-column`.

Las fuentes publican notas nuevas y a veces reescriben las viejas, así que el texto regenerado puede diferir del usado al etiquetar. Los textos originales se obtuvieron el 2026-12-01 y 2026-12-02. Rango de `fecha_publicacion`: humanews 2026-09-14 a 2026-11-30, El Litoral 2026-10-11 a 2026-12-01 (desde sus sitemaps), Uno Santa Fe 2025-07-22 a 2026-12-01 (paginación de la sección Policiales; unas pocas notas de 2025 y principios de 2026 se usaron para cubrir tipos escasos como abusos sexuales y extorsión). LT10 y Aire de Santa Fe no se usaron: sus páginas no entregaron contenido parseable con un fetch simple.

## Casos genuinamente ambiguos (para revisión del mantenedor)

1. **Robo con herido de bala** (tipo según criterio de arriba): gs-0142, gs-0045, gs-0210, gs-0262, gs-0197, gs-0213, gs-0001, gs-0184, gs-0091, gs-0308.
2. **Muertes cuya causa no estaba confirmada al publicar** (femicidio posible, accidente, o caída de un techo con posible robo). Se etiquetaron `homicidio` los casos con hipótesis de crimen explícita en barrio Sur y Recreo, y `no_delito` los que terminaron en accidente o sin indicio: gs-0240, gs-0277, gs-0061, gs-0036, gs-0115, gs-0085, gs-0006, gs-0286, gs-0143, gs-0323, gs-0206, gs-0227, gs-0310, gs-0223, gs-0018, gs-0233, gs-0002.
3. **Violencia intrafamiliar o de género** (pregunta abierta 1): gs-0280, gs-0219, gs-0271, gs-0176, gs-0291, gs-0201, gs-0189, gs-0102, gs-0106, gs-0236.
4. **Detenciones o allanamientos sin hecho fechable** (descartados; revisar si alguno merece contarse): gs-0275, gs-0151, gs-0202, gs-0123, gs-0318, gs-0071, gs-0031, gs-0147, gs-0304, gs-0158, gs-0139, gs-0087, gs-0055.
5. **Localidad o pertenencia al núcleo dudosa** (Colastiné, La Guardia vs "Santa Fe" según el medio, "barrio Acindar" sin ciudad, Villa Suramericana/Olímpica): gs-0282, gs-0260, gs-0178, gs-0322, gs-0128, gs-0274, gs-0224, gs-0067, gs-0111, gs-0311, gs-0118, gs-0138.
6. **Discrepancias entre medios** (barrio distinto, día distinto, entidad con otro nombre): gs-0010, gs-0306, gs-0237, gs-0068, gs-0047, gs-0112, gs-0048, gs-0168, gs-0089, gs-0114, gs-0273, gs-0019.
7. **Delitos fuera de la taxonomía** (material de abuso sexual infantil quedó como `otro`; tenencia de droga en un control; derribo de búnkers): gs-0062, gs-0259, gs-0081, gs-0230, gs-0270, gs-0034.
8. **Series o hechos múltiples en una nota** (se tomó el último o el principal): gs-0105, gs-0207, gs-0004, gs-0079, gs-0051, gs-0239, gs-0104.
9. **Abusos sexuales sin aclarar si hubo acceso carnal** (se usó `otros_abusos_sexuales`): gs-0064, gs-0150, gs-0015, gs-0241, gs-0098, gs-0172.
10. **Notas de seguimiento** cuyo lugar o foco no es el del hecho (auto hallado, servicio de colectivos, audio de WhatsApp): gs-0076, gs-0093, gs-0210, gs-0138, gs-0208.

La columna `dificultad=dificil` (136 casos) es deliberadamente generosa: ante la duda se marcó difícil y se explicó en `notas`.
