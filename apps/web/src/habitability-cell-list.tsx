import { bandCount } from "@habitat/shared";
import { useMemo } from "react";
import { CellRow, Group, UNNAMED_CELL } from "./cell-rows.tsx";
import { CrossSources } from "./cross-sources.tsx";
import { type Crossed, crossColor, crossPhrase, listCross, noCrossMessage } from "./habitability.ts";
import { formatPrice } from "./housing-cost-layer.ts";
import { countCells, formatNumber } from "./text.ts";

type Props = {
  crossed: Crossed;
  /** "Cerca de…", when the Incidents tell it. */
  nameOf: (h3: string) => string | null;
  /** What the visitor reads while what names the Cells is not loaded. */
  namesStatus: string | undefined;
  onSelect: (h3: string) => void;
};

/** The habitability Layer without the map: its Cells by combination, each one a way into its panel. */
export function HabitabilityCellList({ crossed, nameOf, namesStatus, onSelect }: Props) {
  const { groups, ...out } = useMemo(() => listCross(crossed), [crossed]);
  const { security, housing } = crossed;
  const [securityBands, priceBands] = [bandCount(security.parameters.bandScale), bandCount(housing.parameters.bandScale)];
  const noCross = noCrossMessage(crossed);

  return (
    <>
      <p className="mb-6 text-ink-soft">
        Hexágonos de Gran Santa Fe con los dos datos, según sus hechos y su precio. Las combinaciones van en el orden de la leyenda del mapa y, dentro de
        cada una, del precio más bajo al más alto: no es un puesto.
      </p>
      {namesStatus && <p className="mb-6">{namesStatus} Hasta que carguen, los hexágonos no dicen cerca de qué están.</p>}
      {noCross ? (
        <p className="mb-6">{noCross}</p>
      ) : (
        groups.map(({ combination, cells }) => (
          <Group key={crossPhrase(combination)} title={crossPhrase(combination)} color={crossColor(combination)}>
            {cells.length > 0 ? (
              <ul>
                {cells.map(({ h3, securityBand, price }) => (
                  <CellRow
                    key={h3}
                    name={nameOf(h3) ?? (namesStatus ? "Hexágono" : UNNAMED_CELL)}
                    facts={`Seguridad: Franja ${securityBand} de ${securityBands}. Costo: Franja ${price.band} de ${priceBands}, ${formatPrice(price.medianUsdPerM2)} por m².`}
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
