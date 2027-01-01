---
name: Habitat Index
description: Mapa de Hechos, del Índice de seguridad, del Índice de costo de vivienda y de su cruce en Gran Santa Fe, con el lenguaje de los pisos de mosaico calcáreo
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
  band-5: "#cacfe0"
  band-4: "#aeb1d0"
  band-3: "#9592b8"
  band-2: "#7b6b97"
  band-1: "#6a4775"
  price-band-5: "#cfe2f3"
  price-band-4: "#93bbdf"
  price-band-3: "#5a92c6"
  price-band-2: "#2f689f"
  price-band-1: "#143a66"
  cross-low-low: "#c9d4f2"
  cross-low-mid: "#7fc0e6"
  cross-low-high: "#1d7fc0"
  cross-mid-low: "#dba6c6"
  cross-mid-mid: "#7d74a8"
  cross-mid-high: "#174a80"
  cross-high-low: "#c0588d"
  cross-high-mid: "#7d2f63"
  cross-high-high: "#2a1c45"
  hatch: "#b4bcb6"
  hatch-strong: "#8f9a94"
  hatch-crossed: "#7f8a84"
typography:
  title:
    fontFamily: "Asap Variable, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.22
  page-title:
    fontFamily: "Asap Variable, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.2
  part-title:
    fontFamily: "Asap Variable, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 600
    lineHeight: 1.2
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
  cell-panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    width: "372px"
  compact-legend:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
---

# Design System: Habitat Index

> Estado: acordado con el mantenedor el 24/12/2026, antes de construir la UI (#10). La **Capa** del **Índice de seguridad** se acordó el mismo día (#46), también antes de construirla (#47 a #51). La del **Índice de costo de vivienda** se acordó el 26/12/2026, antes de construirla (#3). La de **Habitabilidad**, que cruza las dos, se definió el 30/12/2026, también antes de construirla (#84), igual que su puntaje y el control de peso (#85) y su parte de la metodología (#87).

## Overview

**Creative North Star: "El piso del zaguán"**

Los pasillos de las casas santafesinas tienen pisos de mosaico calcáreo: pocas piezas geométricas, pigmentos minerales planos y un dibujo que se entiende al mirarlo entero. El mapa usa ese lenguaje. Cada grupo de **Tipos de delito** es una baldosa con una figura que se reconoce sin leyenda, el color de la baldosa dice la **Gravedad**, y los **Hechos** se apoyan sobre un mapa gris cemento que no compite con ellos. Debajo, la **Capa** tiñe el suelo con otro pigmento, que dice la **Franja** de cada **Celda**: ciruela en la de seguridad, azul en la de costo de vivienda. La de Habitabilidad cruza los dos pigmentos.

Es una herramienta para mirar con calma. No alarma, no vende y no aconseja: muestra qué se publicó, dónde fue y quién lo cuenta. El mosaico aporta la paleta, la tipografía, la densidad y la baldosa; los controles son los de siempre.

**Key Characteristics:**
- La baldosa es la única pieza expresiva, y siempre significa algo.
- Los colores cálidos son la escala de Gravedad, del celeste grisáceo al ciruela va la de Franjas de seguridad, y el azul es la de Franjas de costo. El cruce de las dos tiene sus propios nueve colores. Ninguno se usa para nada más.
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

### Tertiary: la escala de Franjas

Es la del Índice de seguridad. La de costo está en la sección siguiente.

Un solo recorrido, de niebla a ciruela. Más oscuro es más Hechos cerca, o más graves, también en escala de grises.

| Franja | Fondo | Texto encima |
|---|---|---|
| 5, menos Hechos o más leves | Niebla (#cacfe0) | Tinta |
| 4 | Lavanda gris (#aeb1d0) | Tinta |
| 3 | Lavanda (#9592b8) | Tinta |
| 2 | Malva (#7b6b97) | Cemento claro |
| 1, más Hechos o más graves | Ciruela (#6a4775) | Cemento claro |

Si un núcleo usa menos Franjas, los extremos son siempre Niebla y Ciruela, y las del medio se reparten entre los otros tres. Con más de cinco no se distinguen: hay que rediseñar la escala.

**Celdas sin Franja,** en las Capas de seguridad y de costo. No llevan un color de la escala, porque cualquiera se leería como un resultado.
- **Datos insuficientes:** rayado diagonal fino, Rayado (#b4bcb6) sobre Cemento. En las muestras de la leyenda y del panel, Rayado fuerte (#8f9a94), porque son chicas.
- **Datos insuficientes, con Hechos adentro:** el mismo rayado cruzado con otro en sentido contrario, en Rayado cruzado (#7f8a84) sobre Cemento, con líneas de 1,1px que se repiten cada 6px en horizontal y en vertical. Solo en la Capa de seguridad, cuando al menos uno de los Hechos que cuentan para el índice está en esa misma Celda. Es más oscuro y tiene otro dibujo, así que no depende solo del color, y es gris porque no es una Franja: dice que ahí se publicó algo, no cuánto ni cómo se compara. En las muestras va del mismo color, con líneas de 1px cada 5px.
- **No residencial:** el mapa de siempre, sin ninguna marca. Son sobre todo islas, bañados y campo, y marcarlas llevaría la vista adonde no vive casi nadie.

### Quaternary: la escala de Franjas de costo

Un solo recorrido de azul enlozado, el de las chapas con el número de la casa. Más oscuro es un precio más alto, también en escala de grises. Que sea más alto no es mejor ni peor.

| Franja | Fondo | Texto encima |
|---|---|---|
| 5, precio más bajo | Azul pálido (#cfe2f3) | Tinta |
| 4 | Azul claro (#93bbdf) | Tinta |
| 3 | Azul medio (#5a92c6) | Tinta |
| 2 | Azul enlozado (#2f689f) | Cemento claro |
| 1, precio más alto | Azul noche (#143a66) | Cemento claro |

En las dos Capas la Franja 1 es la más oscura y la del valor más alto. Con menos Franjas se reparten igual que en la de seguridad.

### Los nueve colores del cruce

Son de la Capa de Habitabilidad. Hacia la derecha entra el azul de los precios, y hacia abajo, el ciruela de los Hechos. Más oscuro es más, como en las otras Capas.

| | Precio más bajo | Intermedio | Más alto |
|---|---|---|---|
| **Menos hechos** | #c9d4f2 | #7fc0e6 | #1d7fc0 |
| **Intermedio** | #dba6c6 | #7d74a8 | #174a80 |
| **Más hechos** | #c0588d | #7d2f63 | #2a1c45 |

- **El color nunca va solo.** Los nueve se revisaron para los tipos más comunes de daltonismo, pero algunos pares quedan cerca. La leyenda, el panel y la lista dicen la combinación con palabras.
- **Nunca llevan texto encima:** en tres de los nueve no se lee ni la Tinta ni el Cemento claro.
- **Celdas que no entran en el cruce:** las residenciales a las que les falta un dato, o los dos, llevan el rayado simple de datos insuficientes. El rayado cruzado es solo de la Capa de seguridad. Las no residenciales no llevan ninguna marca.

### Neutral
- **Cemento** (#e3e6e2): suelo del mapa. **Cemento claro** (#f8f9f7): superficies de lectura.
- **Junta** (#d8ddd8): líneas divisorias. **Tinta** (#1d2623) y **Tinta media** (#5b6863): texto.
- **Verde pálido** (#bdd0c7): texto secundario sobre verde zaguán.
- **Agua** (#b9ccd0) y **Parque** (#d3dccf): solo en el mapa, siempre apagados.

### Named Rules
**The Colour Is Severity Rule.** El color dice la **Gravedad** y la figura dice el grupo. Un Hecho más grave nunca se ve más leve que otro por su color, así que los tipos no tienen color propio.

**The No Good Green Rule.** Ningún Hecho es verde ni azul: se leerían como algo bueno. El verde es del panel y no aparece en la escala. Tampoco una **Franja** ni un color del cruce es verde: aprobaría un lugar donde solo se publicaron menos Hechos, o más leves. El azul es solo de los precios, también en el cruce, y no opina: el más bajo y el más alto son el mismo pigmento.

**The Reserved Scale Rule.** Los tres colores de Gravedad, los cinco de cada escala de Franjas y los nueve del cruce no se usan para decorar, ni para botones, casillas o errores.

**The Three Scales Rule.** Los óxidos son de los Hechos; el ciruela y el azul son del suelo. Las dos escalas de Franjas nunca están juntas en el mapa: donde hay que ver los dos datos a la vez se usan los nueve colores del cruce, que son solo de la Capa de Habitabilidad. Una baldosa nunca lleva un color del suelo, y una Celda nunca lleva color de Gravedad.

## Typography

**Fuente única:** Asap (Omnibus-Type, fundición argentina; licencia OFL), servida desde la propia web. Tiene ancho parejo, se lee bien en tamaños chicos y sus esquinas apenas suaves acompañan a la baldosa sin imitarla.

- **Brand** (700, 1.5rem; 1.25rem en la barra del celular): el nombre del producto.
- **Title** (600, 1.375rem, 1.22): el título neutro del Hecho, la frase que explica una Franja, el precio de una Celda, el nombre de un Barrio y los títulos de sección de la metodología.
- **Page title** (600, 1.875rem, 1.2) y **Part title** (600, 1.625rem, 1.2): el título de la metodología y el de cada parte, solo cuando explica los tres índices. Sin precios no hay partes, y el título de la página usa Title.
- **Body** (400, 0.9375rem, 1.45): todo lo demás.
- **Label** (600, 0.875rem): encabezados de filtros y del detalle, sin mayúsculas sostenidas. En 400, el texto de apoyo del panel.
- **Credit** (400, 0.75rem): la atribución y, en 700, la cantidad en la esquina de una baldosa con varios Hechos.

Cantidades y fechas usan cifras tabulares. Los rótulos del mapa usan Noto Sans, la que sirve el proveedor de teselas.

## Layout

- **Escritorio (desde 1024px):** panel fijo a la izquierda (348px) con el selector de Capa y, debajo, los controles de la elegida, mapa en el resto, y arriba a la derecha una tarjeta flotante (372px, a 24px de los bordes) para el detalle de un Hecho o el panel de una Celda, una Zona o un Barrio. Hay una sola tarjeta a la vez, que no tapa el panel ni bloquea el mapa.
- **Celular y tableta:** el mapa ocupa toda la pantalla. Arriba, una barra con el nombre, el resumen de la Capa elegida y un botón que abre una hoja con lo mismo que el panel del escritorio, menos el selector de Capa. Con Seguridad, el resumen es la cantidad de Hechos con su período y el botón dice «Capa y filtros»; con Costo de vivienda, «Precios de diciembre de 2026» y «Leyenda»; con Habitabilidad, «72 hexágonos con los dos datos» y «Puntaje y leyenda». Debajo del resumen, en una línea propia, va [de cuándo son los datos](#de-cuándo-son-los-datos), y después el selector de Capa, para comparar las tres con un toque. Abajo a la izquierda del mapa, la leyenda compacta. El detalle y los paneles suben desde abajo, ocupan como mucho el 60% del alto y dejan a la vista lo elegido.
- **Celular acostado (desde 640px de ancho y hasta 480px de alto):** el detalle y los paneles son la misma tarjeta del escritorio, a la derecha y a 8px de los bordes, porque una hoja desde abajo casi no dejaría lugar para leer. El selector de Capa va en la misma línea que el nombre, para no sacarle alto al mapa; eso, ya desde 560px de ancho. De cuándo son los datos queda en una línea debajo. Entre 560 y 640px, si hay precios, la leyenda compacta va a la derecha de los botones de zoom, para no taparlos. Lo demás sigue como en el celular.
- **Al girar el celular o cambiar el tamaño de la ventana,** el marcador, la Celda o la Zona que se eligió sigue en la parte libre del mapa, salvo que la persona haya movido el mapa hasta dejar de verlo.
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

### De cuándo son los datos
«Hechos al 31 dic · Precios al 31 dic», debajo del resumen, en la barra del celular y en el panel del escritorio, con cualquier Capa elegida. Va en Label 400, en el tono de apoyo del panel.
- **Hechos:** hasta qué día se buscaron, que es el del feed leído hasta el final hace más tiempo. Volver a exportar no la cambia.
- **Precios:** el día en que se leyeron los avisos. Sin precios, va solo la de los Hechos.
- **El año** aparece solo cuando no es el actual: «Precios al 31 dic 2026». Con los dos años, sigue entrando en una línea de 360px. Una fecha nunca se corta entre dos líneas.
- **Si no se sabe hasta cuándo se buscaron los Hechos,** porque algún feed nunca se leyó hasta el final, esa parte no aparece. Nunca se pone la fecha de exportación en su lugar.

### Selector de Capa
Arriba de todo en el panel, y en la barra del celular: «Seguridad», «Vivienda» y «Habitabilidad», con la misma forma que el período. Se ve una Capa por vez. Cada opción ocupa lo que mide su nombre, para que entren las tres en un celular de 360px sin que ningún nombre se corte.
- **Al entrar** está elegida Seguridad, con los Hechos que la explican.
- **Con Costo de vivienda o Habitabilidad** no se ven los Hechos ni sus filtros: no explican los precios, y un filtro a la vista parecería cambiar los colores.
- **Cambiar de Capa** no mueve el mapa. Si hay una Celda elegida sigue elegida, y su panel pasa a ser el de la otra Capa: así se comparan los datos de un mismo lugar. Si al pasar a Seguridad el índice está apagado, la Celda queda en espera, sin panel: aparece al prenderlo o al pasar a otra Capa, salvo que se haya elegido otra cosa. Si el índice no cargó, también espera, y aparece al volver a Costo de vivienda. En cambio, apagar el índice con una Celda abierta en Seguridad la suelta: no vuelve al prenderlo. Una Zona pasa a la Celda que se tocó, porque cada Capa tiene las suyas. El detalle de un Hecho y el panel de un Barrio se cierran. El foco se queda en el selector.
- Cada Capa recuerda sus controles mientras la web está abierta, también el peso de Habitabilidad. «Hexágonos» o «Zonas» vale para Seguridad y Costo de vivienda; Habitabilidad se ve siempre en hexágonos.

### Panel de Seguridad: dos bloques
Con Seguridad elegida, el panel del escritorio y la hoja «Capa y filtros» del celular tienen dos bloques separados por una línea. Cada uno empieza con su casilla.
1. **«Índice de seguridad»** prende y apaga la Capa. Apagada, se ocultan su selector y su leyenda.
2. **«Hechos en el mapa»** muestra u oculta los marcadores. Los filtros siguen a la vista aunque estén ocultos, porque también valen para la lista y para el panel de Barrio.

**Al entrar** están prendidos los dos bloques, en hexágonos y con los filtros iniciales: se ve la comparación junto con los Hechos que la explican.

### Capa del Índice de seguridad
**Palabras.** El nombre es «Índice de seguridad», pero la interfaz describe Hechos y no califica lugares: ni «seguro» o «peligroso», ni «más segura» o «menos segura».
- En la interfaz, una **Celda** se llama «hexágono», que es lo que se ve. Es la única excepción al término de `GLOSSARY.md`; en el código y en los documentos sigue siendo Celda. La página de metodología usa las dos palabras, porque es donde se presenta el término «Celda». **Zona**, **Franja** y **Barrio** se llaman igual.
- La Franja siempre va con su total («Franja 2 de 5») y con su frase:

| Franja | Frase |
|---|---|
| 5 | «Entre las partes de Gran Santa Fe con menos hechos publicados, o más leves» |
| 4 | «Menos hechos publicados, o más leves, que en la mayor parte de Gran Santa Fe» |
| 3 | «En la mitad de la escala de Gran Santa Fe» |
| 2 | «Más hechos publicados, o más graves, que en la mayor parte de Gran Santa Fe» |
| 1 | «Entre las partes de Gran Santa Fe con más hechos publicados, o más graves» |

Con otra cantidad de Franjas, las frases de los extremos no cambian; las demás usan la de su mitad, y la del medio existe solo si la cantidad es impar.

- **Suma ponderada:** siempre con «Más alta es más hechos cerca, o más graves» y con el rango del núcleo («En Gran Santa Fe va de 7,2 a 50,1»), porque va al revés que el número de Franja. Lleva un decimal, con coma.

**En el mapa,** igual en todas las Capas
- Los colores son opacos y van debajo del agua, las calles y los rótulos: la laguna y los ríos siguen siendo agua, y las calles se leen sobre cualquier color. Tapan los parques.
- **Hexágonos:** una línea Cemento de 1px separa los que tienen color. Se omite cuando el hexágono mide menos de 24px en pantalla, porque taparía el color.
- **Zonas:** los mismos colores sin líneas internas, con un contorno Tinta de 1,5px en cada una. Las Celdas sin Franja se ven igual que en hexágonos.
- **Elegida:** la Celda o la Zona lleva un borde Tinta de 3,5px con otro Cemento claro por fuera, encima de las calles y debajo de los rótulos y las marcas.

**Selector:** «Hexágonos» y «Zonas», con la misma forma que el período. Cambiar de vista no mueve el mapa. Si hay una Celda elegida, sigue elegida, y una Zona pasa a la Celda que se tocó.

**Leyenda,** debajo del selector:
- Las Franjas en una fila, de la 5 a la 1, cada una con su número. Va de claro a oscuro, como la de Gravedad. En los extremos, «Menos hechos o más leves» y «Más hechos o más graves».
- «Datos insuficientes», con su rayado; «Hubo hechos, faltan datos para compararlo», con el rayado cruzado; y «Sin marca: casi no hay viviendas», con el color del suelo.
- «Compara partes de Gran Santa Fe entre sí, con todos los tipos de delito de los últimos 24 meses. Los filtros de abajo no lo cambian.» Los meses salen del corte de la Capa exportada. Sigue el enlace «Cómo se calcula».

**Leyenda compacta,** solo en el celular y la tableta: «Índice de seguridad», las Franjas sin números, y «Menos hechos» y «Más» en los extremos. Es un botón que abre la hoja «Capa y filtros». No aparece con la Capa apagada ni con una hoja abierta.

**Qué abre cada toque**
- Un marcador o una agrupación gana siempre sobre la Celda que tiene debajo.
- En cualquier otro punto del núcleo, incluida el agua, se abre la Celda, o la Zona si es esa vista y la Celda tiene Franja. Tocarla otra vez la cierra.
- Fuera del núcleo, o con la Capa apagada, el toque cierra lo que esté abierto.

### Panel de Celda
Con la Capa de seguridad. El de costo está en su sección.
- **Encabezado** con el color de la Franja, un hexágono, «Franja 2 de 5» y «Cerca de San José y Las Delicias». Una Celda no tiene nombre propio: se usan los dos Barrios que más nombran los Hechos que más aportan o, si no nombran ninguno, el lugar del que más aporta, sin «inmediaciones de» ni «esquina de» al principio.
- **Título:** la frase de la Franja.
- **«Suma ponderada»**, con su aclaración y el rango del núcleo.
- **«Hechos que cuentan»**, con la cantidad y «De este hexágono y de los que lo rodean, que valen la mitad». El peso sale de la Capa exportada; si no es un solo anillo, dice «que valen menos».
- **«Los 5 que más aportan»**, de mayor a menor: baldosa, título, fecha, lugar y su aporte a la suma. Si hay 5 o menos, «Cuánto aporta cada uno». Si alguno no está en la exportación de Hechos, el título no cambia y al pie se dice: «Falta 1 en la lista: el índice lo cuenta, pero no está en los datos actuales de hechos.»
- Al final, «Cómo se calcula el índice».

Cada Hecho abre su detalle, que arriba suma **«Volver al hexágono»**; la Celda sigue marcada en el mapa. Los filtros no cambian este panel. Un Hecho sin marcador se abre igual, y su detalle dice «Ubicación aproximada: no tiene marcador en el mapa» (y, si la nota da una altura o una esquina, «Solo encontramos la calle, así que no cuenta en el Índice de seguridad») o «Los filtros lo dejan afuera del mapa».

**Sin Franja,** el encabezado es Junta con texto Tinta, y no hay suma ponderada:
- **Datos insuficientes:** «No hay suficientes hechos publicados cerca para comparar». Debajo, «No quiere decir que no haya pasado nada: puede que los medios no lo hayan contado», y los Hechos cercanos que trae la exportación, sin su aporte, o que no hay ninguno.
- **Datos insuficientes, con Hechos adentro:** el hexágono lleva el rayado cruzado y el título es «Hubo hechos, faltan datos para compararlo». Debajo, «No hay suficientes hechos publicados cerca para comparar. Puede que haya habido otros que los medios no contaron», y los mismos Hechos cercanos.
- **No residencial:** «Acá casi no hay viviendas». Debajo, por qué no entra en la comparación y, si hubo Hechos, que cuentan para los hexágonos vecinos.

### Panel de Zona
- **Encabezado:** «Zona de Franja 2 de 5», con la cantidad de hexágonos y su superficie.
- **Título:** la frase de la Franja. Debajo, «Una zona junta hexágonos vecinos de la misma franja. No es un barrio ni un límite oficial».
- **«Suma ponderada»**, de la más baja a la más alta de sus hexágonos. No se suman entre sí, porque un mismo Hecho cuenta en varios.
- **«Ver los hechos de este punto»** abre el panel de la Celda que se tocó, sin salir de la vista de Zonas.

### Panel de Barrio
Muestra los Hechos de ubicación aproximada, que no llevan marcador. Se abre solo con Seguridad elegida, aunque el índice esté apagado.
- **Se abre desde dos lugares:** el botón «Ver los que no tienen marcador», al pie de los filtros, que abre la lista de Barrios con la cantidad de cada uno; y el nombre del Barrio en el detalle de un Hecho. Los nombres de barrio del mapa no se tocan: compiten con la Celda y no siempre coinciden con los de las Publicaciones.
- **Lista de Barrios:** alfabética, en una hoja «Hechos sin marcador». Al pie dice cuántos Hechos no nombran ninguno y por eso no están ahí.
- **Panel:** encabezado Junta con «Barrio» y «Según lo nombran las publicaciones»; de título, el nombre. Debajo, cuántos Hechos no tienen marcador, por qué, y cuántos del mismo Barrio sí están en el mapa. Después, los que no lo tienen, del más reciente al más antiguo.
- Respeta los filtros. Cada Hecho abre su detalle, con «Volver al barrio».
- Los Hechos sin marcador que no nombran ningún barrio van juntos en «Sin barrio», al final de la lista; su detalle dice «Volver a los hechos».
- En el mapa no se marca nada: no hay polígonos de Barrios.

### Capa del Índice de costo de vivienda
Los mismos hexágonos, Zonas y toques que la Capa de seguridad, con la escala azul. Esta sección dice solo lo que cambia.

**Palabras.** El selector dice «Vivienda», para que las tres opciones entren holgadas; la Capa se sigue llamando Costo de vivienda. La interfaz dice «precio pedido», «más bajo» y «más alto», nunca «barato», «caro», «accesible», «exclusivo» ni «oportunidad». La Franja siempre va con su total y con su frase:

| Franja | Frase |
|---|---|
| 5 | «Entre las partes de Gran Santa Fe con el precio más bajo» |
| 4 | «Precio más bajo que en la mayor parte de Gran Santa Fe» |
| 3 | «En la mitad de la escala de Gran Santa Fe» |
| 2 | «Precio más alto que en la mayor parte de Gran Santa Fe» |
| 1 | «Entre las partes de Gran Santa Fe con el precio más alto» |

**Cuándo aparece.** El selector de Capa solo está si hay una exportación de precios. Sin ella, la interfaz es la de la Capa de seguridad sola, sin selector ni aviso, y la página de metodología no tiene las partes del costo de vivienda ni de la habitabilidad: explica solo el Índice de seguridad. Si el archivo está pero no carga, el selector queda, y la falla se dice al elegir «Costo de vivienda». Con avisos inventados, que solo existen en desarrollo, un aviso fijo sobre el mapa dice «Estos precios son inventados, para desarrollo. No salen de avisos reales.», y la fuente dice «avisos inventados para desarrollo».

**Controles,** en este orden:
1. **«Tipo de vivienda»:** «Todas», «Casas» y «Deptos.», con la misma forma que el período; un lector de pantalla dice «Departamentos». Abre en Todas: quien busca dónde vivir puede no haber elegido un tipo, y el mapa casi no cambia. Cada opción tiene sus propias Franjas, así que el mismo azul no es el mismo precio en las tres; por eso la leyenda siempre lleva los precios. Cambiar de tipo no mueve el mapa ni suelta la Celda elegida; una Zona pasa a la Celda que se tocó.
2. **«Hexágonos» y «Zonas».**

No hay casilla para apagarla: sin colores no queda nada para ver.

**Leyenda**
- «Precio pedido de venta de casas y departamentos, en dólares por m² cubierto (mediana). Avisos activos en diciembre de 2026.» Con un tipo elegido, nombra solo ese.
- Las Franjas en una fila, de la 5 a la 1. Cada una lleva su precio más bajo y el más alto («256 a 486»), en dos líneas si no entran. En los extremos, «Precio más bajo» y «Más alto».
- «Datos insuficientes», con su rayado, y «Sin marca: casi no hay viviendas». El rayado cruzado no existe en esta Capa.
- «Compara partes de Gran Santa Fe entre sí. Fuente: avisos publicados en un buscador inmobiliario.» y «Cómo se calcula», que abre la metodología en la parte de costo.

**Leyenda compacta,** solo en el celular y la tableta: «Venta, US$ por m²», o «Casas» o «Departamentos» en lugar de «Venta» si se eligió un tipo; las Franjas sin números, y «Más bajo» y «Más alto» en los extremos. Es un botón que abre la hoja «Leyenda». No aparece con una hoja abierta.

**Panel de Celda**
- **Encabezado** con el color de la Franja, un hexágono, «Franja 1 de 5» y el mismo «Cerca de…» que en la de seguridad. Si no hay Hechos cerca que le den un nombre, solo la Franja.
- **Título:** «US$ 1.208 por m²». Debajo, la frase de la Franja y, si se eligió un tipo, cuál.
- **Con Todas,** sigue el precio de cada tipo: «Casas: US$ 980» y «Departamentos: US$ 1.720». El que no llega al mínimo dice «sin datos suficientes». Así se ve qué hay detrás del precio mezclado.
- **«Qué es»:** «Mediana del precio pedido de venta: el precio que deja a cada lado la mitad del peso de los avisos».
- **«Avisos que cuentan»,** con la cantidad y «De este hexágono y de los que lo rodean, que valen la mitad». El peso sale de la Capa exportada.
- **«Mes»,** el de los datos.
- **Al final,** «Fuente: avisos publicados en un buscador inmobiliario» y «Cómo se calcula». No se listan ni se enlazan los avisos.
- **Datos insuficientes:** encabezado Junta con texto Tinta y «No hay suficientes avisos cerca para dar un precio», o «avisos de casas» si se eligió ese tipo. Debajo, cuántos hay y «No quiere decir que el precio sea bajo ni alto».
- **Por qué no alcanzan:** después de la cantidad, «Los de alrededor valen la mitad, y entre todos tienen que sumar 5 o más», porque pueden ser más que el mínimo y pesar menos. Los dos valores salen de la Capa exportada.
- **No residencial:** como en la de seguridad, sin la parte de los Hechos.

**Panel de Zona:** el mismo que en la de seguridad, con el precio más bajo y el más alto de sus hexágonos en lugar de la suma ponderada, y «Ver el precio de este punto», que abre la Celda que se tocó.

### Capa de Habitabilidad
Cruza en cada hexágono los dos datos: el Índice de seguridad y el Índice de costo de vivienda, con el precio de todas las viviendas. Los mismos hexágonos y toques que en las otras Capas; esta sección dice lo que cambia.

**Palabras.** «Habitabilidad» es el nombre de la Capa, y no califica un lugar. Los textos describen los dos datos y no concluyen nada: nunca «segura», «cara» ni «barata», ni «mejor», «conviene» o «recomendado».

| Nivel | Hechos | Precio |
|---|---|---|
| El tercio más bajo | «Menos hechos» | «Precio más bajo» |
| El del medio | «Intermedio» | «Intermedio» |
| El más alto | «Más hechos» | «Más alto» |

Fuera de la tabla, la combinación se dice entera: «Menos hechos y precio más alto», «Nivel intermedio de hechos y precio más bajo», «Más hechos y precio intermedio».

**Niveles.** Son los tercios de cada Capa entera, entre todas sus Celdas con Franja y no solo entre las que tienen los dos datos. Así el orden es siempre el de la Franja: a más Franja, igual o menos nivel. Son dos divisiones distintas, y un mismo hexágono puede leer «Más hechos» y estar en la Franja 3 de seguridad, porque el tercio más alto incluye parte de ella. Dos Celdas con el mismo valor comparten nivel.

**Cuándo aparece.** Solo si hay una exportación de precios, junto con el selector de Capa. Con avisos inventados lleva el mismo aviso fijo que Costo de vivienda.

**Qué no tiene**
- **Marcadores de Hechos:** taparían los colores y explican uno solo de los dos datos. Tampoco sus filtros, que parecerían cambiarlos.
- **«Hexágonos» y «Zonas»:** una Zona junta hexágonos de la misma Franja, y acá no hay Franja. La vista elegida se conserva para las otras Capas, y una Zona elegida pasa a la Celda que se tocó.
- **«Tipo de vivienda»:** se cruza el precio de todas. La Capa de costo recuerda el tipo elegido.
- **Casilla para apagarla,** como en Costo de vivienda.

**Puntaje.** Un número de 0 a 100 por hexágono: el promedio de los dos datos, cada uno con su peso. Cada dato vale según su lugar entre todos los hexágonos de su Capa que lo tienen, el mismo del que sale su nivel, dado vuelta: menos hechos y precio más bajo suman más. Se muestra redondeado y siempre con su total, «78 de 100», y con «Más alto es menos hechos y precio más bajo, según el peso que elegiste». No lleva color, nota ni frase propia: ordena los datos según un peso y no aconseja un lugar. Un hexágono sin alguno de los dos datos no lleva puntaje, aunque ese dato pese 0.

**Orden del panel,** igual en la hoja «Puntaje y leyenda» del celular: los colores de la leyenda con sus muestras, el control «Qué pesa más», los hexágonos con más puntaje y, al final, los textos de la leyenda. Los colores van primero porque sin ellos no se lee el mapa, y la lista es larga: así nunca quedan debajo de ella. El control va pegado a la lista, para ver cómo cambia el orden mientras se lo mueve.

**Control «Qué pesa más».** Es un deslizador, el único de la interfaz.
- **Extremos:** «Hechos» a la izquierda y «Precio» a la derecha, cada uno con su peso al lado («Hechos 50%», «Precio 50%»). Los dos suman siempre 100. Correrlo hacia un nombre le da más peso.
- **Al entrar,** 50 y 50. Va de 5 en 5, hasta 100 y 0 en cada punta. El puntaje del panel abierto cambia en el momento, sin mover el mapa ni el foco.
- **Debajo,** «Cambia el puntaje de cada hexágono y el orden de la lista. Los colores del mapa no cambian.»
- **Forma:** `input` de rango nativo. Una línea Verde pálido de 4px y una perilla Cemento claro de 24px con esquinas de 6px, en un área táctil de 44px de alto. La línea es pareja, sin una parte llena: ningún lado es el avance del otro. Los colores de las escalas no se usan acá. El foco rodea la perilla, para no tapar los textos.
- **Con teclado,** las flechas, Inicio y Fin. Un lector de pantalla dice los dos pesos: «Hechos 70%, precio 30%».
- Si ningún hexágono tiene los dos datos, no aparece.

**«Hexágonos con más puntaje»,** debajo del control: los 10 de puntaje más alto con el peso elegido, o los que haya si son menos. Es un orden de hexágonos y no de Zonas, que en esta Capa no existen.
- **Debajo del título,** «Según el peso que elegiste. Al tocar uno, se ve en el mapa.» El título y las filas dicen qué se ordena, sin podio, medallas ni colores de premio: es un orden de datos y no un consejo.
- **Cada fila** lleva su puesto, su «Cerca de…», su puntaje («87 de 100») a la derecha y, debajo del nombre, su combinación con una muestra del color, con el mismo borde Cemento que en la leyenda. Los nombres largos pasan a otra línea y no se cortan. Dos hexágonos vecinos pueden llamarse igual: no se juntan ni se esconde ninguno.
- **Orden:** por el puntaje sin redondear, así que dos filas pueden decir el mismo número. Los empates van siempre igual, por el código del hexágono, que no dice nada del lugar.
- **Tocar una fila** elige ese hexágono, abre su panel y lo deja a la vista en el mapa. En el celular, además, cierra la hoja. Al cerrar el panel, el foco vuelve a la fila o, en el celular, al botón que abre la hoja.
- **La fila del hexágono elegido,** también si se lo eligió en el mapa, va en Cemento claro con texto Verde zaguán, como la opción elegida de un selector.
- **Al mover el control** las filas cambian de lugar en el momento, sin animación.
- Mientras no cargan los Hechos que dan los nombres, las filas dicen «Hexágono» y un texto lo explica, como en la lista sin mapa. Si no se pudieron cargar, debajo del texto está «Reintentar», porque en esta Capa no hay otro lugar donde pedirlo.
- Si ningún hexágono tiene los dos datos, no aparece.

**Leyenda**
- La tabla de 3×3, con «Menos hechos», «Intermedio» y «Más hechos» en las filas y «Precio más bajo», «Intermedio» y «Más alto» en las columnas. Las muestras van sobre Cemento y separadas por una junta de 2px, como en el mapa. Es una tabla de verdad: un lector de pantalla dice la combinación de cada una.
- «Falta el dato de hechos o de precio», con el rayado, y «Sin marca: casi no hay viviendas».
- «Cada nivel es un tercio de los hexágonos que tienen ese dato. En los hechos cuentan también la gravedad y la antigüedad; el precio es el pedido de venta de casas y departamentos, por m² cubierto.»
- «Compara partes de Gran Santa Fe entre sí, con los hechos de los últimos 24 meses y los avisos activos en diciembre de 2026.» Sigue la fuente de los precios.
- «Cómo se calcula», que abre la metodología en la parte de habitabilidad. Desde ahí se llega a la de cada dato, así que la leyenda no las enlaza.

**Leyenda compacta,** solo en el celular y la tableta: «Hechos y precio», la tabla sin textos adentro, «Menos hechos» y «Más hechos» al lado de la primera y la última fila, y «Precio más bajo» y «Más alto» debajo. En un celular chico acostado va sin el título, porque el mapa queda muy bajo. Es un botón que abre la hoja «Puntaje y leyenda». No aparece con una hoja abierta.

**Panel de Celda**
- **Encabezado** Junta con texto Tinta, un hexágono con el color, «Hechos y precio» y el mismo «Cerca de…» que en las otras Capas. El color va solo en el hexágono, porque encima no se leería el texto.
- **Título:** la combinación.
- **«Puntaje»:** «78 de 100» y «Más alto es menos hechos y precio más bajo, según el peso que elegiste: hechos 50%, precio 50%.» Los pesos van ahí porque en el celular el control está en otra hoja.
- **«Hechos»:** «Franja 5 de 5» y la frase de esa Franja en la Capa de seguridad.
- **«Precio»:** «Franja 1 de 5», la frase de esa Franja en la de costo, y «US$ 1.208 por m², con casas y departamentos».
- **Al final,** la fuente de los precios y «Cómo se calcula», que abre la misma parte que en la leyenda.
- **Si falta un dato:** el hexágono lleva el rayado y el título dice cuál: «Falta el dato de hechos», «Falta el dato de precio» o «Faltan los dos datos: hechos y precio». Debajo, «Sin los dos datos, este hexágono no entra en el cruce ni lleva puntaje», y no aparece «Puntaje». El que falta dice «Sin franja» y por qué, con las palabras de su Capa; el otro se muestra igual.
- **No residencial:** como en las otras Capas, sin los datos.

### Página de metodología
En `/metodologia`, para leer y no para operar. Explica los tres índices, cada uno en su parte, con el título «Metodología» y un enlace a cada parte al principio. El de habitabilidad va último, porque sale de los otros dos. Se enlaza desde las leyendas y desde los paneles de Celda y de Zona, abre en la misma pestaña y empieza en la parte del índice desde el que se llegó.
- **Encabezado:** una barra verde zaguán con el nombre del producto y «Volver al mapa», que lo deja como estaba: posición, Capa, vista y filtros.
- **Cuerpo:** una sola columna de hasta 68 caracteres sobre Cemento claro, con texto Body, subtítulos Title y sin tarjetas. Las tablas (Gravedades, parámetros, fuentes) usan líneas Junta.
- Las escalas de Franjas y de Gravedad se ven igual que en el panel.
- Los hexágonos con datos insuficientes se explican con la muestra de la leyenda. En la parte de seguridad, los que tienen Hechos adentro van aparte, con su muestra y el mismo nombre: «Hubo hechos, faltan datos para compararlo».
- Los límites tienen su propia sección en cada índice, con el mismo peso que la fórmula, y no van en letra chica.
- **La parte del costo de vivienda dice:** de dónde salen los avisos, y que la cuenta es pública pero los avisos no se publican, así que no se puede repetir desde el origen solo con lo que hay en el repo; qué avisos cuentan y cuáles no; que «Todas» mezcla casas y departamentos, y que donde predominan los departamentos el precio sube también por eso; cómo se arma la mediana y el mínimo de avisos; que son precios pedidos y no de cierre; que la superficie es la que informa el aviso y la ubicación es aproximada; y que con pocos avisos el valor puede cambiar mucho de un mes a otro.
- **La parte de la habitabilidad dice,** con las palabras de la leyenda y del panel:
  - Que cruza los resultados de los otros dos índices, con un enlace a la parte de cada uno, y de cuándo son los datos. El precio es el de todas las viviendas.
  - Cómo se arman los niveles: los tercios de cada Capa entera, para que sigan el orden de la Franja, aunque los cortes no coinciden. Una tabla muestra de qué valor a qué valor va cada nivel, y sigue la misma tabla de 3×3 de la leyenda, sobre Cemento claro y con texto Tinta.
  - Cómo se calcula el puntaje, con un ejemplo inventado que lo repite con tres pesos, y que el peso cambia el puntaje y el orden de «Hexágonos con más puntaje», y no los colores.
  - Qué hexágonos quedan afuera, cuántos y por qué.
  - Sus límites: es relativo a Gran Santa Fe, hereda los de los dos índices, no tiene en cuenta el transporte, los servicios ni las escuelas, un mismo puntaje puede salir de datos muy distintos, y el peso es una preferencia.
  - Los valores salen de las dos Capas exportadas, así que si no carga cualquiera de las dos, faltan todos. Si ningún hexágono tiene los dos datos, los nueve colores se explican igual.
- Si una Capa no carga, el texto se lee igual, cada valor de su parte dice «sin dato» y un aviso al principio de esa parte explica por qué.

### Filtros
Van en el bloque «Hechos en el mapa», así que se ven solo con Seguridad elegida. Cambian los marcadores, la lista y el panel de Barrio, nunca la Capa.
- **Período:** 3, 12 o 24 meses, contados hacia atrás desde la fecha de exportación. Debajo dice «El mapa cubre los últimos 24 meses.» Arranca en 12. No hay un período más largo porque la exportación llega hasta ahí: la web baja el archivo entero, y sin límite pesaría más cada día. La cantidad de Hechos siempre dice su período: «64 hechos en Gran Santa Fe, últimos 12 meses».
- **Tipo de delito:** una casilla por grupo, con su baldosa y la cantidad de Hechos del período. Cada grupo se despliega para elegir tipos sueltos; si están marcados solo algunos, la casilla queda en estado intermedio.
- Cada cambio se aplica en el momento, sin botón. Si el mapa queda vacío, se dice por qué: ningún Hecho coincide, o los que coinciden no tienen una ubicación precisa. Se ofrece restablecer los filtros solo si no son los iniciales.
- Al pie: la escala de Gravedad, con sus tres rangos rotulados, y el alcance de los datos («Solo hechos publicados por medios locales y ubicados con precisión. Que un lugar no tenga marcas no quiere decir que no haya pasado nada»). Si hay Hechos sin marcador, sigue el botón «Ver los que no tienen marcador».

### Detalle del Hecho
- Encabezado con el color de la Gravedad, la baldosa, el Tipo de delito y «Gravedad N de 10».
- Título neutro, fecha (con «fecha aproximada» si corresponde) y lugar, con el barrio cuando se conoce. Debajo, la localidad y, en un robo de auto o moto, el vehículo; si ninguna Publicación los dice, «Sin dato».
- «Publicaciones que lo cuentan»: medio, fecha y enlace, al mismo tamaño que el resto del texto. Abren en otra pestaña.
- Se cierra con el botón, con Escape o tocando el mapa; con la Capa prendida, ese toque abre además la Celda que esté ahí.

### Mapa base
Agua, parques, calles, nombres de calles y barrios. Sin comercios, sin edificios y sin relieve. Las calles son más claras que el suelo; los rótulos, Tinta media (los barrios, desde que abre el mapa, y corridos si una marca los taparía), y los del agua, un tono azulado (#4a6268). Con cualquier Capa a la vista, los rótulos de calles y barrios pasan a Tinta con un borde Cemento claro de 1,7px: en Tinta media se pierden sobre las Franjas oscuras.

### Atribución
- **En el escritorio,** el texto completo, siempre a la vista en la esquina de abajo a la derecha del mapa.
- **En el celular y la tableta,** una sola línea debajo del mapa, igual en todas las Capas: «© OpenStreetMap · OpenMapTiles · Fuentes». Los dos primeros enlazan a sus páginas y se ven siempre. «Fuentes» abre una hoja con el texto completo, el mismo del escritorio, en Body. La línea mide 44px de alto, para que cada control se pueda tocar, y el foco va por dentro, porque por fuera lo cortaría el borde de la pantalla. Nunca se pliega detrás de un ícono. Lo decidió el mantenedor el 31/12/2026 (#102): el texto completo ocupaba entre cuatro y siete renglones y le sacaba lugar al mapa.

**El texto completo**
- **Siempre:** OpenStreetMap (ODbL), OpenMapTiles, OpenFreeMap, MapLibre, la fuente del polígono del núcleo y las que liste la Capa exportada, como la del censo.
- **Con Seguridad,** además, Georef (CC-BY 4.0).
- **Con Costo de vivienda,** primero, «Precios: avisos publicados en un buscador inmobiliario, diciembre de 2026». No lleva enlace.
- **Con Habitabilidad,** los de las dos: los precios, Georef, que ubicó los Hechos del índice, y las fuentes de ambas Capas, sin repetir.

### Estados
Foco visible de 3px en todo control. Con el teclado se recorren solo las marcas a la vista: las que quedan fuera del mapa o tapadas por el detalle, los créditos, un aviso o los botones de zoom vuelven al recorrido cuando se las ve. Si la marca con el foco deja de verse, el foco pasa al mapa. Si un botón desaparece al usarlo, el foco pasa a la cantidad de Hechos o, en la lista, al primer Hecho agregado. La casilla parcial lleva un guion y la vacía solo el borde. Mientras carga, el mapa ya se puede mover. Si fallan los datos, un aviso en el panel (en la barra, en el celular) con un botón para reintentar, y sin cantidades: un 0 diría que no pasó nada. Si falla el mapa de fondo, los Hechos se siguen viendo, y el aviso lo dice solo si se cargaron. Si el navegador no puede mostrar mapas, se ofrece la lista.

Las dos Capas y los Hechos cargan y fallan por separado, y cada aviso se ve solo con la Capa a la que corresponde. Mientras carga la de seguridad, su bloque dice «Cargando el índice…». Si falla, dice «No pudimos cargar el índice.» con un botón para reintentar y el enlace «Cómo se calcula el índice», sin leyenda ni selector, y agrega «Los hechos se siguen viendo.» solo si se cargaron. En el celular, el mismo aviso va sobre el mapa.

Si la Capa de seguridad y los Hechos no son de la misma exportación, la Capa se sigue viendo y su bloque dice «El índice no se actualizó junto con los hechos: se calculó el 23/12/2026.», con la fecha de la Capa. Es la del cálculo, no la de los datos. En el celular, el mismo aviso va también sobre el mapa. Con la Capa apagada no aparece.

**Con Costo de vivienda:** la primera carga no se anuncia, porque el selector de Capa aparece recién cuando se sabe que hay precios. Si falla, «No pudimos cargar los precios.» con un botón para reintentar y el enlace «Cómo se calcula», sin leyenda ni controles; en el celular, el mismo aviso va sobre el mapa. Al reintentar, el resumen y el panel dicen «Cargando los precios…» mientras carga, y el foco pasa al resumen. Si ningún hexágono de un tipo llega al mínimo, la leyenda no muestra colores y un aviso dice «No hay suficientes avisos de departamentos para comparar.» Los precios no se comparan con la fecha de los Hechos: se actualizan una vez por mes, y su mes está siempre a la vista.

**Con Habitabilidad** hacen falta las dos Capas. Mientras falta alguna, «Cargando los hechos y los precios…». Si falla cualquiera, «No pudimos cargar los datos de hechos y precios.» con un botón que vuelve a pedir solo lo que falló, sin leyenda; en el celular, el mismo aviso va sobre el mapa. La Celda elegida espera sin panel. Si ningún hexágono tiene los dos datos, la leyenda no muestra colores y un aviso dice «Ningún hexágono tiene los dos datos para cruzar.»

### Movimiento
Solo para mostrar de dónde sale algo: el detalle y los paneles entran en 180ms y la baldosa elegida crece en 120ms. La Capa se elige, se prende, se apaga y cambia de vista o de tipo sin transición. Con `prefers-reduced-motion`, sin animación.

### Acceso sin mapa
Un enlace que aparece con el teclado, «Ver los hechos como lista», abre los mismos Hechos filtrados en una lista, que también dice cuántos faltan por no tener una ubicación precisa. Sin eso, el mapa no se puede usar con lector de pantalla.

Con Seguridad, la lista tiene dos vistas, «Hechos» e «Índice». **«Índice»** tiene un encabezado por Franja, de la 1 a la 5, con su frase, y debajo sus hexágonos por suma ponderada, de mayor a menor. Cada uno se nombra por su «Cerca de…», dice su suma y cuántos Hechos cuentan, y abre su panel. Al final, los de «Hubo hechos, faltan datos para compararlo», con cuántos hay adentro y cuántos cerca; los demás de datos insuficientes que tienen Hechos cerca; y cuántos más no tienen Franja y por qué.

**Con Costo de vivienda,** el enlace dice «Ver los precios como lista» y abre una sola vista: el selector de tipo de vivienda arriba y un encabezado por Franja, de la 1 a la 5, con su frase. Debajo, sus hexágonos del precio más alto al más bajo, cada uno con su «Cerca de…», su precio y cuántos avisos cuentan. Al final, cuántos no tienen precio y por qué, y la fuente, sin enlace.

**Con Habitabilidad,** el enlace dice «Ver hechos y precios como lista» y abre una sola vista: un encabezado por combinación, en el orden de la leyenda, de izquierda a derecha y de arriba abajo, con su color y sus palabras. Debajo, sus hexágonos del precio más bajo al más alto, cada uno con su «Cerca de…», su puntaje, su Franja en cada índice y su precio, y abre su panel. El orden es el de la leyenda y no un puesto. Arriba dice con qué pesos se calculó el puntaje. Los de más puntaje no se repiten acá: su lista está en el panel, o en la hoja del celular, y se usa sin el mapa. Al final, cuántos no entran en el cruce y por qué, y la fuente de los precios.

**Con teclado, en el mapa:** las flechas lo mueven. Mientras el foco está en el mapa y la Capa está prendida, una cruz marca el centro de su parte libre, y Enter abre la Celda o la Zona que está ahí. Al abrirse un panel, el foco va a su título; Escape lo cierra y el foco vuelve a donde estaba.

## Do's and Don'ts

### Do:
- **Do** usar la misma baldosa en el mapa, en los filtros y en el detalle.
- **Do** decir qué falta: hechos sin ubicación precisa, fechas aproximadas, lugares sin publicaciones, Celdas con datos insuficientes.
- **Do** decir que los precios salen de «avisos publicados en un buscador inmobiliario», sin nombrarlo, en los créditos, en la leyenda, en los paneles, en la lista y en la metodología.
- **Do** usar los términos de `GLOSSARY.md`.

### Don't:
- **Don't** usar pines de mapa, tarjetas con foto ni botones de «contactar»: es el vocabulario del portal inmobiliario. Tampoco se muestran avisos ni un marcador por cada uno.
- **Don't** darle un color propio a un tipo de delito ni usar verde o azul en un marcador.
- **Don't** usar mapas de calor, rojos brillantes, sirenas ni cintas: alarman y sugieren una densidad que los datos no prueban. La Capa no es un mapa de calor: tiene bordes, pasos con nombre (cinco por índice, tres por dato en el cruce), y dice dónde faltan datos.
- **Don't** calificar lugares con palabras como «peligroso» o «seguro», tampoco comparando («más segura»). «Índice de seguridad» es el nombre de la Capa, no un adjetivo para un lugar. Lo mismo con «caro» y «barato»: el precio es más alto o más bajo.
- **Don't** pintar una Celda sin Franja, o sin uno de los dos datos en el cruce, con un color de la escala, ni dejar que parezca la mejor del mapa.
- **Don't** repetir baldosas como fondo o adorno.

## Decisiones técnicas

### Teselas: OpenFreeMap
Es gratis, sin clave, sin registro y sin límite de pedidos, y permite uso comercial. Encaja con un sitio estático de costo casi cero (ADR 0003). Permite un estilo propio, que se guarda en el repo.

- **Protomaps, descartado por ahora:** su API pide clave y es gratis solo para uso no comercial. Alojar un extracto propio da más control, pero exige un hosting con pedidos por rango y regenerar el archivo a mano.
- **Riesgo asumido:** OpenFreeMap no garantiza disponibilidad y puede cerrar sin aviso. Usa el esquema OpenMapTiles sin cambios, así que el estilo sirve con cualquier otro proveedor de ese esquema. Pasar a Protomaps obligaría a reescribir las capas.

### Componentes: HTML nativo y Tailwind, sin librería
Esta UI necesita casillas, opciones, un desplegable, una hoja y un panel. El navegador los resuelve con `input`, `button` y `dialog`, accesibles y sin dependencias.

- **shadcn, descartado:** trae su propia estética y habría que deshacerla para llegar a la baldosa.
- **Radix Primitives, reservado:** se suma cuando aparezca algo que el HTML nativo no resuelva bien, como un buscador de barrios con autocompletado.
