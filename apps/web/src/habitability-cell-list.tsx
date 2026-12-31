import { bandCount } from "@habitat/shared";
import { useMemo } from "react";
import { cellName, type CellNames, CellRow, Group, unnamedText } from "./cell-rows.tsx";
import { CrossSources } from "./cross-sources.tsx";
import { type Crossed, crossColor, crossPhrase, listCross, noCrossMessage, type PriceWeight, scoreText, weightsOf } from "./habitability.ts";
import { formatPrice } from "./housing-cost-layer.ts";
import { countCells, formatNumber } from "./text.ts";

type Props = PriceWeight & CellNames & {
  crossed: Crossed;
  onSelect: (h3: string) => void;
};

/** The habitability Layer without the map: its Cells by combination, each one a way into its panel. */
export function HabitabilityCellList({ crossed, priceWeight, nameOf, namesStatus, onSelect }: Props) {
  const { groups, ...out } = useMemo(() => listCross(crossed, priceWeight), [crossed, priceWeight]);
  const { security, housing } = crossed;
  const [securityBands, priceBands] = [bandCount(security.parameters.bandScale), bandCount(housing.parameters.bandScale)];
  const noCross = noCrossMessage(crossed);
  const weights = weightsOf(priceWeight);

  return (
    <>
      <p className="mb-6 text-ink-soft">
        Hexágonos de Gran Santa Fe con los dos datos, según sus hechos y su precio. Las combinaciones van en el orden de la leyenda del mapa y, dentro de
        cada una, del precio más bajo al más alto: no es un puesto. El puntaje es con el peso elegido: hechos {weights.incidents}, precio {weights.price}.
      </p>
      {namesStatus && <p className="mb-6">{unnamedText(namesStatus)}</p>}
      {noCross ? (
        <p className="mb-6">{noCross}</p>
      ) : (
        groups.map(({ combination, cells }) => (
          <Group key={crossPhrase(combination)} title={crossPhrase(combination)} color={crossColor(combination)}>
            {cells.length > 0 ? (
              <ul>
                {cells.map(({ h3, score, securityBand, price }) => (
                  <CellRow
                    key={h3}
                    name={cellName(nameOf(h3), namesStatus)}
                    facts={`Puntaje: ${scoreText(score)}. Seguridad: Franja ${securityBand} de ${securityBands}. Costo: Franja ${price.band} de ${priceBands}, ${formatPrice(price.medianUsdPerM2)} por m².`}
                    onOpen={() => onSelect(h3)}
                  />
                ))}
              </ul>
            ) : (
              <p className="border-t border-joint py-2">Ningún hexágono.</p>
            )}
          </Group>
        ))
      )}
      <LeftOutText {...out} />
      <p>
        <CrossSources housing={housing} />
      </p>
    </>
  );
}

const reasonList = new Intl.ListFormat("es", { type: "conjunction" });

type LeftOut = Omit<ReturnType<typeof listCross>, "groups">;

/** How many Cells are not crossed, and why. */
function LeftOutText({ withoutIncidents, withoutPrice, withoutBoth, nonResidential }: LeftOut) {
  const reasons: [count: number, why: string][] = [
    [withoutIncidents, "falta el dato de hechos"],
    [withoutPrice, "falta el dato de precio"],
    [withoutBoth, "faltan los dos datos"],
    [nonResidential, "casi no hay viviendas"],
  ];
  const total = reasons.reduce((sum, [count]) => sum + count, 0);
  if (total === 0) return null;
  const texts = reasons.flatMap(([count, why]) => (count > 0 ? [`${formatNumber(count)} porque ${why}`] : []));
  return (
    <p className="mb-4 tabular-nums">
      {countCells(total)} no {total === 1 ? "entra" : "entran"} en el cruce: {reasonList.format(texts)}.
    </p>
  );
}
