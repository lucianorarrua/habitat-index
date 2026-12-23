import { CRIME_TYPES, type ExportedIncident, isPrecise } from "@habitat/shared";
import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState } from "react";
import { LOAD_ERROR_MESSAGE, loadIncidents } from "./incidents.ts";
import { loadUrbanArea } from "./urban-area.ts";

// MapLibre looks for its worker next to its own module, where Vite neither serves nor bundles it; without
// it no tile of the base map is drawn.
maplibregl.setWorkerUrl(workerUrl);

/** MapLibre's own credit, as its default attribution control shows it; kept because this map replaces that control. */
const MAPLIBRE_CREDIT = '<a href="https://maplibre.org/" target="_blank">MapLibre</a>';

const ATTRIBUTION =
  'Ubicaciones: <a href="https://datosgobar.github.io/georef-ar-api/">Georef</a> (CC-BY 4.0) y ' +
  '<a href="https://www.openstreetmap.org/copyright">© colaboradores de OpenStreetMap</a> (ODbL)';

/** "2026-12-01" as "1/12/2026", the way dates read in Argentina. */
const formatDate = (day: string) => {
  const [year, month, date] = day.split("-").map(Number);
  return `${date}/${month}/${year}`;
};

/** The popup of an Incident: its neutral title, type, severity, date, place and the Publications that report it. */
function detail(incident: ExportedIncident): HTMLElement {
  const { label, severity } = CRIME_TYPES[incident.crimeType];
  const root = document.createElement("div");
  const add = (tag: string, text: string, parent: HTMLElement = root) => {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  };
  add("strong", incident.title);
  add("p", `${label}${severity === null ? "" : ` · gravedad ${severity}`}`);
  add("p", `${formatDate(incident.occurredOn)}${incident.occurredOnApproximate ? " (fecha aproximada)" : ""}`);
  const place = [incident.locationText, incident.neighborhood && `barrio ${incident.neighborhood}`].filter(Boolean).join(", ");
  if (place) add("p", place);
  const list = add("ul", "");
  for (const publication of incident.publications) {
    const link = add("a", `${publication.source}, ${formatDate(publication.publishedOn)}`, add("li", "", list));
    Object.assign(link, { href: publication.url, target: "_blank", rel: "noopener noreferrer" });
  }
  return root;
}

/** Minimal map: MapLibre's default style and one marker per precisely placed Incident. The real UI comes with the design ticket. */
export function IncidentMap({ urbanArea }: { urbanArea: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const map = new maplibregl.Map({
      container: container.current!,
      style: "https://demotiles.maplibre.org/style.json",
      center: [-60.7, -31.63],
      zoom: 11,
      // Added once the urban area's export says whom to credit for its polygon.
      attributionControl: false,
    });
    let cancelled = false;
    // Credits the geocoders, and the polygon's source with the attribution its licence requires and the data's
    // version; if that export cannot be read, the map keeps MapLibre's, the geocoders' and its style's credits.
    loadUrbanArea(urbanArea)
      .then(({ source }) => [MAPLIBRE_CREDIT, ATTRIBUTION, `${source.attribution} (${source.version})`])
      .catch(() => [MAPLIBRE_CREDIT, ATTRIBUTION])
      .then((customAttribution) => {
        if (!cancelled) map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution }));
      });
    loadIncidents(urbanArea)
      .then(({ incidents }) => {
        if (cancelled) return;
        for (const incident of incidents.filter((i) => isPrecise(i.geocodedPrecision))) {
          const popup = new maplibregl.Popup({ maxWidth: "280px" }).setDOMContent(detail(incident));
          new maplibregl.Marker().setLngLat(incident.coordinates).setPopup(popup).addTo(map);
        }
      })
      // The detail is for the console; the visitor only gets the generic message.
      .catch((e: unknown) => {
        console.error(e);
        if (!cancelled) setError(LOAD_ERROR_MESSAGE);
      });
    return () => {
      cancelled = true;
      map.remove();
    };
  }, [urbanArea]);

  return (
    <>
      <div ref={container} style={{ height: "100%" }} data-testid="incident-map" />
      {error && <p role="alert" style={{ position: "absolute", top: 0, margin: 8 }}>{error}</p>}
    </>
  );
}
