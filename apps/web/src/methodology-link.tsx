import type { ReactNode } from "react";
import type { LayerName } from "./layer-controls.tsx";
import { publicPath } from "./public-path.ts";

export const methodologyPath = () => publicPath("metodologia");

/** The part of the page that explains the housing cost index. That of the security one opens it. */
export const HOUSING_PART = "costo-de-vivienda";

/**
 * The link to the methodology page, for the legend and the panels of each Layer. It takes the colour of the text around
 * it. An ordinary link: `site.tsx` follows it without leaving the page, so that the map is still there on coming back.
 */
export const MethodologyLink = ({ part = "security", children = "Cómo se calcula" }: { part?: LayerName; children?: ReactNode }) => (
  <a href={methodologyPath() + (part === "housing" ? `#${HOUSING_PART}` : "")} className="-my-3 inline-block py-3 font-semibold underline hover:decoration-2">
    {children}
  </a>
);
