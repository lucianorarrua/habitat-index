import type { ReactNode } from "react";
import { publicPath } from "./public-path.ts";

export const methodologyPath = () => publicPath("metodologia");

/**
 * The link to the methodology page, for the legend and the panels of the Layer. It takes the colour of the text around
 * it. An ordinary link: `site.tsx` follows it without leaving the page, so that the map is still there on coming back.
 */
export const MethodologyLink = ({ children = "Cómo se calcula" }: { children?: ReactNode }) => (
  <a href={methodologyPath()} className="-my-3 inline-block py-3 font-semibold underline hover:decoration-2">
    {children}
  </a>
);
