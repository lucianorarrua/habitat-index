import type { HousingCostLayerExport } from "@habitat/shared";
import { LISTINGS_TEXT } from "./housing-cost-layer.ts";
import { MethodologyLink } from "./methodology-link.tsx";

/** Where the prices come from and how each datum is computed, at the end of what shows them crossed. */
export const CrossSources = ({ housing }: { housing: HousingCostLayerExport }) => (
  <>
    Fuente de los precios: {LISTINGS_TEXT[housing.listingSource]}. Cómo se calcula cada dato: <MethodologyLink>Índice de seguridad</MethodologyLink> y{" "}
    <MethodologyLink part="housing">Costo de vivienda</MethodologyLink>.
  </>
);
