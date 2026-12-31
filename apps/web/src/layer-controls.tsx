import type { DwellingType } from "@habitat/shared";
import type { ComponentProps } from "react";
import type { LayerView } from "./ground-layer.ts";
import { Segments } from "./segments.tsx";

/** The Layers (Capas), of which one is seen at a time. */
export type LayerName = "security" | "housing" | "habitability";

type Choice<T> = { value: T; onChange: (value: T) => void };

const LAYERS = [
  { value: "security", label: "Seguridad" },
  { value: "housing", label: "Costo de vivienda" },
  { value: "habitability", label: "Habitabilidad" },
] as const;

export const LayerSelector = (choice: Choice<LayerName>) => <Segments legend="Capa" hidesLegend fitsLabels options={LAYERS} {...choice} />;

const VIEWS = [
  { value: "cells", label: "Hexágonos" },
  { value: "zones", label: "Zonas" },
] as const;

export const ViewSelector = ({ legend, ...choice }: Choice<LayerView> & { legend: string }) => <Segments legend={legend} hidesLegend options={VIEWS} {...choice} />;

const DWELLINGS = [
  { value: "all", label: "Todas" },
  { value: "house", label: "Casas" },
  { value: "apartment", label: "Deptos.", spoken: "Departamentos" },
] as const;

export const DwellingSelector = (choice: Choice<DwellingType> & Pick<ComponentProps<typeof Segments>, "tone">) => (
  <Segments legend="Tipo de vivienda" options={DWELLINGS} {...choice} />
);
