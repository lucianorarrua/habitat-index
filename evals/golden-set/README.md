# Conjunto de evaluación (golden set)

326 **Publicaciones** de medios locales de Santa Fe (humanews, El Litoral y Uno Santa Fe), etiquetadas a mano con los términos de `GLOSSARY.md` y los `codigo` de `docs/taxonomia-tipos-de-delito.md` (v1, aprobada). Sirve para medir (a) el recall de un prefiltro barato y (b) la precisión y el costo de clasificadores y extractores con LLM.

- `publicaciones.jsonl`: una publicación por línea, solo metadatos y etiquetas. **No contiene texto de notas** (derechos de terceros). Se commitea.
- `textos/<id>.txt`: título + cuerpo en texto plano, para correr evals offline. Está en `.gitignore`; no se commitea.

El título original publicado por el medio no se versiona (puede incluir nombres propios): vive solo en `textos/<id>.txt`, que está fuera de git. Las etiquetas (`titulo_neutro`, `notas`, `ubicacion_texto`) no llevan nombres, apodos ni edades.

## Esquema

Una **Publicación** puede respaldar varios **Hechos** (por ejemplo, tres entraderas en una nota). Cada línea del archivo es una publicación:

```
{"id","url","fuente","fecha_publicacion",
 "motivo_descarte": null | "no_delito|agregado|estadistica|opinion|sin_hecho_ubicable|accidente_vial|excluido_taxonomia|otro",
 "hechos": [ {"tipo_delito","estado","fecha_hecho","fecha_aproximada","ubicacion_texto","localidad","barrio",
              "precision","en_nucleo","titulo_neutro","grupo_duplicado","vehiculo"} ],
 "dificultad","notas"}
```

| Campo | Descripción |
|---|---|
| `id` | `gs-0001`... (orden aleatorio con semilla fija) |
| `url`, `fuente`, `fecha_publicacion` | Datos de la publicación. `fuente`: `humanews`, `ellitoral`, `unosantafe`. En El Litoral la fecha viene del sitemap (UTC), puede adelantarse un día. |
| `motivo_descarte` | Solo cuando `hechos` está vacío: `no_delito`, `agregado`, `estadistica`, `opinion`, `sin_hecho_ubicable`, `accidente_vial`, `excluido_taxonomia`, `otro`. Es `null` si hay al menos un hecho. |
| `hechos` | Lista de **Hechos** respaldados por la publicación (vacía si se descartó). |
| `hechos[].tipo_delito` | `codigo` de la taxonomía v1. |
| `hechos[].estado` | `confirmado` o `pendiente_revision` (tipo `otro`, o muerte con causa sin confirmar al publicar). Los pendientes no entran al índice. |
| `hechos[].fecha_hecho`, `fecha_aproximada` | Fecha resuelta contra la publicación; `true` si hubo que aproximarla (ej. "este fin de semana"). |
| `hechos[].ubicacion_texto`, `barrio`, `precision` | `direccion`, `interseccion`, `calle`, `barrio`, `ninguna`. Los puntos de referencia sin calle (plaza, club, comercio sin dirección) se etiquetan `barrio`. |
| `hechos[].localidad` | `Santa Fe`, `Santo Tomé` u otra localidad. |
| `hechos[].en_nucleo` | `true` si cae en el núcleo `gran-santa-fe`; `false` para hechos fuera (Rosario, Recreo, Sauce Viejo...). Provisorio: la coordenada contra el polígono tendrá la última palabra. |
| `hechos[].titulo_neutro` | Título propio del hecho, sin datos personales. |
| `hechos[].grupo_duplicado` | `dup-NN` si el mismo **Hecho** aparece en hechos de 2 o más publicaciones; `null` si no. Los grupos enlazan hechos, no publicaciones. |
| `hechos[].vehiculo` | `auto` o `moto` en `robo_vehiculo`; `null` en el resto. |
| `dificultad` | `facil`, `media`, `dificil` |
| `notas` | Por qué es difícil o ambiguo |

## Composición lograda

- Publicaciones: 326 (Uno 161, El Litoral 94, humanews 71). 230 respaldan al menos un hecho (211 con un hecho y 19 con varios) y 96 no respaldan ninguno.
- Hechos: 263 en total. En el núcleo (`en_nucleo=true`): 216 (Santa Fe 194, Santo Tomé 22). Fuera del núcleo: 47 (Rosario 13, Recreo 9, Sauce Viejo 5, Calchaquí 4, Arroyo Leyes 3, otras 13).
- Por estado: confirmado 243 (201 en el núcleo, 42 fuera) y pendiente_revision 20 (15 en el núcleo, 5 fuera): 12 muertes con causa sin confirmar de tipo homicidio, 4 de tentativa_robo (caída de un techo) y 4 de tipo `otro` (cables en La Guardia).
- Fecha aproximada: 37 hechos (27 en el núcleo).
- Publicaciones sin hecho (`motivo_descarte`, 96): no_delito 25, excluido_taxonomia 23, sin_hecho_ubicable 19, accidente_vial 13, agregado 5, opinion 4, otro 4, estadistica 3. Incluye negativos difíciles: juicios y detenciones de casos viejos, incendios, desaparecidos encontrados, estafas, tenencia de armas o drogas en controles, delitos digitales, violencia intrafamiliar, operativos sin delito, notas de opinión y noticias sin relación.
- Grupos de duplicados: 42, todos de hechos; 37 tienen hechos de al menos 2 medios distintos. Los 5 de un solo medio son notas de seguimiento del mismo diario.
- Dificultad: fácil 63, media 127, difícil 136.

**Tipos de delito, todos los hechos (263):** homicidio 52, hurto 34, venta_estupefacientes 27, herido_arma_fuego 22, robo_con_arma 18, danos 16, tentativa_robo 13, balacera_sin_heridos 11, lesiones 11, amenazas 11, robo 9, entradera 7, abuso_sexual 6, robo_con_lesiones 5, robo_vehiculo 5 (todos moto), usurpacion 5, secuestro 4, otro 4, robo_bicicleta 2, extorsion 1.

**Tipos de delito, hechos en el núcleo (216):** homicidio 35, hurto 30, venta_estupefacientes 25, herido_arma_fuego 20, tentativa_robo 13, robo_con_arma 12, danos 12, amenazas 11, lesiones 9, robo 8, entradera 6, abuso_sexual 5, robo_vehiculo 5, balacera_sin_heridos 5, usurpacion 5, secuestro 4, robo_con_lesiones 4, otro 4, robo_bicicleta 2, extorsion 1.

**Tipos de delito, fuera del núcleo (47):** homicidio 17, balacera_sin_heridos 6, robo_con_arma 6, danos 4, hurto 4, herido_arma_fuego 2, venta_estupefacientes 2, lesiones 2, y 1 de robo_con_lesiones, robo, abuso_sexual, entradera.

**Precisión de ubicación, todos los hechos:** barrio 90, direccion 80, interseccion 56, calle 24, ninguna 13. En el núcleo: direccion 78, barrio 59, interseccion 51, calle 21, ninguna 7. Fuera del núcleo: barrio 31, ninguna 6, interseccion 5, calle 3, direccion 2.

**Jerga local presente en los textos** (conteo de textos): balacera 10, búnker 8, entradera 6, motochorro 6, arrebato 5, faca 4, trapito/cuidacoche 3, tiratiros 3, escruche 1, "le sacaron" 1, robo piraña 1, quemacoches 1. "Lo bajaron" no apareció en ninguna nota de la muestra.

## Criterios de etiquetado aplicados (taxonomía v1)

- Un herido de bala siempre es `herido_arma_fuego`, haya habido robo o no (incluido un delincuente herido en un intento de robo). Robo con arma sin heridos: `robo_con_arma`. Un disparo que no hiere: sigue siendo robo, `balacera_sin_heridos` solo si no hay otro delito.
- `abuso_sexual` no distingue acceso carnal. Los abusos intrafamiliares, y las lesiones y amenazas intrafamiliares, no son hechos: `excluido_taxonomia`. Los homicidios siempre cuentan (femicidios y homicidios dentro de una vivienda incluidos).
- `robo_vehiculo` es auto o moto, con `vehiculo`; la bicicleta es `robo_bicicleta`. Si hay arma, se prioriza `robo_con_arma`.
- Muertes con causa sin confirmar al publicar: hecho `pendiente_revision` con el tipo más probable. Si la nota ya descarta el delito (accidente, suicidio): `no_delito`. El estado es el que surge de cada publicación: varias notas del mismo hecho pueden diferir (una dice "investigan", otra confirma).
- Una publicación con varios hechos con fecha y lugar propios tiene un hecho por cada uno. Lo mencionado sin fecha o sin lugar no es un hecho. Un allanamiento con direcciones por inmueble da un hecho por inmueble; con solo barrios, un hecho por barrio; sin ubicación alguna, `sin_hecho_ubicable`.
- Búnker: tanto el allanamiento como el derribo son `venta_estupefacientes`, fechados con el primero que se conozca; si ambos existen para el mismo búnker, van en el mismo `grupo_duplicado`. Una detención o un hallazgo en un búnker cuenta como ese tipo.
- Detenciones o audiencias cuyo hecho original no se puede fechar y ubicar: `sin_hecho_ubicable` (se usa también para detenciones, no solo juicios). Si la nota sí detalla hechos con fecha y lugar, se cuentan como hechos.
- Delitos digitales sin lugar físico relevante (por ejemplo, material de abuso sexual infantil), estafas, delitos contra la administración o la fe pública y tenencia de armas o drogas detectada en un control: `excluido_taxonomia`.
- Incendio intencional de vehículo: `danos`. Intento de robo sin consumar: `tentativa_robo`. Acopio de cables robados: `otro` (pendiente de revisión).
- Colastiné, Colastiné Norte, La Guardia, Alto Verde y Villa Suramericana/Olímpica se tratan como parte del núcleo (`en_nucleo=true`); cada nota lo aclara y el polígono tendrá la última palabra.

## Cómo regenerar los textos

Los textos no se commitean. Para regenerarlos: por cada línea de `publicaciones.jsonl`, bajar la `url` y guardar el título (`<h1>` o `og:title`) y los párrafos del cuerpo en `textos/<id>.txt`. Cuerpo por fuente:

- humanews: párrafos `<p>` dentro de `<article>`.
- El Litoral: párrafos `<p>` dentro de `<article>`.
- Uno Santa Fe: párrafos dentro del bloque que sigue a `nota-bajada` y precede a `nota-right-column`.

Las fuentes publican notas nuevas y a veces reescriben las viejas, así que el texto regenerado puede diferir del usado al etiquetar. Los textos originales se obtuvieron el 2026-12-01 y 2026-12-02. Rango de `fecha_publicacion`: humanews 2026-09-14 a 2026-11-30, El Litoral 2026-10-11 a 2026-12-01 (desde sus sitemaps), Uno Santa Fe 2025-07-22 a 2026-12-01 (paginación de la sección Policiales; unas pocas notas de 2025 y principios de 2026 se usaron para cubrir tipos escasos como abusos sexuales y extorsión). LT10 y Aire de Santa Fe no se usaron: sus páginas no entregaron contenido parseable con un fetch simple.

## Casos genuinamente ambiguos (para revisión del mantenedor)

La taxonomía v1 ya resolvió: el robo con herido de bala, el tipo de los abusos sexuales, el tratamiento de la violencia intrafamiliar, los delitos fuera de la taxonomía (material de abuso sexual infantil, droga en un control, derribo de búnkers), las muertes con causa sin confirmar y la pertenencia de Colastiné, La Guardia, Alto Verde y Villa Suramericana. Quedan abiertos:

1. **Muertes sin indicio de delito marcadas como pendientes**: gs-0115 (dos mujeres muertas en un domicilio, sin hipótesis de crimen) se etiquetó `pendiente_revision` homicidio; también gs-0143, gs-0206, gs-0227, gs-0323 (caída de un techo, `tentativa_robo`), gs-0310 y gs-0223 (hipótesis principal de suicidio, homicidio pendiente). *Resuelto (Q49): pendiente es correcto.*
2. **Violencia dentro de una pareja o familia que no es lesión, amenaza ni abuso**: gs-0201 (hermano que dispara al aire, `balacera_sin_heridos`), gs-0189 (privación de libertad de la expareja, `secuestro`), gs-0256 (amenazas calificadas y lesiones con contexto posiblemente familiar), gs-0102, gs-0064. *Resuelto (Q47): la exclusión depende del tipo, así que estos cuentan.*
3. **Abusos o violencia de género con una pareja actual o pasada** (excluidos por intrafamiliares): gs-0125, gs-0183, gs-0147; privación de libertad y violencia de género sin fecha ni lugar: gs-0106, gs-0236. *Resuelto (Q48): pareja o expareja cuenta como intrafamiliar.*
4. **Detenciones o allanamientos sin hecho fechable** (`sin_hecho_ubicable` o `agregado`; revisar si alguno merece contarse, pues no se releyeron todos en busca de eventos fechados): gs-0123, gs-0124, gs-0318, gs-0071, gs-0031, gs-0304, gs-0158, gs-0139, gs-0055, gs-0169, gs-0171, gs-0313.
5. **Pertenencia al núcleo dudosa**: "barrio Acindar" sin ciudad en el texto (gs-0067, se asumió Santa Fe) y todos los hechos que dependen de que el polígono confirme la pertenencia de Colastiné, La Guardia, Alto Verde y Villa Suramericana/Olímpica: gs-0282, gs-0260, gs-0178, gs-0322, gs-0128, gs-0274, gs-0224, gs-0101, gs-0111, gs-0311, gs-0118, gs-0138.
6. **Discrepancias entre medios** (barrio distinto, día distinto, entidad con otro nombre, estado de la víctima): gs-0010, gs-0306, gs-0237, gs-0068, gs-0047, gs-0112, gs-0048, gs-0168, gs-0089, gs-0114, gs-0273, gs-0019, gs-0014.
7. **Hechos múltiples con criterio discrecional**: notas con varios hechos donde solo se cuentan los fechados y ubicados (gs-0004, gs-0207, gs-0012, gs-0202, gs-0087, gs-0109), allanamientos contados por inmueble o por barrio (gs-0034, gs-0052, gs-0289, gs-0294, gs-0320), y gs-0119 (el búnker de cocaína hallado tras una balacera se contó como segundo hecho).
8. **Notas de seguimiento** cuyo lugar o foco no es el del hecho (auto hallado, servicio de colectivos, audio de WhatsApp): gs-0076, gs-0093, gs-0210, gs-0138, gs-0208.
9. **Disparos sin herida confirmada en un robo** (gs-0045, gs-0210): se etiquetó `robo_con_arma`; otra nota aclara que no hubo herido.

La columna `dificultad=dificil` (136 casos) es deliberadamente generosa: ante la duda se marcó difícil y se explicó en `notas`.
