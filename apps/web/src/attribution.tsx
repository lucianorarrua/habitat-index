import type { HousingCostLayerExport } from "@habitat/shared";
import { useRef } from "react";
import { formatMonth } from "./dates.ts";
import { ExternalLink } from "./external-link.tsx";
import { focusOn } from "./focus.ts";
import { LISTINGS_TEXT } from "./housing-cost-layer.ts";
import type { LayerName } from "./layer-controls.tsx";
import { Sheet } from "./sheet.tsx";

const OPENSTREETMAP_URL = "https://www.openstreetmap.org/copyright";
const OPENMAPTILES_URL = "https://www.openmaptiles.org/";

type Props = {
  sources: { attribution: string; version: string }[];
  /** The Layer on the map, and the housing cost one once it is loaded. */
  layer: LayerName;
  prices: HousingCostLayerExport | undefined;
};

/**
 * Everyone the map owes a credit to: the licences of Georef (CC-BY 4.0) and OpenStreetMap (ODbL) require it, and
 * OpenMapTiles asks for its own. The polygon's source comes from the urban area's export and those of the Layer from its
 * own; while one is missing, the rest still shows.
 * The security index owes its places to Georef and the housing cost one says where its prices come from; the habitability
 * Layer, made of both, does the two.
 */
const Credits = ({ sources, layer, prices }: Props) => (
  <>
    {layer !== "security" && prices && `Precios: ${LISTINGS_TEXT[prices.listingSource]}, ${formatMonth(prices.month)}. `}
    {layer !== "housing" && (
      <>
        Ubicaciones: <ExternalLink href="https://datosgobar.github.io/georef-ar-api/">Georef</ExternalLink> (CC-BY 4.0) y OpenStreetMap.{" "}
      </>
    )}
    Mapa: <ExternalLink href={OPENSTREETMAP_URL}>© colaboradores de OpenStreetMap</ExternalLink> (ODbL),{" "}
    <ExternalLink href={OPENMAPTILES_URL}>© OpenMapTiles</ExternalLink>, <ExternalLink href="https://openfreemap.org">OpenFreeMap</ExternalLink>,{" "}
    <ExternalLink href="https://maplibre.org/">MapLibre</ExternalLink>.
    {sources.map(({ attribution, version }) => ` ${attribution} (${version}).`)}
  </>
);

/** The credits on a desktop: always in full, over a corner of the map. */
export const Attribution = (props: Props) => (
  <footer data-covers-map className="absolute right-0 bottom-0 z-10 hidden max-w-[44rem] bg-surface/90 px-2 py-1 text-right text-credit text-ink desktop:block">
    <Credits {...props} />
  </footer>
);

/** As tall as the line, for a finger. The ring of the focus goes inside: outside, the edge of the screen would cut it. */
const CREDIT_CONTROL = "inline-block min-w-11 px-1 text-center outline-offset-[-3px]";

/** The credits on a phone: the two of the map in one line under it, and all of them in the sheet that "Fuentes" opens. */
export function FoldedAttribution(props: Props) {
  const sheet = useRef<HTMLDialogElement>(null);
  /**
   * Safari does not focus a button when it is tapped, so closing the sheet may leave the focus nowhere: it goes to the
   * button. After turning into a desktop with the sheet open, that button is gone, and the map takes it.
   */
  const onClosed = () => {
    if (document.activeElement === document.body) focusOn(["[data-opens-credits]"]);
  };

  return (
    <>
      <footer className="shrink-0 bg-surface px-3 text-credit leading-11 text-ink desktop:hidden">
        <ExternalLink className={CREDIT_CONTROL} href={OPENSTREETMAP_URL}>
          © OpenStreetMap
        </ExternalLink>{" "}
        ·{" "}
        <ExternalLink className={CREDIT_CONTROL} href={OPENMAPTILES_URL}>
          OpenMapTiles
        </ExternalLink>{" "}
        ·{" "}
        <button type="button" data-opens-credits aria-haspopup="dialog" className={`${CREDIT_CONTROL} underline hover:decoration-2`} onClick={() => sheet.current?.showModal()}>
          Fuentes
        </button>
      </footer>
      <Sheet ref={sheet} title="Fuentes" tone="surface" footer="Volver al mapa" onClose={onClosed}>
        <p>
          <Credits {...props} />
        </p>
      </Sheet>
    </>
  );
}
