import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "maplibre-gl/dist/maplibre-gl.css";
import { Mapa } from "./mapa.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Mapa nucleo="gran-santa-fe" />
  </StrictMode>,
);
