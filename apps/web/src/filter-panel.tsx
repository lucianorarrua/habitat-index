import { CRIME_TYPES, type CrimeType, dayOf, EXPORT_WINDOW_MONTHS, type ExportedIncident } from "@habitat/shared";
import { useId, useMemo, useState } from "react";
import { BlockToggle } from "./block-toggle.tsx";
import { BAND_STYLE, CRIME_GROUPS, type CrimeGroup, SEVERITY_BANDS } from "./crime-groups.ts";
import { formatDay } from "./dates.ts";
import { type Filters, PERIODS, withTypes } from "./filters.ts";
import { ChevronIcon } from "./icons.tsx";
import { formatNumber, withoutPlaceText } from "./text.ts";
import { GroupTile } from "./tile.tsx";

type Props = {
  /** Whether the Incidents have their marks on the map. The filters stay without them: the list and the neighborhoods follow them too. */
  showsMarks: boolean;
  onShowsMarksChange: (showsMarks: boolean) => void;
  filters: Filters;
  onChange: (filters: Filters) => void;
  /** The mappable Incidents of the chosen period, whatever their type: what each group's count is taken from. */
  incidents: ExportedIncident[];
  /** Whether the export has any Incident of the group "Otros", in the period or not, on the map or not: it filters them all. */
  hasOther: boolean;
  /** When the data was exported. Without data there are no counts: a 0 would say that nothing happened. */
  generatedAt: string | undefined;
  /** How many Incidents pass the filters but have no precise place, so the map cannot show them. */
  withoutPlace: number;
  /** Opens the list of neighborhoods, where the ones without a mark are. */
  onOpenWithoutPlace: () => void;
};

/** The second block of the panel: the marks, their filters (period and crime types) and how to read them. Every change applies at once. */
export function FilterPanel({ showsMarks, onShowsMarksChange, filters, onChange, incidents, hasOther, generatedAt, withoutPlace, onOpenWithoutPlace }: Props) {
  const hasData = generatedAt !== undefined;
  const periodName = useId();
  const counts = useMemo(() => {
    const byType = new Map<CrimeType, number>();
    for (const { crimeType } of incidents) byType.set(crimeType, (byType.get(crimeType) ?? 0) + 1);
    return byType;
  }, [incidents]);
  const countOf = (types: readonly CrimeType[]) => types.reduce((total, type) => total + (counts.get(type) ?? 0), 0);

  return (
    <section aria-label="Hechos en el mapa" className="flex flex-1 flex-col gap-6 border-t border-shell-muted/30 pt-4">
      <div className="-mb-3">
        <BlockToggle label="Hechos en el mapa" checked={showsMarks} onChange={onShowsMarksChange} />
      </div>
      <fieldset>
        <legend className="mb-2 text-label font-semibold">Período</legend>
        <div className="flex rounded-control bg-shell-deep p-[3px]">
          {PERIODS.map((period) => (
            <label
              key={period}
              className="grid h-11 flex-1 place-items-center rounded-[4px] text-shell-muted hover:text-surface has-checked:bg-surface has-checked:font-semibold has-checked:text-shell has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-surface"
            >
              <input
                type="radio"
                className="sr-only"
                name={periodName}
                checked={filters.period === period}
                onChange={() => onChange({ ...filters, period })}
              />
              {period} meses
            </label>
          ))}
        </div>
        {hasData && (
          <p className="mt-2 text-label text-shell-muted tabular-nums">
            Datos al {formatDay(dayOf(generatedAt))}. El mapa cubre los últimos {EXPORT_WINDOW_MONTHS} meses.
          </p>
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-label font-semibold">Tipo de delito</legend>
        <ul>
          {CRIME_GROUPS.filter(({ id }) => id !== "other" || hasOther).map((group) => (
            <GroupFilter key={group.id} group={group} filters={filters} onChange={onChange} countOf={countOf} hasData={hasData} />
          ))}
        </ul>
      </fieldset>

      <div className="mt-auto">
        <h2 className="mb-2 text-label font-semibold">Gravedad</h2>
        <ul className="flex text-center tabular-nums">
          {SEVERITY_BANDS.map(({ id, label }) => (
            <li key={id} className={`flex-1 py-1.5 ${BAND_STYLE[id]}`}>
              {label}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-label text-shell-muted">
          Solo hechos publicados por medios locales y ubicados con precisión. {withoutPlaceText(withoutPlace, "en el mapa")} Que un lugar no
          tenga marcas no quiere decir que no haya pasado nada.
        </p>
        {withoutPlace > 0 && (
          <button
            type="button"
            data-opens-neighborhoods
            className="mt-3 min-h-11 w-full rounded-control border border-shell-muted px-4 font-semibold hover:bg-shell-deep"
            onClick={onOpenWithoutPlace}
          >
            Ver los que no tienen marcador
          </button>
        )}
      </div>
    </section>
  );
}

type GroupProps = Pick<Props, "filters" | "onChange"> & { group: CrimeGroup; hasData: boolean; countOf: (types: readonly CrimeType[]) => number };

function GroupFilter({ group, filters, onChange, countOf, hasData }: GroupProps) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const types: readonly CrimeType[] = group.types;
  const chosen = types.filter((type) => filters.types.has(type)).length;

  return (
    <li>
      <div className="flex items-center">
        <label className="flex min-h-12 flex-1 items-center gap-3">
          <input
            type="checkbox"
            className="size-[18px] shrink-0"
            checked={chosen === types.length}
            ref={(input) => {
              if (input) input.indeterminate = chosen > 0 && chosen < types.length;
            }}
            onChange={() => onChange(withTypes(filters, types, chosen < types.length))}
          />
          <GroupTile group={group.id} size={34} />
          <span className="flex-1 font-medium">{group.label}</span>
          <span className="text-shell-muted tabular-nums">{hasData && formatNumber(countOf(types))}</span>
        </label>
        {types.length > 1 ? (
          <button
            type="button"
            className="-mr-3 grid size-11 shrink-0 place-items-center rounded-control text-shell-muted hover:text-surface"
            aria-expanded={open}
            aria-controls={listId}
            aria-label={`Tipos de ${group.label.toLowerCase()}`}
            onClick={() => setOpen(!open)}
          >
            <ChevronIcon className={open ? "rotate-180" : ""} />
          </button>
        ) : (
          <span className="-mr-3 w-11 shrink-0" />
        )}
      </div>
      {types.length > 1 && (
        <ul id={listId} hidden={!open} className="mb-2 pl-[30px]">
          {types.map((type) => (
            <li key={type}>
              <label className="flex min-h-11 items-center gap-3 pr-8">
                <input
                  type="checkbox"
                  className="size-[18px] shrink-0"
                  checked={filters.types.has(type)}
                  onChange={(event) => onChange(withTypes(filters, [type], event.target.checked))}
                />
                <span className="flex-1">{CRIME_TYPES[type].label}</span>
                <span className="text-shell-muted tabular-nums">{hasData && formatNumber(countOf([type]))}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
