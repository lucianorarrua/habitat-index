# Relevamiento de fuentes de Avisos — Gran Santa Fe

Qué fuentes pueden dar **Avisos** de venta en el **Núcleo urbano** "Gran Santa Fe" (Santa Fe capital + Santo Tomé) para calcular el **Índice de costo de vivienda** (issue #3), y en particular si la API oficial de MercadoLibre permite buscar avisos de terceros.

Verificado el **2026-12-26** con pedidos HTTP sin autenticar y leyendo la documentación y los términos vigentes, salvo lo marcado como **sin verificar**. No se usó ningún token de MercadoLibre ni se leyeron listados de avisos de ningún portal. Las citas de términos indican qué parecen implicar; no son asesoramiento legal.

Cómo leer las marcas:

- **Verificado**: se leyó en la fuente primaria o se observó en la respuesta.
- **Evidencia secundaria**: lo informa un tercero que dice haberlo probado.
- **Inferido**: conclusión propia a partir de lo anterior.
- **Sin verificar**: no se pudo comprobar.

## Respuesta corta

**No, según toda la evidencia disponible; la confirmación final necesita un token.** La búsqueda general `GET /sites/MLA/search` responde 403 sin token, y tres proyectos independientes informan que en 2026 también responde 403 con token válido. Uno de ellos probó justo la categoría Inmuebles. MercadoLibre sacó de su página principal de búsqueda los ejemplos por categoría y por texto entre fines de marzo y mayo de 2025.

**Aunque un token funcionara, los términos no permiten lo que pedía el spec original sin autorización expresa.** Exigen permiso para publicar "cualquier estadística relativa al Sitio", solo dejan guardar copias intermedias que hay que borrar, y obligan a sacar lo que deja de estar publicado.

Consecuencia: conviene no construir el adaptador de MercadoLibre. Argenprop tampoco sirve como reemplazo directo, porque sus términos nombran el scraping. Sin un acuerdo no hay avisos utilizables.

**Decisión (2026-12-26)**: el índice se calcula por **Celda** con los avisos de Roomix, que autorizó su uso ([ADR 0007](adr/0007-housing-cost-by-cell-from-roomix-listings.md)). Reemplaza a la primera decisión del mismo día, que tomaba las medianas por barrio de su índice ([ADR 0006](adr/0006-housing-cost-by-price-area.md)). El resto de este documento es anterior a esa autorización.

## Resumen

| Fuente | ¿Avisos de terceros en el núcleo? | ¿Los términos lo permiten? | ¿Sirve para una mediana por celda? |
|---|---|---|---|
| API de MercadoLibre | no: 403 (con token, por evidencia secundaria) | no sin autorización expresa | no hoy |
| Sitio de MercadoLibre | sí | no: prohíbe bots y extracción | no |
| Argenprop | sí | no: nombra el scraping | no sin permiso |
| Zonaprop | sí | no: prohíbe software de búsqueda ajeno | no sin permiso |
| Properati (datos abiertos) | cobertura **sin verificar** | sí en 2023 (CC BY 3.0) | solo como histórico, si sigue vivo |
| Mercado Único (portal de corredores, con sede en Santa Fe) | sí; volumen en el núcleo **sin verificar** | no de forma automatizada; se puede pedir acuerdo | mejor candidato si se busca un acuerdo |
| Inmobiliarias con Tokko Broker | sí, una por una | con la clave que da cada inmobiliaria | sí, si adhieren varias |
| Índice Roomix (CSV) | no: solo medianas por área | sí, CC BY 4.0 | no, pero sí para una capa por barrio: elegida primero, y después reemplazada por los avisos |
| Clasificados de El Litoral | muy pocos (≈16) | no se encontraron términos | no |
| Propia (COCIR) | no: es de la 2.ª circunscripción | no se pudieron leer | no |
| Datos oficiales | no hay precios de venta | varía | no |

## La API de MercadoLibre, punto por punto

### 1. Endpoint y disponibilidad

**Lo observado sin token (2026-12-26)**

| Pedido | Respuesta |
|---|---|
| `GET /sites/MLA/search?category=MLA1459&limit=1` (Inmuebles) | 403 `{"message":"forbidden","error":"forbidden",...}` |
| `GET /sites/MLA/search?q=casa&limit=1` | 403, igual |
| `GET /sites/MLA/search?seller_id=1` | 403, igual |
| `GET /items/{id}` y `GET /items/bulk?ids={id}` | 403 `PA_UNAUTHORIZED_RESULT_FROM_POLICIES` |
| `GET /items?ids={id}` | **410 Gone** |
| `GET /products/search?site_id=MLA&q=casa` | 403 `PA_UNAUTHORIZED_RESULT_FROM_POLICIES` |
| `GET /categories/MLA1459`, `GET /classified_locations/states/{id}` | 200 |

El 403 sin token no prueba por sí solo que la búsqueda esté cerrada: también falla sin token lo que sí está abierto para apps. Lo que inclina la balanza es lo que sigue.

**Lo que dice la documentación**

- La página [Ítems y Búsquedas](https://developers.mercadolibre.com.ar/es_ar/items-y-busquedas) (actualizada el 10/09/2026) ya no documenta la búsqueda por categoría sola ni por texto. Solo quedan variantes por vendedor (`seller_id`, `nickname`). Para las de `seller_id` indica como reemplazo `/users/{User_id}/items/search`; para la de `nickname` dice "Sin sustitución".
- La página [Crea una aplicación](https://developers.mercadolibre.com.ar/es_ar/crea-una-aplicacion-en-mercado-libre-es) (14/12/2026) fija la finalidad: "Las API de Mercado Libre están diseñadas para ayudar a los vendedores a gestionar sus cuentas **a partir de sus propios datos**."
- La página [Error 403](https://developers.mercadolibre.com.ar/es_ar/error-403) (10/09/2026) pide "Validar que el Access token sea del owner de la información".

**La documentación se contradice.** La guía [Localizar Inmuebles](https://developers.mercadolibre.com.ar/es_ar/localizar-inmuebles) (08/11/2025) todavía muestra la búsqueda que necesitaba el spec original:

```
/sites/MLA/search?item_location=lat:$LAT1_$LAT2,lon:$LON1_$LON2&category=MLA1459
```

La [introducción a la guía de inmuebles](https://developers.mercadolibre.com.ar/es_ar/introduccion-guia-de-inmuebles) (06/11/2025) incluso menciona como caso de uso "Portales de inversión: Obtención de datos de inmuebles en distintas ciudades para análisis y generación de reportes". Ninguna de las dos aclara si una app cualquiera tiene acceso.

**Con token: evidencia secundaria**

- 2026-10-21: con token de app y con token de usuario, `/sites/MLA/search` por categoría, por más nuevos y por texto dio 403. El mismo usuario obtuvo 200 en `/categories/MLA1459`. La app era un bot de alertas de **alquileres**, el caso más parecido al nuestro ([registro](https://github.com/icemint/Alquiler-bot/blob/main/docs/mercadolibre-app.md)).
- 2026-08-28: con token válido, 403 en la búsqueda por texto y también por `seller_id` ([registro](https://github.com/florenciafrancos-cloud/competenciameli)).
- 2026-10-06: 403 desde IP residencial y de nube, con y sin cabecera de autorización ([registro](https://github.com/mtfrat/baratoya/pull/3)).

Ninguno dice haber probado la variante con `item_location`: queda **sin verificar**.

**Desde cuándo**

No se encontró un anuncio oficial. La sección de novedades pide iniciar sesión, así que no se pudo leer. Lo que sí se puede acotar es el cambio en la documentación, con copias de archivo:

- [2025-03-24](http://web.archive.org/web/20250324223202/https://developers.mercadolivre.com.br/pt_br/itens-e-buscas): la página en portugués todavía documenta `search?category=` y `search?q=`.
- [2025-05-23](http://web.archive.org/web/20250523103622/https://developers.mercadolivre.com.br/pt_br/itens-e-buscas): ya no están. La página dice "Última atualização em 07/04/2025".

**Inferido**: el retiro de la documentación fue alrededor del 7 de abril de 2025. La fecha del bloqueo técnico no se conoce.

### 2. Permisos, certificación y registro

Fuente, salvo indicación: [Crea una aplicación](https://developers.mercadolibre.com.ar/es_ar/crea-una-aplicacion-en-mercado-libre-es).

- **Registro**: hace falta una cuenta de MercadoLibre. El formulario pide nombre, descripción, propósito ("personal, negocios, social/filantrópico u otro"), cantidad de usuarios, uso previsto y un enlace de demostración.
- **Aprobación**: la app queda "pendiente de revisión" hasta 3 días hábiles. Mientras tanto no puede emitir tokens. Si la rechazan, "No se informarán los motivos del rechazo". Hay un máximo de 5 apps por usuario.
- **Cuenta**: el usuario debe tener concluida la validación de datos ([Error 403](https://developers.mercadolibre.com.ar/es_ar/error-403)).
- **Permisos**: el alcance de lectura habilita los `GET`. Ítems y Búsquedas está bajo el permiso funcional "Publicación y sincronización" ([Permisos funcionales](https://developers.mercadolibre.com.ar/es_ar/permisos-funcionales)). No se encontró un permiso que habilite la búsqueda general.
- **Certificación**: no es obligatoria para crear una app. El [Developer Partner Program](https://developers.mercadolibre.com.ar/es_ar/developer-partner-program) pide, para Argentina, vendedores que sumen USD 1.500.000 de facturación mensual, fuera de alcance para este proyecto. No dice que dé acceso a la búsqueda.

### 3. Límites de uso

- **Rate limit**: no hay un número publicado. La [FAQ](https://developers.mercadolibre.com.ar/es_ar/rate-limit-error-429) (05/05/2026) dice que el control se aplica "por Client ID (aplicación) en la mayoría de los casos y por pieza de endpoint", y recomienda espera exponencial. Los [términos](https://developers.mercadolibre.com.ar/es-ar-terminos-y-condiciones) (2.2.3) permiten fijarlo "discrecionalmente".
- **Paginación de la búsqueda general**: el tope vigente está **sin verificar**. El ejemplo de [Localizar Inmuebles](https://developers.mercadolibre.com.ar/es_ar/localizar-inmuebles) muestra `total: 66065` con `primary_results: 1000`, lo que sugiere un tope de 1.000 por consulta. Si existiera acceso, habría que partir el núcleo en rectángulos.
- **Paginación de la cuenta propia**: `/users/{id}/items/search` necesita `search_type=scan` para pasar de 1.000 ítems ([Ítems y Búsquedas](https://developers.mercadolibre.com.ar/es_ar/items-y-busquedas)).
- **Consulta múltiple**: hasta 20 ítems por llamada, según la misma página. `/items?ids=` se reemplaza por `/items/bulk?ids=`, con fecha límite 25/10/2026; hoy el viejo ya da 410.
- **Tokens**: el access token vence a las 6 horas. El refresh token dura 6 meses, es de un solo uso y cada renovación devuelve uno nuevo. También se invalidan si la app no hace llamadas durante 4 meses ([Autenticación](https://developers.mercadolibre.com.ar/es_ar/autenticacion-y-autorizacion), 18/12/2026).

### 4. Campos y detalle de ítems ajenos

| Dato | Qué se sabe |
|---|---|
| Coordenadas | El ítem tiene `location.latitude/longitude` y `geolocation` ([Publica Inmuebles](https://developers.mercadolibre.com.ar/es_ar/publica-inmueble)) |
| Exactitud | El anunciante puede "Ocultar la dirección exacta" ([Localizar Inmuebles](https://developers.mercadolibre.com.ar/es_ar/localizar-inmuebles)). Si en ese caso las coordenadas llegan corridas u omitidas, **sin verificar** |
| m² cubiertos | Atributo `COVERED_AREA`, **obligatorio** en casas y departamentos en venta ([MLA401685](https://api.mercadolibre.com/categories/MLA401685/attributes), [MLA401686](https://api.mercadolibre.com/categories/MLA401686/attributes)) |
| Ambientes | `ROOMS`, obligatorio en departamentos pero **no** en casas; `BEDROOMS` lo es en los dos (mismas fuentes) |
| Tipo de inmueble | Sale de la categoría: Casas `MLA1466`, Departamentos `MLA1472` |
| Precio | `price` y `currency_id`. La de casas en venta admite USD y ARS ([MLA401685](https://api.mercadolibre.com/categories/MLA401685)) |

- **En la búsqueda o solo en el detalle**: **sin verificar**. La guía de inmuebles omite `results` en su ejemplo "para mejorar la legibilidad".
- **Detalle de ítems ajenos**: sin token da 403. Con token, el [registro del 2026-08-28](https://github.com/florenciafrancos-cloud/competenciameli) informa 403 `access_denied` para el ítem de otro vendedor y 200 para el propio (evidencia secundaria, no específica de inmuebles).

### 5. Guardar los datos y publicar un derivado

**[Términos del Programa de Desarrolladores](https://developers.mercadolibre.com.ar/es-ar-terminos-y-condiciones)**

| Cláusula | Texto | Qué parece implicar para el spec original |
|---|---|---|
| 5.4 y 5.4.1 | Hace falta "autorización expresa" para usar o publicar el contenido de forma que permita obtener "Cualquier estadística relativa al Sitio o a la actividad desarrollada dentro del Sitio" | La mediana de USD/m² por celda parece caer acá |
| 2.2.1.3 | Solo "una cantidad limitada de copias intermedias", que hay que "eliminar irreversiblemente" cuando no hagan falta | No da un plazo, pero no encaja con un historial de Avisos |
| 5.2 | Lo que deja de estar disponible "deberá ser eliminado de la Aplicación". El contenido "no podrá confundirse ni combinarse con el contenido de terceros" | Choca con conservar avisos dados de baja y con fusionar avisos de distintos portales en un mismo inmueble |
| 5.3 | Actualizar cada 24 horas; 6 horas para listados | Impone una frecuencia alta |
| 2 | Uso "únicamente para facilitar, mejorar el uso y la funcionalidad del Sitio"; prohíbe divulgar información "a terceros que no son usuarios de Mercado Libre" | Un mapa público de precios no es claramente ese fin |
| 7.6 | Prohíbe "robots, harvesters, spiders, scraping" | Cierra el scraping para quien aceptó estos términos |

La autorización de 5.4 "podrá otorgarse por correo electrónico", así que se puede pedir.

**[Términos del sitio](http://web.archive.org/web/20261015220845/https://www.mercadolibre.com.ar/ayuda/terminos-y-condiciones-de-uso_991)** ("Versión vigente: 15 de octubre de 2026"). Se leyeron en una copia de archivo, porque el robots.txt del sitio excluye a los agentes de IA:

- Cláusula 10: prohíbe usar herramientas "de extracción de datos y contenidos de nuestra plataforma para su reutilización y/o crear bases de datos propias que incluyan en todo o en parte nuestro contenido sin nuestra expresa autorización".
- Cláusula 12: "Queda prohibido el uso de sistemas automatizados como bots, spiders, scrapers, crawlers, agentes [...] para acceder, [...] extraer, copiar, almacenar, reutilizar [...] sin la autorización expresa de Mercado Libre".

**robots.txt**: el de [`api.mercadolibre.com`](https://api.mercadolibre.com/robots.txt) prohíbe todo a `*`. El de [`www.mercadolibre.com.ar`](https://www.mercadolibre.com.ar/robots.txt) prohíbe todo a ClaudeBot, GPTBot y otros agentes de IA.

## Alternativas

### Argenprop

- **Términos** ([texto](https://www.argenprop.com/terminoscondiciones)): el usuario acepta no usar el sitio "de manera ilegal, lo que incluye, sin carácter restrictivo, extraer (scraping) contenido del sitio o la base de datos para obtener listas de inventario u otra información privada". También: "El material de este Sitio no puede ser copiado, reproducido, republicado [...] en forma alguna".
- **[robots.txt](https://www.argenprop.com/robots.txt)**: permite las páginas 1 a 3 de cada listado y prohíbe el resto, más `/api/` y `GetMarkersByArea`. Declara sitemaps, incluido uno de fichas de Santa Fe. Que el robots.txt deje pasar no anula los términos.
- **Campos y cobertura en el núcleo**: **sin verificar**; no se leyeron listados.
- **Conclusión**: es un portal "cuyos términos lo prohíben" en el sentido del spec original. Usarlo pide permiso del portal o una decisión explícita del mantenedor.

### Zonaprop

- **Términos** ([copia del 2026-01-15](http://web.archive.org/web/20260115180453/https://www.zonaprop.com.ar/terminos.bum), porque el sitio responde 403 a pedidos automáticos): la cláusula 1.5.1 prohíbe "El uso o intento de uso de cualquier máquina, software, herramienta, agente u otro mecanismo para navegar o buscar en este Sitio Web que sean distintos a las herramientas de búsqueda provistos por NAVENT".
- **[robots.txt](https://www.zonaprop.com.ar/robots.txt)**: permite hasta la página 5 y prohíbe `/avisos-api/`.
- **Conclusión**: sigue afuera, como ya decía el spec original.

### Properati

- **Qué ofrecía**: la [página de datos, copia del 2023-03-11](http://web.archive.org/web/20230311175659/https://www.properati.com.ar/data), publicaba los avisos bajo **CC BY 3.0**, en BigQuery (desde 2015) y en CSV. Los campos eran los ideales: `lat`, `lon`, operación, tipo, ambientes, `surface_covered`, precio y moneda.
- **Hoy**: `properati.com.ar` responde 403 a pedidos automáticos, incluso en `/data` y robots.txt. Si los datos siguen publicados y se actualizan está **sin verificar**.
- **Uso posible**: histórico o datos de prueba, si la tabla existe y cubre Santa Fe. Una mediana actual necesita datos actuales.

### Mercado Único

- **Qué es**: un portal de corredores matriculados "operad[o] por APL Inmobiliaria, con domicilio en Santa Fe" ([términos](https://www.mercado-unico.com/terminos)). La [portada](https://www.mercado-unico.com/) declara 211 inmobiliarias y 5.584 propiedades, de venta y alquiler, y su lista de ciudades incluye otras provincias.
- **Términos**: "No está permitido [...] copiar el contenido de forma automatizada". No tiene robots.txt (404).
- **Por qué interesa**: es un operador local con quien se puede hablar, y un solo acuerdo cubriría muchas inmobiliarias.
- **Sin verificar**: cuántos avisos tiene en el núcleo y si guarda coordenadas y m² cubiertos.

### Inmobiliarias con Tokko Broker

- La [API de Tokko](https://developers.tokkobroker.com/docs/atributos.md) entrega las propiedades de una inmobiliaria con una "clave única por inmobiliaria", que [genera un administrador](https://developers.tokkobroker.com/docs/first-step.md) de esa inmobiliaria.
- Sirve si varias inmobiliarias del núcleo aceptan compartir su clave. Los términos de Tokko para este uso y la lista de campos están **sin verificar**.

### Índice Roomix

- **Qué ofrece**: medianas de USD/m² de venta por ciudad y barrio, con una serie mensual en CSV: "Reutilizable citando la fuente — CC BY 4.0" ([Santa Fe](https://roomix.ai/roomix-index/ciudad-de-santa-fe), [Santo Tomé](https://roomix.ai/roomix-index/santo-tome)).
- **Valores a diciembre de 2026**: Santa Fe, US$ 1.585/m² sobre 1.042 avisos; Santo Tomé, US$ 500/m² sobre 146. Según Roomix, el valor actual cuenta los avisos activos el día de corte (2026-12-20), y el cierre mensual, los activos en cualquier momento del mes. Por eso estas cantidades no se comparan directamente con las del cierre de noviembre, donde Santo Tomé tiene 222.
- **Límites**: son áreas, no celdas ni avisos. Usa "superficie informada", que puede no ser la cubierta. Los barrios tienen pocos avisos: Candioti Norte, 47 en noviembre.
- **Origen de los datos**: sus [términos](https://roomix.ai/terms) dicen que indexa ZonaProp, Argenprop y Mercado Libre, y prohíben "extraer masivamente información sin autorización". La licencia cubre su índice; si alcanza frente a los portales de origen no está claro. Ese riesgo se acepta en la [ADR 0006](adr/0006-housing-cost-by-price-area.md#consequences).
- **Descarga**: `https://roomix.ai/datos/roomix-index/<slug>/precios.csv`, sin autenticación y sin que el [robots.txt](https://roomix.ai/robots.txt) la prohíba. Columnas: `mes`, `zona`, `slug`, `venta_usd_m2`, `avisos_venta`, `alquiler_ars`, `avisos_alquiler`. Trae los meses cerrados.
- **Mínimo de avisos**: un valor vacío significa que no hay avisos suficientes. En los 14 CSV revisados, todo valor publicado tiene 10 avisos o más y todo valor vacío, 9 o menos. Es lo observado: no se encontró la regla documentada ni hay garantía de que se mantenga.
- **Slugs equivocados** (2026-12-26): `slug-inexistente-x` respondió 404 con "# Zona no encontrada.", pero otros devuelven datos de otra área. `centro-santa-fe` respondió 200 con los de `centro-ciudad-de-santa-fe`, y `centro`, con los de otro lugar (4.471 avisos). Hacen falta dos controles además del código de respuesta. Validar la columna `slug` del CSV detecta los alias: al pedir `centro-santa-fe`, la columna dice `centro-ciudad-de-santa-fe`. No detecta un slug válido de otra ciudad: al pedir `centro`, dice `centro`. Ese caso lo cubre la lista fija de slugs verificados que pide la issue #3.
- **Inconsistencia sin explicar**: los avisos de venta por tipo (742 departamentos y 466 casas) suman más que el total de 1.042. Roomix dice que los 1.042 son los avisos con precio y superficie válidos: puede explicar la diferencia, pero no la prueba.
- **Uso**: capa por **Área de precio**, con atribución y enlace.

Cierre de noviembre de 2026 en las 14 áreas del núcleo revisadas:

| Área | Slug | USD/m² | Avisos |
|---|---|---|---|
| Santo Tomé (ciudad) | `santo-tome` | 500 | 222 |
| Centro | `centro-ciudad-de-santa-fe` | 1.462 | 63 |
| Distrito Centro | `distrito-centro-ciudad-de-santa-fe` | 2.083 | 47 |
| Candioti Norte | `candioti-norte` | 1.770 | 47 |
| Barrio Sur | `barrio-sur` | 1.492 | 41 |
| Colastiné | `colastine` | 472 | 29 |
| Sargento Cabral | `sargento-cabral` | 1.204 | 25 |
| Plaza España | `plaza-espana` | 1.676 | 24 |
| Candioti Sur | `candioti-sur` | 2.115 | 20 |
| Guadalupe Este | `guadalupe-este` | 833 | 17 |
| Fomento 9 de Julio | `fomento-9-de-julio` | 800 | 16 |
| Guadalupe Oeste | `guadalupe-oeste` | 335 | 16 |
| Distrito La Costa | `distrito-la-costa` | 358 | 12 |
| Ángel Gallardo | `angel-gallardo` | sin valor | 4 |

Los slugs `centro` y `distrito-centro` son de otras ciudades. Con tan pocos avisos los valores se mueven mucho: Guadalupe Oeste pasó de 583 a 335 entre agosto y noviembre.

**Inferido**: la mediana de un distrito no parece incluir los avisos de sus barrios. Distrito Centro tiene 47 avisos y Centro, 63; Distrito La Costa tiene 12 y Colastiné, 29. Que esos barrios estén dentro de esos distritos es una deducción geográfica, no algo que Roomix diga.

Dos señales útiles para el diseño:

- **Volumen**: suma unos 1.190 avisos de venta con precio y superficie en las dos ciudades, activos al corte del 2026-12-20, juntando varios portales. El ADR 0001 implica algo más de 300 celdas residenciales, así que serían unos 4 por celda en promedio, y concentrados en el centro. **Inferido**: muchas celdas quedarían con datos insuficientes, aun con acceso completo.
- **Mezcla de tipos**: en Santa Fe, los departamentos están a US$ 1.851/m² y las casas a US$ 719/m². Una mediana que los mezcla puede mostrar qué tipo predomina en la celda más que cuánto cuesta el lugar.

### Otros portales locales

- **[Clasificados de El Litoral](https://clasificados.ellitoral.com/)**: la portada muestra 8 departamentos, 6 casas y 2 avisos de Santo Tomé en compra-venta. No alcanza. No se encontraron términos ni robots.txt en ese subdominio.
- **[Propia](https://propia.com.ar/)**, del colegio COCIR: cubre "la 2da circunscripción de Santa Fe" (Rosario y el sur). No es el núcleo. Su página de términos llega vacía.
- **Colegio de Corredores Inmobiliarios, 1.ª circunscripción** (`ccisantafe.com.ar`): el sitio no respondió. En los resultados de búsqueda figura un padrón de matriculados, no un portal de avisos. Sirve como contacto para un acuerdo.

### Datos oficiales y abiertos

Ninguno de los revisados da precios de venta por ubicación.

- **Municipalidad de Santa Fe**: la [Ordenanza 13095](https://santafeciudad.gov.ar/wp-content/uploads/2026/01/ordenanza-13095.pdf) fija un valor del **terreno** en $/m² para 39 zonas inmobiliarias. Es un valor fiscal en pesos, no de mercado, y no cubre Santo Tomé. No se encontró el plano de zonas en formato geográfico.
- **Catastro provincial (SCIT)**: su Valor Inmobiliario de Referencia es para inmuebles [rurales](https://www.santafe.gov.ar/index.php/web/content/view/full/243184). Una [resolución de 2011](https://www.santafe.gov.ar/index.php/web/content/download/120109/595522/file/Resolucion%20N%C2%BA%2031-11-%20SCIT%20V1.pdf) preveía una segunda etapa urbana para Rosario y Santa Fe; no se encontró que se haya publicado.
- **IDESF**: la descarga de capas "está restringida a agentes de la APP" (la administración provincial); al público le quedan el visualizador y el WMS ([restricciones](https://www.santafe.gov.ar/idesf/geoportal/paginas/restricciones-de-uso)).
- **Datos abiertos provinciales**: `santafe.gob.ar/datosabiertos` respondió 503. **Sin verificar**.
- **Escribanos**: la [Bolsa de Comercio de Santa Fe](https://ces-bcsf.github.io/web_ces/indicadores/SFE-ESCT_plots.pdf) publica la cantidad de escrituras por circunscripción, sin precio ni ubicación (según el resumen del buscador; el PDF no se pudo abrir).
- **INDEC**: no se encontró una estadística de precios de venta de viviendas; la búsqueda no fue exhaustiva.

## Recomendación

1. **No construir el adaptador de MercadoLibre.** Falta el acceso y, aunque apareciera, falta la autorización de la cláusula 5.4.
2. **Usar el Índice Roomix por barrio**, con la fuente a la vista. Es lo único que se puede reutilizar hoy sin pedir permiso.
3. **No scrapear Argenprop, Zonaprop ni los avisos de Roomix**: sus términos lo prohíben.
4. **Volver al cálculo por celda solo si aparecen avisos con permiso.** Mercado Único sería el primero a quien pedirlos. La capa no depende de eso.

## Qué quedaba en pie del spec #3 original

Compara con la versión anterior a esta decisión, que partía de avisos de MercadoLibre.

| Suposición | Estado |
|---|---|
| "las búsquedas sin token devuelven 403" | **En pie**, verificado |
| Una app registrada con OAuth resuelve ese 403 | **Cae**, por evidencia secundaria coherente con la documentación |
| La API oficial es la vía que respeta los términos | **Cae** sin autorización expresa (5.4, 2.2.1.3, 5.2) |
| Guardar última fecha visto activo y último precio | **En duda** con contenido de MercadoLibre; con un acuerdo propio, depende de lo pactado |
| Unir avisos de distintos portales en un mismo inmueble | **En duda** con MercadoLibre: 5.2 prohíbe combinar su contenido con el de terceros |
| Argenprop por scraping si falta volumen | **Cae como opción por defecto**: sus términos nombran el scraping |
| Zonaprop queda afuera | **En pie** |
| No scrapear lo prohibido sin decisión del mantenedor | **En pie**, y ahora alcanza a los tres portales grandes |
| Los avisos traen coordenadas y m² cubiertos | **En pie en parte**: `COVERED_AREA` es obligatorio en casas y departamentos en venta; falta saber la exactitud de las coordenadas |
| Mediana por celda, peso por antigüedad, deduplicación | **En pie**: no dependen de la fuente, pero el volumen puede dejar muchas celdas sin datos |
| Casas y departamentos mezclados en una capa | **A revisar**: la diferencia de USD/m² entre tipos es grande |

## Sin verificar y cómo comprobarlo

Los pedidos a MercadoLibre necesitan un `$ACCESS_TOKEN` de una app propia aprobada, con permiso de lectura.

**1. Búsqueda por categoría**

```bash
curl -s -w '\n%{http_code}\n' -H "Authorization: Bearer $ACCESS_TOKEN" \
  "https://api.mercadolibre.com/sites/MLA/search?category=MLA1459&limit=1"
```

**2. Búsqueda por ubicación** (rectángulo aproximado de la parte urbana del núcleo; es la variante que aún figura en la guía de inmuebles)

```bash
curl -s -w '\n%{http_code}\n' -H "Authorization: Bearer $ACCESS_TOKEN" \
  "https://api.mercadolibre.com/sites/MLA/search?category=MLA1459&item_location=lat:-31.75_-31.50,lon:-60.85_-60.55&limit=1"
```

- **403 `forbidden`** en las dos: la búsqueda está cerrada para apps de terceros. Respuesta definitiva: no.
- **403 `PA_UNAUTHORIZED_RESULT_FROM_POLICIES`**: falta un permiso funcional. Habilitar "Publicación y sincronización" y repetir.
- **401**: el token venció o es inválido; no dice nada sobre el acceso.
- **200**: hay acceso técnico. Mirar `paging.total` (volumen) y si `results[0]` trae coordenadas, `COVERED_AREA` y `currency_id`. Sigue haciendo falta la autorización de 5.4.

**3. Detalle de un ítem ajeno** (`$ITEM_ID`: un aviso real y activo de otro vendedor)

```bash
curl -s -w '\n%{http_code}\n' -H "Authorization: Bearer $ACCESS_TOKEN" \
  "https://api.mercadolibre.com/items/$ITEM_ID"
```

- **403 `access_denied`**: solo se leen ítems propios.
- **200**: el detalle es accesible. Comparar las coordenadas con la dirección en avisos con y sin dirección oculta.
- **404**: el ID no existe; probar con otro.

**4. Tope de paginación** (solo si 1 o 2 dan 200): repetir con `&offset=1000`. Un error indica que el tope es 1.000.

**5. Datos abiertos de Properati** (necesita una cuenta de Google Cloud; el nombre de la tabla sale de los resultados del buscador, que citan una [nota de Properati](https://blog.properati.com/869-2/))

```bash
bq show properati-data-public:properties_ar
```

Si existe, contar los avisos de venta de Santa Fe por año. Si da "Not found", el dataset ya no está publicado con ese nombre.

**Otros pendientes**

- La sección de novedades de MercadoLibre, que pide iniciar sesión, por si hay un anuncio con la fecha del cierre.
- Volumen, coordenadas y m² cubiertos de Mercado Único: preguntarlo al operador.
- Términos de Tokko Broker para este uso.
