import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/asap";
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import { App } from "./app.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App urbanArea="gran-santa-fe" />
  </StrictMode>,
);
