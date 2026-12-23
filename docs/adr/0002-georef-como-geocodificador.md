# Georef como geocodificador principal; Google descartado

Las ubicaciones de los **Hechos** se geocodifican con la API Georef (datos.gob.ar). Si Georef no resuelve una dirección, se reintenta con OpenStreetMap (Nominatim o Photon) usando una consulta estructurada. Google Geocoding queda descartado por sus términos de servicio, no por calidad. Esos términos (Service Specific Terms §6.2–6.3 y §3.2.3) prohíben guardar las coordenadas más de 30 días, mostrarlas sobre un mapa que no sea de Google y usarlas para análisis de punto en polígono. Las tres cosas son el núcleo de este producto.

## Considered Options

- **Mapbox con geocodificación permanente**: es pago por consulta, y sus términos limitan la visualización a mapas de Mapbox.
- **Solo OpenStreetMap**: en pruebas con texto libre ubicó direcciones de Santa Fe en otras ciudades. Sirve como respaldo, no como fuente principal.

## Consequences

- A Georef hay que pasarle la localidad que extrajo el LLM; si no, confunde calles homónimas de Santa Fe y Santo Tomé. También la provincia: sin ella, ubica "calle Sarmiento" de Santo Tomé en Santo Tomé, Corrientes.
- Cada **Hecho** registra qué geocodificador lo resolvió y con qué **Precisión de ubicación**.
- Los datos de Georef se publican bajo CC-BY 4.0 y los de OpenStreetMap bajo ODbL, así que hay que darles atribución en la app.
- El respaldo es Photon, consultado por su endpoint estructurado (`/structured`) y siempre con la provincia: sin ella, ubica "Recreo" en Catamarca. Un resultado en otra localidad que la pedida no cuenta, porque Photon devuelve el homónimo más parecido que encuentre en cualquier lado.
