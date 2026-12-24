# Los modelos de cada etapa se eligen en los puntos de arranque

`src/composition.ts` sigue siendo el único lugar que inyecta adaptadores en los casos de uso, pero no decide qué modelo usa cada etapa (filtro, clasificador, extractor y el juez de duplicados): recibe las etapas ya armadas. Las eligen los puntos de arranque, que así son un segundo lugar de composición al lado de `composition.ts`: `src/main.ts` las lee del entorno (`LLM_FILTER`, `LLM_CLASSIFIER`, `LLM_EXTRACTOR`, `LLM_DEDUPLICATOR`, con `llmStagesFromEnv`) y `src/evaluate.ts` de sus argumentos, sin pasar por casos de uso.

El motivo es que la elección depende de quién corre las etapas, y eso solo lo sabe el punto de arranque. La evaluación compara varios modelos por etapa en una misma corrida, así que no puede leer un único modelo del entorno. Y no todo modelo sirve en todos lados: el `worker` (y `scan`, que procesa los jobs que genera) rechaza los lotes de Message Batches, que pueden tardar hasta 24 h cuando un job de `pg-boss` vence en minutos y se reintenta pagando el lote otra vez, rechaza `claude-code`, que consumiría en segundo plano la suscripción de Claude de quien lo corre, y rechaza los adaptadores sin precio publicado, cuyo gasto el presupuesto no puede medir; el comando `assess` y la evaluación sí los aceptan. La carga histórica (`backfill`) acepta lotes, pero no adaptadores sin precio publicado: su presupuesto único no se puede superar. La excepción son las llamadas de `claude-code`: las cubre la suscripción y se registran con costo 0, así que ese presupuesto no las limita. Además exige elegir a mano el clasificador y el extractor (`LLM_CLASSIFIER` y `LLM_EXTRACTOR`), que se llevan casi todo ese gasto, y no arranca con sus valores por defecto; el filtro y el juez de duplicados sí los tienen. Recibir las etapas armadas deja a `composition.ts` igual para todos los usos y permite a los tests inyectar etapas falsas.

## Considered Options

- **Elegir los modelos dentro de `composition.ts`**, leyendo el entorno ahí: obliga a la evaluación a armar el pipeline entero (base y colas incluidas) para probar un modelo, y a `composition.ts` a saber qué comando lo llamó para aplicar las restricciones de los jobs.

## Consequences

- Cambiar de modelo es cambiar el entorno (`.env.local`), sin tocar código.
- Las restricciones de cada forma de correr las etapas viven en `llmStagesFromEnv` y se aplican al arrancar, antes de que se pague ninguna llamada.
- Un punto de arranque nuevo que use las etapas tiene que elegirlas él mismo.
