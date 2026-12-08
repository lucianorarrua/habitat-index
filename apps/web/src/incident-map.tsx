import { CRIME_TYPES } from "@habitat/shared";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { loadIncidents } from "./incidents.ts";
import { loadUrbanArea } from "./urban-area.ts";

/** MapLibre's own credit, as its default attribution control shows it; kept because this map replaces that control. */
const MAPLIBRE_CREDIT = '<a href="https://maplibre.org/" target="_blank">MapLibre</a>';

/** Minimal skeleton map: MapLibre's default style and one marker per Incident. The real UI comes with the design ticket. */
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
    // Credits the polygon's source with the attribution its licence requires and the data's version; if the
    // export cannot be read, the map keeps MapLibre's credit and its style's attributions only.
    loadUrbanArea(urbanArea)
      .then(({ source }) => [MAPLIBRE_CREDIT, `${source.attribution} (${source.version})`])
      .catch(() => [MAPLIBRE_CREDIT])
      .then((customAttribution) => {
        if (!cancelled) map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution }));
      });
    loadIncidents(urbanArea)
      .then(({ incidents }) => {
        if (cancelled) return;
        for (const incident of incidents) {
          // The popup shows the Spanish label of the crime type, never its raw code.
          const popup = new maplibregl.Popup().setText(`${CRIME_TYPES[incident.crimeType].label} · ${incident.occurredOn}`);
          new maplibregl.Marker().setLngLat(incident.coordinates).setPopup(popup).addTo(map);
        }
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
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
