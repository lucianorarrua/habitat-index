import { CRIME_TYPES } from "@habitat/shared";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { loadIncidents } from "./incidents.ts";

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
    });
    let cancelled = false;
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
