import { CRIME_TYPE_CODES, CRIME_TYPES, type CrimeType } from "@habitat/shared";

/**
 * How the web groups the crime types (see DESIGN.md): each group has one figure a visitor recognises without
 * a legend. It is only a device of the interface; the taxonomy and its severities do not change.
 */
export const CRIME_GROUPS = [
  { id: "homicide", label: "Homicidios", types: ["homicidio"] },
  { id: "firearm", label: "Armas de fuego", types: ["herido_arma_fuego", "balacera_sin_heridos"] },
  { id: "robbery", label: "Robos con violencia", types: ["robo_con_lesiones", "entradera", "robo_con_arma", "robo"] },
  { id: "assault", label: "Agresiones y amenazas", types: ["abuso_sexual", "secuestro", "lesiones", "extorsion", "amenazas"] },
  { id: "theft", label: "Hurtos y tentativas", types: ["hurto", "tentativa_robo"] },
  { id: "vehicle", label: "Autos, motos y bicis", types: ["robo_vehiculo", "robo_bicicleta"] },
  { id: "damage", label: "Daños y usurpaciones", types: ["usurpacion", "danos"] },
  { id: "drugs", label: "Venta de drogas", types: ["venta_estupefacientes"] },
  { id: "other", label: "Otros", types: ["otro"] },
] as const satisfies readonly { id: string; label: string; types: readonly CrimeType[] }[];

export type CrimeGroup = (typeof CRIME_GROUPS)[number];
export type CrimeGroupId = CrimeGroup["id"];

type GroupedType = CrimeGroup["types"][number];
// Fails to compile when a crime type is added to the taxonomy and no group takes it.
const everyTypeIsGrouped: [CrimeType] extends [GroupedType] ? true : never = true;
void everyTypeIsGrouped;

const GROUP_OF = Object.fromEntries(
  CRIME_GROUPS.flatMap((group) => group.types.map((type) => [type, group.id])),
) as Record<CrimeType, CrimeGroupId>;

export const groupOf = (type: CrimeType): CrimeGroupId => GROUP_OF[type];

/** The three bands of severity (Gravedad) that have a colour, mildest first. */
export const SEVERITY_BANDS = [
  { id: "low", label: "1 a 3", max: 3 },
  { id: "mid", label: "4 a 6", max: 6 },
  { id: "high", label: "7 a 10", max: 10 },
] as const;

export type SeverityBand = (typeof SEVERITY_BANDS)[number]["id"];

/** Each band's colour with a text colour that reads on it. */
export const SEVERITY_STYLE: Record<SeverityBand, string> = {
  low: "bg-severity-low text-ink",
  mid: "on-dark bg-severity-mid text-figure-light",
  high: "on-dark bg-severity-high text-figure-light",
};

/** `null` for a type without severity (`otro`). */
export function severityBand(type: CrimeType): SeverityBand | null {
  const { severity } = CRIME_TYPES[type];
  return severity === null ? null : SEVERITY_BANDS.find((band) => severity <= band.max)!.id;
}

export const severityOf = (type: CrimeType): number => CRIME_TYPES[type].severity ?? 0;

export const ALL_CRIME_TYPES: ReadonlySet<CrimeType> = new Set(CRIME_TYPE_CODES);
