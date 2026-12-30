import { createContext, type ReactNode, use } from "react";
import { publicPath } from "./public-path.ts";

export const methodologyPath = () => publicPath("metodologia");

/** The parts of the page, each about one index. It only has them when there is a housing cost Layer. */
export const SECURITY_PART = "seguridad";
export const HOUSING_PART = "costo-de-vivienda";

/** The index that a part explains. */
type MethodologyPart = "security" | "housing";

/** Whether the page has parts, for the links to lead to theirs. */
export const HasParts = createContext(false);

/**
 * The link to the methodology page, for the legend and the panels of each Layer. It takes the colour of the text around
 * it. An ordinary link: `site.tsx` follows it without leaving the page, so that the map is still there on coming back.
 */
export function MethodologyLink({ part = "security", children = "Cómo se calcula" }: { part?: MethodologyPart; children?: ReactNode }) {
  const hash = use(HasParts) ? `#${part === "housing" ? HOUSING_PART : SECURITY_PART}` : "";
  return (
    <a href={methodologyPath() + hash} className="-my-3 inline-block py-3 font-semibold underline hover:decoration-2">
      {children}
    </a>
  );
}
