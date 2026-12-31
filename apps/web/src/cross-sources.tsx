import type { HousingCostLayerExport } from "@habitat/shared";
import { LISTINGS_TEXT } from "./housing-cost-layer.ts";
import { MethodologyLink } from "./methodology-link.tsx";

/** Where the prices come from and how the crossing is computed, at the end of what shows them crossed. */
export const CrossSources = ({ housing }: { housing: HousingCostLayerExport }) => (
  <>
    Fuente de los precios: {LISTINGS_TEXT[housing.listingSource]}. <MethodologyLink part="habitability" />
  </>
);
