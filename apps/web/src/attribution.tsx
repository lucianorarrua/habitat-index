import type { ReactNode } from "react";

const Credit = ({ href, children }: { href: string; children: ReactNode }) => (
  <a className="underline hover:decoration-2" href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

/**
 * Everyone the map owes a credit to, always in full: the licences of Georef (CC-BY 4.0) and OpenStreetMap (ODbL)
 * require it, and OpenMapTiles asks for its own. The polygon's source comes from the urban area's export and
 * those of the Layer from its own; while one is missing, the rest still shows.
 */
export const Attribution = ({ sources }: { sources: { attribution: string; version: string }[] }) => (
  <footer data-covers-map className="bg-surface/90 px-2 py-1 text-credit text-ink desktop:absolute desktop:right-0 desktop:bottom-0 desktop:z-10 desktop:max-w-[44rem] desktop:text-right">
    Ubicaciones: <Credit href="https://datosgobar.github.io/georef-ar-api/">Georef</Credit> (CC-BY 4.0) y OpenStreetMap. Mapa:{" "}
    <Credit href="https://www.openstreetmap.org/copyright">© colaboradores de OpenStreetMap</Credit> (ODbL),{" "}
    <Credit href="https://www.openmaptiles.org/">© OpenMapTiles</Credit>, <Credit href="https://openfreemap.org">OpenFreeMap</Credit>,{" "}
    <Credit href="https://maplibre.org/">MapLibre</Credit>.
    {sources.map(({ attribution, version }) => ` ${attribution} (${version}).`)}
  </footer>
);
