import { ExternalLink } from "./external-link.tsx";

/**
 * Everyone the map owes a credit to, always in full: the licences of Georef (CC-BY 4.0) and OpenStreetMap (ODbL)
 * require it, and OpenMapTiles asks for its own. The polygon's source comes from the urban area's export and
 * those of the Layer from its own; while one is missing, the rest still shows.
 */
export const Attribution = ({ sources }: { sources: { attribution: string; version: string }[] }) => (
  <footer data-covers-map className="bg-surface/90 px-2 py-1 text-credit text-ink desktop:absolute desktop:right-0 desktop:bottom-0 desktop:z-10 desktop:max-w-[44rem] desktop:text-right">
    Ubicaciones: <ExternalLink href="https://datosgobar.github.io/georef-ar-api/">Georef</ExternalLink> (CC-BY 4.0) y OpenStreetMap. Mapa:{" "}
    <ExternalLink href="https://www.openstreetmap.org/copyright">© colaboradores de OpenStreetMap</ExternalLink> (ODbL),{" "}
    <ExternalLink href="https://www.openmaptiles.org/">© OpenMapTiles</ExternalLink>, <ExternalLink href="https://openfreemap.org">OpenFreeMap</ExternalLink>,{" "}
    <ExternalLink href="https://maplibre.org/">MapLibre</ExternalLink>.
    {sources.map(({ attribution, version }) => ` ${attribution} (${version}).`)}
  </footer>
);
