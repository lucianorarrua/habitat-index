import * as maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { cargarHechos } from "./hechos.ts";

/** Mapa mínimo del esqueleto: estilo por defecto de MapLibre y un marcador por Hecho. La UI real llega en el ticket de diseño. */
export function Mapa({ nucleo }: { nucleo: string }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const mapa = new maplibregl.Map({
      container: contenedor.current!,
      style: "https://demotiles.maplibre.org/style.json",
      center: [-60.7, -31.63],
      zoom: 11,
    });
    let cancelado = false;
    cargarHechos(nucleo)
      .then(({ hechos }) => {
        if (cancelado) return;
        for (const hecho of hechos) {
          new maplibregl.Marker().setLngLat(hecho.coordenadas).setPopup(new maplibregl.Popup().setText(`${hecho.tipo} · ${hecho.fecha}`)).addTo(mapa);
        }
      })
      .catch((e: unknown) => !cancelado && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelado = true;
      mapa.remove();
    };
  }, [nucleo]);

  return (
    <>
      <div ref={contenedor} style={{ height: "100%" }} data-testid="mapa" />
      {error && <p role="alert" style={{ position: "absolute", top: 0, margin: 8 }}>{error}</p>}
    </>
  );
}
