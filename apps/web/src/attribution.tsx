import type { HousingCostLayerExport } from "@habitat/shared";
import { formatMonth } from "./dates.ts";
import { ExternalLink } from "./external-link.tsx";
import { LISTINGS_TEXT } from "./housing-cost-layer.ts";
import type { LayerName } from "./layer-controls.tsx";

type Props = {
  sources: { attribution: string; version: string }[];
  /** The Layer on the map, and the housing cost one once it is loaded. */
  layer: LayerName;
  prices: HousingCostLayerExport | undefined;
};

/**
 * Everyone the map owes a credit to, always in full: the licences of Georef (CC-BY 4.0) and OpenStreetMap (ODbL)
 * require it, and OpenMapTiles asks for its own. The polygon's source comes from the urban area's export and
 * those of the Layer from its own; while one is missing, the rest still shows.
 * The security index owes its places to Georef and the housing cost one says where its prices come from; the habitability
 * Layer, made of both, does the two.
 */
export const Attribution = ({ sources, layer, prices }: Props) => (
  <footer data-covers-map className="bg-surface/90 px-2 py-1 text-credit text-ink desktop:absolute desktop:right-0 desktop:bottom-0 desktop:z-10 desktop:max-w-[44rem] desktop:text-right">
    {layer !== "security" && prices && `Precios: ${LISTINGS_TEXT[prices.listingSource]}, ${formatMonth(prices.month)}. `}
    {layer !== "housing" && (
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
