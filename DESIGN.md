---
name: Habitat Index
description: Mapa de Hechos de Gran Santa Fe, con el lenguaje de los pisos de mosaico calcáreo
colors:
  shell: "#1f463d"
  shell-deep: "#16352e"
  ground: "#e3e6e2"
  surface: "#f8f9f7"
  joint: "#d8ddd8"
  ink: "#1d2623"
  ink-soft: "#5b6863"
  shell-muted: "#bdd0c7"
  severity-low: "#eccb7c"
  severity-low-figure: "#5a3c08"
  severity-mid: "#a9501c"
  severity-high: "#5e1712"
  figure-light: "#fbf3e6"
  water: "#b9ccd0"
  park: "#d3dccf"
typography:
  title:
    fontFamily: "Asap Variable, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.22
  brand:
    fontFamily: "Asap Variable, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.2
  brand-compact:
    fontFamily: "Asap Variable, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: "Asap Variable, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Asap Variable, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.4
  credit:
    fontFamily: "Asap Variable, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  tile: "0px"
  checkbox: "3px"
  segment: "4px"
  control: "6px"
  panel: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  filter-rail:
    backgroundColor: "{colors.shell}"
    textColor: "{colors.surface}"
    padding: "24px"
    width: "348px"
  period-option:
    backgroundColor: "{colors.shell-deep}"
    textColor: "{colors.shell-muted}"
    rounded: "{rounded.segment}"
    height: "44px"
  period-option-selected:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.shell}"
  incident-detail:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    width: "372px"
---

# Design System: Habitat Index

> Estado: acordado con el mantenedor el 24/12/2026, antes de construir la UI (#10).

## Overview

**Creative North Star: "El piso del zaguán"**

Los pasillos de las casas santafesinas tienen pisos de mosaico calcáreo: pocas piezas geométricas, pigmentos minerales planos y un dibujo que se entiende al mirarlo entero. El mapa usa ese lenguaje. Cada grupo de **Tipos de delito** es una baldosa con una figura que se reconoce sin leyenda, el color de la baldosa dice la **Gravedad**, y los **Hechos** se apoyan sobre un mapa gris cemento que no compite con ellos.

Es una herramienta para mirar con calma. No alarma, no vende y no aconseja: muestra qué se publicó, dónde fue y quién lo cuenta. El mosaico aporta la paleta, la tipografía, la densidad y la baldosa; los controles son los de siempre.

**Key Characteristics:**
- La baldosa es la única pieza expresiva, y siempre significa algo.
- Los colores cálidos son la escala de Gravedad y no se usan para nada más.
- Solo tema claro: se usa de día, en casa o en la calle, comparando con tiempo.

## Colors

Pigmentos de óxido sobre cemento: apagados, minerales y planos.

### Primary
- **Verde zaguán** (#1f463d): el panel de filtros y la barra del celular. Con **Verde zaguán hondo** (#16352e) para el fondo de los controles.

### Secondary: la escala de Gravedad

Un solo recorrido de óxidos, de claro a oscuro. Más oscuro es más grave, también en escala de grises.

| Gravedad | Fondo | Figura |
|---|---|---|
| 1 a 3 | Arena (#eccb7c) | Tierra (#5a3c08) |
| 4 a 6 | Terracota (#a9501c) | Dibujo claro (#fbf3e6) |
| 7 a 10 | Rojo óxido (#5e1712) | Dibujo claro (#fbf3e6) |
| Sin gravedad (`otro`) | Cemento claro (#f8f9f7) | Tinta media (#5b6863) |

### Neutral
- **Cemento** (#e3e6e2): suelo del mapa. **Cemento claro** (#f8f9f7): superficies de lectura.
- **Junta** (#d8ddd8): líneas divisorias. **Tinta** (#1d2623) y **Tinta media** (#5b6863): texto.
- **Verde pálido** (#bdd0c7): texto secundario sobre verde zaguán.
- **Agua** (#b9ccd0) y **Parque** (#d3dccf): solo en el mapa, siempre apagados.

### Named Rules
**The Colour Is Severity Rule.** El color dice la **Gravedad** y la figura dice el grupo. Un Hecho más grave nunca se ve más leve que otro por su color, así que los tipos no tienen color propio.

**The No Good Green Rule.** Ningún Hecho es verde ni azul: se leerían como algo bueno. El verde es del panel y no aparece en la escala.

**The Reserved Scale Rule.** Los tres colores de Gravedad no se usan para decorar, ni para botones, casillas o errores.

## Typography

**Fuente única:** Asap (Omnibus-Type, fundición argentina; licencia OFL), servida desde la propia web. Tiene ancho parejo, se lee bien en tamaños chicos y sus esquinas apenas suaves acompañan a la baldosa sin imitarla.

- **Brand** (700, 1.5rem; 1.25rem en la barra del celular): el nombre del producto.
- **Title** (600, 1.375rem, 1.22): el título neutro del Hecho.
- **Body** (400, 0.9375rem, 1.45): todo lo demás.
- **Label** (600, 0.875rem): encabezados de filtros y del detalle, sin mayúsculas sostenidas. En 400, el texto de apoyo del panel.
- **Credit** (400, 0.75rem): la atribución y, en 700, la cantidad en la esquina de una baldosa con varios Hechos.

Cantidades y fechas usan cifras tabulares. Los rótulos del mapa usan Noto Sans, la que sirve el proveedor de teselas.

## Layout

- **Escritorio (desde 1024px):** panel de filtros fijo a la izquierda (348px), mapa en el resto, detalle flotante arriba a la derecha (372px, a 24px de los bordes). El detalle no tapa el panel ni bloquea el mapa.
- **Celular y tableta:** el mapa ocupa toda la pantalla. Arriba, una barra con el nombre, la cantidad de Hechos con su período y el botón «Filtros», que abre una hoja. El detalle sube desde abajo, ocupa como mucho el 60% del alto y deja a la vista el marcador elegido.
- **Celular acostado (desde 640px de ancho y hasta 480px de alto):** el detalle es la misma tarjeta del escritorio, a la derecha y a 8px de los bordes, porque una hoja desde abajo casi no dejaría lugar para leer. Lo demás sigue como en el celular.
- **Al girar el celular o cambiar el tamaño de la ventana,** el marcador elegido sigue en la parte libre del mapa, salvo que la persona haya movido el mapa hasta dejar de verlo.
- Todo control táctil mide al menos 44px. Ritmo de espacios: 4, 8, 16 y 24px.

## Elevation & Depth

Plano por defecto. Una sola sombra, para lo que flota sobre el mapa: `0 6px 24px rgb(29 38 35 / 0.15)`.

## Shapes

La baldosa tiene esquinas rectas, siempre. Los controles usan 6px y los paneles 8px; por dentro, las opciones del período usan 4px y las casillas 3px. Las figuras no salen de la baldosa: no hay fondos ni guardas decorativas.

## Components

### Baldosa (marcador, filtro y encabezado del detalle)
La misma figura en los tres lugares.

| Grupo | Figura | Tipos de la taxonomía v1 |
|---|---|---|
| Homicidios | Cruz | `homicidio` |
| Armas de fuego | Pistola | `herido_arma_fuego`, `balacera_sin_heridos` |
| Robos con violencia | Antifaz | `robo_con_lesiones`, `entradera`, `robo_con_arma`, `robo` |
| Agresiones y amenazas | Puño | `lesiones`, `amenazas`, `abuso_sexual`, `secuestro`, `extorsion` |
| Hurtos y tentativas | Billetera | `hurto`, `tentativa_robo` |
| Autos, motos y bicis | Auto | `robo_vehiculo`, `robo_bicicleta` |
| Daños y usurpaciones | Vidrio roto | `danos`, `usurpacion` |
| Venta de drogas | Cápsula | `venta_estupefacientes` |
| Otros | Lisa | `otro`; el grupo aparece solo si la exportación trae alguno, aunque no esté en el período ni en el mapa |

Los nombres son de uso común, no de código penal. Un grupo reúne solo tipos que su figura puede representar.

Homicidios va aparte de Armas de fuego porque no todos se cometen con una: la pistola afirmaría algo que el Hecho no dice.

**The Read It Cold Rule.** La figura se entiende la primera vez, sin mirar la leyenda. Es una silueta plana de una sola pieza, con cortes geométricos, legible a 24px. Sin sangre, sin cuerpos, sin armas apuntando a nadie ni caricaturas.

Los grupos son un recurso de la interfaz: no cambian la taxonomía ni las gravedades.

- **En el mapa y en el detalle:** con el color de su Gravedad. Un borde claro la separa del suelo y de las vecinas.
- **En los filtros:** neutra, verde zaguán sobre cemento claro, porque un grupo reúne gravedades distintas.
- **Orden:** si dos se superponen, la más grave queda arriba.
- **Tamaño en el mapa:** 24px. El área táctil llega a 44px.
- **Elegida:** crece a 46px, junta incluida, y queda por encima del resto.

### Agrupación (marcador de varios Hechos)
Cuando hay muchos Hechos cerca, se juntan en una marca con la cantidad y se separan a medida que se acerca el mapa.
- **Forma:** cuadrado cemento claro con borde de tinta, el número al centro y, abajo, una barra con la proporción de cada rango de Gravedad. Así un hecho grave no se pierde dentro del número.
- **Tamaño:** 34px hasta 9 Hechos, 42px hasta 49 y 50px desde 50. Crece poco a propósito.
- **Al tocarla:** el mapa se acerca lo justo para que se abra.
- **A escala de calle** (desde el zoom 16) no quedan agrupaciones.
- **Varios Hechos en la misma dirección** no son una agrupación, porque ningún zoom los separa, y no se ven como una: llevan la baldosa del más grave, de 34px, con la cantidad en un círculo en la esquina. Al tocarla se abre el detalle, que arriba dice «1 de 4 hechos en este lugar» y permite pasar de uno a otro.
- **Con filtros:** se reagrupa con los Hechos que quedan, así que el número siempre coincide con lo filtrado.
- **Lector de pantalla:** «38 hechos: 20 de gravedad 1 a 3, 12 de 4 a 6, 6 de 7 a 10. Acercar».

**The Count Is Not A Verdict Rule.** El fondo de la agrupación es neutro, sin importar cuántos Hechos tenga: cuenta lo publicado, no califica el lugar. Por eso no se tiñe de rojo ni se vuelve mancha.

### Filtros
- **Período:** 3, 12 o 24 meses, contados hacia atrás desde la fecha de exportación, que se muestra debajo («Datos al 24/12/2026. El mapa cubre los últimos 24 meses»). Arranca en 12. No hay un período más largo porque la exportación llega hasta ahí: la web baja el archivo entero, y sin límite pesaría más cada día. La cantidad de Hechos siempre dice su período: «64 hechos en Gran Santa Fe, últimos 12 meses».
- **Tipo de delito:** una casilla por grupo, con su baldosa y la cantidad de Hechos del período. Cada grupo se despliega para elegir tipos sueltos; si están marcados solo algunos, la casilla queda en estado intermedio.
- Cada cambio se aplica en el momento, sin botón. Si el mapa queda vacío, se dice por qué: ningún Hecho coincide, o los que coinciden no tienen una ubicación precisa. Se ofrece restablecer los filtros solo si no son los iniciales.
- Al pie: la escala de Gravedad, con sus tres rangos rotulados, y el alcance de los datos («Solo hechos publicados por medios locales y ubicados con precisión. Que un lugar no tenga marcas no quiere decir que no haya pasado nada»).

### Detalle del Hecho
- Encabezado con el color de la Gravedad, la baldosa, el Tipo de delito y «Gravedad N de 10».
- Título neutro, fecha (con «fecha aproximada» si corresponde) y lugar, con el barrio cuando se conoce. Debajo, la localidad y, en un robo de auto o moto, el vehículo; si ninguna Publicación los dice, «Sin dato».
- «Publicaciones que lo cuentan»: medio, fecha y enlace, al mismo tamaño que el resto del texto. Abren en otra pestaña.
- Se cierra con el botón, con Escape o tocando el mapa.

### Mapa base
Agua, parques, calles, nombres de calles y barrios. Sin comercios, sin edificios y sin relieve. Las calles son más claras que el suelo; los rótulos, Tinta media (los barrios, desde que abre el mapa, y corridos si una marca los taparía), y los del agua, un tono azulado (#4a6268).

### Atribución
Siempre a la vista, nunca plegada detrás de un ícono: Georef (CC-BY 4.0), OpenStreetMap (ODbL), OpenMapTiles, OpenFreeMap, MapLibre y la fuente del polígono del núcleo.

### Estados
Foco visible de 3px en todo control. Con el teclado se recorren solo las marcas a la vista: las que quedan fuera del mapa o tapadas por el detalle, los créditos, un aviso o los botones de zoom vuelven al recorrido cuando se las ve. Si la marca con el foco deja de verse, el foco pasa al mapa. Si un botón desaparece al usarlo, el foco pasa a la cantidad de Hechos o, en la lista, al primer Hecho agregado. La casilla parcial lleva un guion y la vacía solo el borde. Mientras carga, el mapa ya se puede mover. Si fallan los datos, un aviso en el panel (en la barra, en el celular) con un botón para reintentar, y sin cantidades: un 0 diría que no pasó nada. Si falla el mapa de fondo, los Hechos se siguen viendo, y el aviso lo dice solo si se cargaron. Si el navegador no puede mostrar mapas, se ofrece la lista.

### Movimiento
Solo para mostrar de dónde sale algo: el detalle entra en 180ms y la baldosa elegida crece en 120ms. Con `prefers-reduced-motion`, sin animación.

### Acceso sin mapa
Un enlace que aparece con el teclado, «Ver los hechos como lista», abre los mismos Hechos filtrados en una lista, que también dice cuántos faltan por no tener una ubicación precisa. Sin eso, el mapa no se puede usar con lector de pantalla.

## Do's and Don'ts

### Do:
- **Do** usar la misma baldosa en el mapa, en los filtros y en el detalle.
- **Do** decir qué falta: hechos sin ubicación precisa, fechas aproximadas, lugares sin publicaciones.
- **Do** usar los términos de `GLOSSARY.md`.

### Don't:
- **Don't** usar pines de mapa, tarjetas con foto ni botones de «contactar»: es el vocabulario del portal inmobiliario.
- **Don't** darle un color propio a un tipo de delito ni usar verde o azul en un marcador.
- **Don't** usar mapas de calor, rojos brillantes, sirenas ni cintas: alarman y sugieren una densidad que los datos no prueban.
- **Don't** calificar lugares con palabras como «peligroso» o «seguro».
- **Don't** repetir baldosas como fondo o adorno.

## Decisiones técnicas

### Teselas: OpenFreeMap
Es gratis, sin clave, sin registro y sin límite de pedidos, y permite uso comercial. Encaja con un sitio estático de costo casi cero (ADR 0003). Permite un estilo propio, que se guarda en el repo.

- **Protomaps, descartado por ahora:** su API pide clave y es gratis solo para uso no comercial. Alojar un extracto propio da más control, pero exige un hosting con pedidos por rango y regenerar el archivo a mano, y todavía no hay despliegue decidido.
- **Riesgo asumido:** OpenFreeMap no garantiza disponibilidad y puede cerrar sin aviso. Usa el esquema OpenMapTiles sin cambios, así que el estilo sirve con cualquier otro proveedor de ese esquema. Pasar a Protomaps obligaría a reescribir las capas.

### Componentes: HTML nativo y Tailwind, sin librería
Esta UI necesita casillas, opciones, un desplegable, una hoja y un panel. El navegador los resuelve con `input`, `button` y `dialog`, accesibles y sin dependencias.

- **shadcn, descartado:** trae su propia estética y habría que deshacerla para llegar a la baldosa.
- **Radix Primitives, reservado:** se suma cuando aparezca algo que el HTML nativo no resuelva bien, como un buscador de barrios con autocompletado.
