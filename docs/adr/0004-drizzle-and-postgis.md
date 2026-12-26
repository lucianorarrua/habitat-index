# Drizzle + PostGIS como acceso a datos

La persistencia usa Postgres con PostGIS a través de Drizzle. PostGIS se necesita sobre todo para deduplicar: encontrar candidatos a mismo **Hecho** ("del mismo tipo, a menos de X metros y dentro de ±N días") es una consulta espacial que necesita un índice GIST. También se usa para saber si un punto cae dentro del **Núcleo urbano** o de un **Barrio**. Drizzle trae tipos geométricos nativos y migraciones que los manejan, y deja escribir SQL espacial tipado sin pelear con el ORM.

## Considered Options

- **Prisma**: las columnas geométricas quedan como `Unsupported`, así que toda lectura o escritura de geometría pasa a SQL a mano.
- **Kysely**: da control total, pero el manejo de migraciones y de tipos de la base queda a cargo nuestro.

## Consequences

- El ORM queda encapsulado en los repositorios de `infrastructure/` de cada slice; cambiarlo cuesta un slice a la vez.
