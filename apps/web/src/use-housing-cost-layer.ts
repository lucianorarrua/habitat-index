import type { HousingCostLayerExport } from "@habitat/shared";
import { useState } from "react";
import { loadHousingCostLayer } from "./housing-cost-layer.ts";
import { type Load, useExport } from "./use-export.ts";

/**
 * The housing cost Layer of an urban area, or `undefined` while nothing tells that it has one: the web is then as if
 * there were no such Layer. A file that fails to load does tell it, and trying again does not take it back.
 */
export function useHousingCostLayer(urbanArea: string): [Load<HousingCostLayerExport> | undefined, () => void] {
  const [load, reload] = useExport(loadHousingCostLayer, urbanArea);
  const [wasOffered, setWasOffered] = useState(false);
  const isOffered = load.status === "loading" ? wasOffered : load.status === "failed" || load.data !== null;
  if (isOffered !== wasOffered) setWasOffered(isOffered);

  if (!isOffered) return [undefined, reload];
  return [load.status === "ready" ? { status: "ready", data: load.data! } : load, reload];
}
