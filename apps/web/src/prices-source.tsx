import type { HousingCostLayerExport } from "@habitat/shared";
import { LISTINGS_TEXT } from "./housing-cost-layer.ts";
import { MethodologyLink } from "./methodology-link.tsx";

/** Where the prices come from and how they are computed, at the end of everything that shows them. */
export const PricesSource = ({ layer }: { layer: HousingCostLayerExport }) => (
  <>
    Fuente: {LISTINGS_TEXT[layer.listingSource]}. <MethodologyLink part="housing" />
  </>
);
