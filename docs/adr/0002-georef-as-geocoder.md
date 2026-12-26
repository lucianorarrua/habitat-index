# Georef como geocodificador principal; Google descartado

Las ubicaciones de los **Hechos** se geocodifican con la API Georef (datos.gob.ar). Si Georef no resuelve una dirección, se reintenta con OpenStreetMap (Nominatim o Photon) usando una consulta estructurada. Google Geocoding queda descartado por sus términos de servicio, no por calidad. Esos términos (Service Specific Terms §6.2–6.3 y §3.2.3) prohíben guardar las coordenadas más de 30 días, mostrarlas sobre un mapa que no sea de Google y usarlas para análisis de punto en polígono. Las tres cosas son el núcleo de este producto.

## Considered Options

- **Mapbox con geocodificación permanente**: es pago por consulta, y sus términos limitan la visualización a mapas de Mapbox.
- **Solo OpenStreetMap**: en pruebas con texto libre ubicó direcciones de Santa Fe en otras ciudades. Sirve como respaldo, no como fuente principal.

## Consequences

- A Georef hay que pasarle la localidad que extrajo el LLM; si no, confunde calles homónimas de Santa Fe y Santo Tomé. También la provincia: sin ella, ubica "calle Sarmiento" de Santo Tomé en Santo Tomé, Corrientes.
- Con la provincia fija, una calle de otra provincia ("Colón 500", Córdoba) no aparece, y el **Hecho** quedaría pendiente en vez de descartarse por estar fuera del núcleo. Por eso, si Georef no la encuentra, se la busca sin la provincia, pero solo cuando todo indica que la localidad es de otra: ningún asentamiento de Santa Fe tiene un nombre parecido, y afuera hay exactamente una localidad con ese nombre exacto que además se lo da a su departamento o a su provincia (Córdoba, Paraná, La Plata). No alcanza con que falte en Santa Fe, porque Georef no lista los distritos de la ciudad: "Alto Verde" solo figura en Mendoza y Tucumán, y un **Hecho** de ahí se descartaría sin que nadie lo revise. Ante la duda queda pendiente, y un error en esa consulta cuenta como una caída de Georef. La Ciudad de Buenos Aires se busca por su nombre oficial, el único que Georef conoce.
- Lo que incluye cada ciudad del núcleo (`cities`, en `apps/pipeline/src/urban-areas`) nunca se busca en otra provincia: "Coronel Dorrego" es un barrio de Santa Fe, aunque también sea una ciudad de Buenos Aires. Queda un límite aceptado: un barrio que falte en esa lista, extraído como localidad y con el mismo nombre exacto que una cabecera única de otra provincia, se descarta sin revisión si la calle existe allá.
- Si nada ubica un **Hecho**, se busca en Georef la localidad que nombra (provincia, localidad o, solo dentro de Santa Fe, paraje), con nombre exacto. Eso alcanza para descartarlo si queda fuera del núcleo, y nunca lo ubica. Ante la duda (no nombra ninguna, nombra una que también es un barrio del núcleo, la nombra como barrio, dice que queda en una ciudad del núcleo, como "Villa Adelina, Santo Tomé", o Georef no la conoce) queda pendiente.
- Una lista corta de lugares del núcleo, con su punto verificado, cubre los que Georef y Photon no conocen o ubican en otro lado (`docs/gran-santa-fe-urban-area.md`). Un lugar de la lista vale como barrio: dice dónde queda, no en qué puerta ocurrió el **Hecho**.
- Cada **Hecho** registra qué geocodificador lo resolvió y con qué **Precisión de ubicación**.
- Los datos de Georef se publican bajo CC-BY 4.0 y los de OpenStreetMap bajo ODbL, así que hay que darles atribución en la app.
- El respaldo es Photon, consultado por su endpoint estructurado (`/structured`) y siempre con la provincia: sin ella, ubica "Recreo" en Catamarca. Un resultado en otra localidad que la pedida no cuenta, porque Photon devuelve el homónimo más parecido que encuentre en cualquier lado.
