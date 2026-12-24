# MVP sin API: pipeline local que exporta capas estáticas

En el MVP no hay API. El pipeline (ingesta, clasificación, extracción, geocodificación, deduplicación y cálculo de índices) corre localmente y exporta, por **Núcleo urbano**, las **Capas** precalculadas y los **Hechos** visibles a archivos estáticos que el frontend lee directamente. Así el costo fijo es casi cero, el presupuesto se reserva para el LLM (techo de 20 USD por mes, más un presupuesto único de hasta 50 USD para la carga histórica) y no hace falta exponer la base de datos.

## Consequences

- La arquitectura hexagonal por slices (`domain/`, `application/`, `infrastructure/`) se aplica al pipeline. Cuando el proyecto se despliegue y haga falta una API, se suma como una app nueva que sigue el mismo esquema y reutiliza los dominios.
- El mapa muestra el estado de la última exportación, no datos en tiempo real.
