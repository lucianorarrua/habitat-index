import type { HousingCostLayerExport } from "@habitat/shared";
import { formatMonth } from "./dates.ts";
import { ExternalLink } from "./external-link.tsx";
import { LISTINGS_TEXT } from "./housing-cost-layer.ts";

type Props = {
  sources: { attribution: string; version: string }[];
  /** Whether the housing cost Layer is the one on the map, and that Layer once it is loaded. */
  showsPrices: boolean;
  prices: HousingCostLayerExport | undefined;
};

/**
 * Everyone the map owes a credit to, always in full: the licences of Georef (CC-BY 4.0) and OpenStreetMap (ODbL)
 * require it, and OpenMapTiles asks for its own. The polygon's source comes from the urban area's export and
 * those of the Layer from its own; while one is missing, the rest still shows.
 * With the prices on the map there are no Incidents, and so nothing of Georef: where the prices come from goes instead.
 */
export const Attribution = ({ sources, showsPrices, prices }: Props) => (
  <footer data-covers-map className="bg-surface/90 px-2 py-1 text-credit text-ink desktop:absolute desktop:right-0 desktop:bottom-0 desktop:z-10 desktop:max-w-[44rem] desktop:text-right">
    {showsPrices ? (
      prices && `Precios: ${LISTINGS_TEXT[prices.listingSource]}, ${formatMonth(prices.month)}. `
    ) : (
      <>
        Ubicaciones: <ExternalLink href="https://datosgobar.github.io/georef-ar-api/">Georef</ExternalLink> (CC-BY 4.0) y OpenStreetMap.{" "}
      </>
    )}
    Mapa:{" "}
    <ExternalLink href="https://www.openstreetmap.org/copyright">© colaboradores de OpenStreetMap</ExternalLink> (ODbL),{" "}
    <ExternalLink href="https://www.openmaptiles.org/">© OpenMapTiles</ExternalLink>, <ExternalLink href="https://openfreemap.org">OpenFreeMap</ExternalLink>,{" "}
    <ExternalLink href="https://maplibre.org/">MapLibre</ExternalLink>.
    {sources.map(({ attribution, version }) => ` ${attribution} (${version}).`)}
  </footer>
);
