import { habitabilityScore, LEVELS } from "@habitat/shared";
import type { ReactNode } from "react";
import { CrossTable } from "./cross-table.tsx";
import { HATCHED_SAMPLE } from "./ground.ts";
import { CROSS_LOAD_ERROR_MESSAGE, type Crossed, type CrossedCell, DEFAULT_PRICE_WEIGHT, INCIDENT_LEVELS, PRICE_LEVELS, weightsOf } from "./habitability.ts";
import { DWELLINGS_TEXT } from "./housing-cost-layer.ts";
import { crossValues } from "./methodology.ts";
import { HOUSING_PART, SECURITY_PART } from "./methodology-link.tsx";
import { Limit, MissingValues, missingText, Section, Subheading, Table, TableCell, Unbanded } from "./methodology-parts.tsx";
import type { Load } from "./use-export.ts";

export const HABITABILITY_TITLE = "Cómo se calcula el Índice de habitabilidad";

/** The part of the methodology page about the crossing of the two Layers. It reads the same without them: only its values are missing. */
export function HabitabilityMethodology({ load, onRetry }: { load: Load<Crossed>; onRetry: () => void }) {
  const values = load.status === "ready" ? crossValues(load.data) : undefined;
  const missing = missingText(load);
  const initial = weightsOf(DEFAULT_PRICE_WEIGHT);

  return (
    <>
      <MissingValues message={load.status === "failed" ? CROSS_LOAD_ERROR_MESSAGE : undefined} onRetry={onRetry} />
      <p>
        El <strong>Índice de habitabilidad</strong> cruza en cada hexágono dos datos: los hechos publicados y el precio pedido de venta. En el mapa
        es «Habitabilidad», que es solo el nombre: describe los dos datos y no aconseja dónde vivir.
      </p>
      <p>
        No agrega datos nuevos. Usa los resultados de otros dos índices, cada uno con su explicación:{" "}
        <OtherPart id={SECURITY_PART}>Índice de seguridad</OtherPart> e <OtherPart id={HOUSING_PART}>Índice de costo de vivienda</OtherPart>.
      </p>

      <Section title="Los dos datos que cruza">
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>
            <strong>Hechos:</strong> la Suma ponderada del Índice de seguridad, donde cuentan también la gravedad y la antigüedad.
          </li>
          <li>
            <strong>Precio:</strong> la mediana del precio pedido de venta por m² cubierto, siempre con {DWELLINGS_TEXT.all} juntos.
          </li>
        </ul>
        <p>
          Hoy se cruzan los hechos de los últimos {values?.cutoff ?? missing} y los avisos activos en {values?.month ?? missing}.
        </p>
      </Section>

      <Section title="Los tres niveles y los nueve colores">
        <p>
          Para cada dato, los hexágonos que lo tienen se ordenan del valor más bajo al más alto y se dividen en tres partes con la misma cantidad, o
          casi. Cada tercio es un <strong>Nivel</strong>. Dos hexágonos con el mismo valor comparten siempre el suyo.
        </p>
        <Table caption="De qué valor a qué valor va cada nivel" head={["Hechos (Suma ponderada)", "Precio (dólares por m²)"]}>
          {LEVELS.map((level) => (
            <tr key={level}>
              <TableCell>
                <LevelRange name={INCIDENT_LEVELS[level]} range={values?.incidentLevels[level] ?? missing} />
              </TableCell>
              <td className="py-2 text-right align-top">
                <LevelRange name={PRICE_LEVELS[level]} range={values?.priceLevels[level] ?? missing} />
              </td>
            </tr>
          ))}
        </Table>
        <p>
          Los tercios se arman con todos los hexágonos que tienen ese dato, aunque les falte el otro. El nivel sigue el orden de la Franja: si un
          hexágono está en una Franja con más hechos que otro, o con un precio más alto, su nivel es igual o más alto. Pero son dos divisiones
          distintas, y una misma Franja puede quedar repartida entre dos niveles.
        </p>
        <p>
          Tres niveles de hechos por tres de precio dan nueve combinaciones, cada una con su color. Unas aparecen más que otras, porque los hechos y el
          precio no se reparten igual:
        </p>
        <div className="text-label">
          <CrossTable textColor="text-ink" />
        </div>
      </Section>

      <Section title="El puntaje">
        <p>
          El <strong>Puntaje</strong> resume los dos datos en un número de 0 a 100. Más alto es menos hechos y precio más bajo, según el peso elegido.
          Se calcula en dos pasos:
        </p>
        <ol className="flex list-decimal flex-col gap-2 pl-5">
          <li>
            <strong>Cada dato da de 0 a 100 puntos.</strong> Se cuenta cuántos, de cada 100 hexágonos con ese dato, tienen un valor más alto que este.
            Esa cantidad son los puntos: con menos hechos o un precio más bajo, da más. Cada hexágono con el mismo valor, también este, cuenta como
            medio.
          </li>
          <li>
            <strong>Se promedian los puntos,</strong> cada uno con su peso. Los dos pesos suman siempre 100%. El resultado se muestra redondeado.
          </li>
        </ol>
        <Example />
      </Section>

      <Section title="El peso cambia el puntaje, no los colores">
        <p>
          Con «Qué pesa más» se elige cuánto cuenta cada dato. Al entrar, los hechos pesan {initial.incidents} y el precio {initial.price}. Darle más
          peso a uno acerca el puntaje a los puntos de ese dato.
        </p>
        <p>
          También cambia el orden de «Hexágonos con más puntaje», la lista de los diez que tienen el puntaje más alto con el peso elegido.
        </p>
        <p>
          Los colores del mapa salen de los niveles, que no llevan peso: quedan igual con cualquier elección. Tampoco cambian los hexágonos que entran
          en el cruce, aunque un dato pese 0%.
        </p>
      </Section>

      <Section title="Los hexágonos que quedan afuera">
        <p>
          Solo se cruzan los que tienen Franja en los dos índices. Con un dato solo no hay qué cruzar, y completar el otro sería inventarlo. Hexágonos
          que hoy tienen los dos datos: {values?.cells.crossed ?? missing}.
        </p>
        <Unbanded title="Falta el dato de hechos o de precio" sample={HATCHED_SAMPLE}>
          No hay suficientes hechos publicados cerca, no hay suficientes avisos, o ninguna de las dos cosas. No llevan color ni puntaje, y su panel dice
          cuál falta. Hoy el de precio falta en {values?.cells.withoutPrice ?? missing}, el de hechos en {values?.cells.withoutIncidents ?? missing} y
          los dos en {values?.cells.withoutBoth ?? missing}.
        </Unbanded>
        <Unbanded title="Casi no hay viviendas">
          Son los no residenciales, que tampoco llevan Franja en los otros dos índices. En el mapa van sin marca. Cuántos hay hoy:{" "}
          {values?.cells.nonResidential ?? missing}.
        </Unbanded>
      </Section>

      <Section title="Los límites de la habitabilidad">
        <Limit title="Compara partes de Gran Santa Fe entre sí.">
          No sirve para comparar con otra ciudad ni con un nivel ideal. El nivel y el puntaje de un hexágono pueden cambiar sin que haya cambiado nada
          ahí, porque cambiaron los demás.
        </Limit>
        <Limit title="Hereda los límites de los dos índices.">
          Solo cuentan los hechos que publicaron los medios, y los precios son los que piden los avisos, no los de cierre. Lo que falta o está mal en
          uno de los dos también pasa al cruce.
        </Limit>
        <Limit title="No tiene en cuenta otros factores.">
          No mira el transporte, los servicios ni las escuelas, ni ninguna otra cosa que importe para vivir en un lugar.
        </Limit>
        <Limit title="Un mismo puntaje puede salir de datos muy distintos.">
          Con pesos iguales, menos hechos y precio más alto puede dar lo mismo que más hechos y precio más bajo. Por eso el panel muestra siempre los
          dos datos.
        </Limit>
        <Limit title="El peso es una preferencia, no un dato.">Con otro peso, el orden entre dos hexágonos puede darse vuelta.</Limit>
      </Section>
    </>
  );
}

const OtherPart = ({ id, children }: { id: string; children: ReactNode }) => (
  <a href={`#${id}`} className="-my-3 inline-block py-3 font-semibold underline hover:decoration-2">
    {children}
  </a>
);

const LevelRange = ({ name, range }: { name: string; range: string }) => (
  <>
    <span className="font-semibold">{name}</span>
    <span className="block">{range}</span>
  </>
);

/** A made-up Cell: of every 100, 20 have fewer or milder Incidents than it, and 60 a lower price. */
const EXAMPLE: CrossedCell = { h3: "", status: "banded", incidents: { percentile: 0.2, level: 1 }, price: { percentile: 0.6, level: 2 } };
const EXAMPLE_PRICE_WEIGHTS = [DEFAULT_PRICE_WEIGHT, 20, 80];

const pointsOf = ({ percentile }: { percentile: number }): number => Math.round(100 * (1 - percentile));

function Example() {
  const points = { incidents: pointsOf(EXAMPLE.incidents), price: pointsOf(EXAMPLE.price) };
  return (
    <>
      <Subheading>Un ejemplo inventado</Subheading>
      <p>
        De cada 100 hexágonos, {points.incidents} tienen más hechos que este, o más graves, y {points.price} tienen un precio más alto. Entonces los
        hechos le dan {points.incidents} puntos y el precio, {points.price}.
      </p>
      <Table caption="El puntaje del ejemplo con tres pesos" head={["Peso", "Cuenta", "Puntaje"]}>
        {EXAMPLE_PRICE_WEIGHTS.map((priceWeight) => {
          const weights = weightsOf(priceWeight);
          const score = Math.round(habitabilityScore(EXAMPLE, priceWeight)!);
          return (
            <tr key={priceWeight}>
              <TableCell>
                {/* On a phone they take two lines, each with its number. */}
                Hechos&nbsp;{weights.incidents}, precio&nbsp;{weights.price}
              </TableCell>
              <TableCell>
                {points.incidents}&nbsp;×&nbsp;{weights.incidents} +&nbsp;{points.price}&nbsp;×&nbsp;{weights.price}
              </TableCell>
              <td className="py-2 text-right align-top font-semibold">{score}</td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
