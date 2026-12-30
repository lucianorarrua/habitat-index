import {
  bandCount,
  type DwellingType,
  type HousingCostCell,
  type HousingCostLayerExport,
  housingCostLayerExportSchema,
  type HousingCostMap,
  type ListingSource,
} from "@habitat/shared";
import { formatMonth } from "./dates.ts";
import { checkCells, type GroundLayer } from "./ground-layer.ts";
import { publicPath } from "./public-path.ts";
import { formatNumber } from "./text.ts";

export const PRICES_LOADING_MESSAGE = "Cargando los precios…";
/** What a visitor reads when the Layer cannot be loaded; the detail goes to the console. */
export const PRICES_LOAD_ERROR_MESSAGE = "No pudimos cargar los precios.";
/** What a visitor reads, over the map, while the prices are not real. */
export const MADE_UP_PRICES_MESSAGE = "Estos precios son inventados, para desarrollo. No salen de avisos reales.";

/** How the interface names where the listings (Avisos) come from. */
export const LISTINGS_TEXT: Record<ListingSource, string> = {
  property_search: "avisos publicados en un buscador inmobiliario",
  synthetic: "avisos inventados para desarrollo",
};

/** What the interface calls the dwellings that each choice takes in. */
export const DWELLINGS_TEXT: Record<DwellingType, string> = { all: "casas y departamentos", house: "casas", apartment: "departamentos" };

/** " de casas", to say which listings when only one type is seen; nothing with all of them. */
export const ofDwellings = (type: DwellingType): string => (type === "all" ? "" : ` de ${DWELLINGS_TEXT[type]}`);

export function parseHousingCostLayer(content: unknown): HousingCostLayerExport {
  const layer = housingCostLayerExportSchema.parse(content);
  // The other types have the same Cells.
  checkCells(layer.byDwellingType.all);
  return layer;
}

/**
 * Reads an urban area's static housing cost Layer (Capa del Índice de costo de vivienda) and validates it. It is `null`
 * when it was never exported: the web then shows only the security one. Any other failure throws an error whose
 * message is `PRICES_LOAD_ERROR_MESSAGE`, with the detail as its `cause`.
 */
export async function loadHousingCostLayer(urbanArea: string): Promise<HousingCostLayerExport | null> {
  try {
    const path = publicPath(`data/${urbanArea}/housing-cost-layer.json`);
    const response = await fetch(path);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`GET ${path} answered ${response.status}`);
    // A host that answers every unknown path with a page, as Vite's while developing, has no file there either.
    if (response.headers.get("content-type")?.includes("text/html")) return null;
    return parseHousingCostLayer(await response.json());
  } catch (cause) {
    throw new Error(PRICES_LOAD_ERROR_MESSAGE, { cause });
  }
}

export type PricedCell = Extract<HousingCostCell, { status: "banded" }>;

export const isPriced = (cell: HousingCostCell): cell is PricedCell => cell.status === "banded";

/** The Layer over one type of dwelling, as the map draws it. */
export const pricesOf = (layer: HousingCostLayerExport, type: DwellingType): GroundLayer & HousingCostMap => ({
  parameters: layer.parameters,
  ...layer.byDwellingType[type],
});

/** "Precios de diciembre de 2026". */
export const pricesTitle = ({ month }: HousingCostLayerExport): string => `Precios de ${formatMonth(month)}`;

/** "US$ 1.208". */
export const formatPrice = (usd: number): string => `US$\u00a0${formatNumber(usd)}`;

/** "256 a 486", or only one of them when both are the same. */
export const priceRangeText = (lowest: number, highest: number): string =>
  lowest === highest ? formatNumber(lowest) : `${formatNumber(lowest)} a ${formatNumber(highest)}`;

/** "1 aviso", "12 avisos de casas". */
export const countListings = (count: number, type: DwellingType = "all"): string =>
  `${formatNumber(count)} ${count === 1 ? "aviso" : "avisos"}${ofDwellings(type)}`;

/** Why a Cell with insufficient data has no price. */
export const noPriceText = (type: DwellingType): string => `No hay suficientes avisos${ofDwellings(type)} cerca para dar un precio`;

/** What a visitor reads when no Cell reaches the minimum for a type of dwelling; nothing when some does. */
export const noPricesMessage = ({ cells }: HousingCostMap, type: DwellingType): string | undefined =>
  cells.some(isPriced) ? undefined : `No hay suficientes avisos${ofDwellings(type)} para comparar.`;

/** The Cells by Band, from the first to the last, each from the highest price to the lowest, and how many have none. */
export function listPrices({ parameters, cells }: GroundLayer & HousingCostMap) {
  const priced = cells.filter(isPriced).sort((a, b) => b.medianUsdPerM2 - a.medianUsdPerM2);
  const count = (status: HousingCostCell["status"]) => cells.filter((cell) => cell.status === status).length;
  return {
    bands: Array.from({ length: bandCount(parameters.bandScale) }, (_, i) => ({ band: i + 1, cells: priced.filter(({ band }) => band === i + 1) })),
    insufficient: count("insufficient_data"),
    nonResidential: count("non_residential"),
  };
}
