import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "maplibre-gl/dist/maplibre-gl.css";
import { IncidentMap } from "./incident-map.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <IncidentMap urbanArea="gran-santa-fe" />
  </StrictMode>,
);
