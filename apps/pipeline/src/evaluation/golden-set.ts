import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { CrimeType } from "@habitat/shared";
import type { DiscardReason, LocationPrecision, PublicationText } from "../incidents/index.ts";

/** One labeled Incident of the golden set, with its fields mapped to the code's English values. */
export type GoldIncident = {
  crimeType: CrimeType;
  status: "confirmed" | "pending_review";
  occurredOn: string;
  approximate: boolean;
  locationPrecision: LocationPrecision;
  inUrbanArea: boolean;
};

export type GoldPublication = {
  id: string;
  publication: PublicationText;
  discardReason: DiscardReason | null;
  incidents: GoldIncident[];
};

/** The golden set's Spanish labels (evals/golden-set/README.md) and their values in code. */
const PRECISION: Record<string, LocationPrecision> = {
  direccion: "address",
  interseccion: "intersection",
  calle: "street",
  barrio: "neighborhood",
  ninguna: "none",
};
const DISCARD: Record<string, DiscardReason> = {
  no_delito: "not_crime",
  agregado: "aggregate",
  estadistica: "statistics",
  opinion: "opinion",
  sin_hecho_ubicable: "no_locatable_incident",
  accidente_vial: "road_accident",
  excluido_taxonomia: "excluded_by_taxonomy",
  otro: "other",
};

type Line = {
  id: string;
  url: string;
  fecha_publicacion: string;
  motivo_descarte: string | null;
  hechos: {
    tipo_delito: CrimeType;
    estado: string;
    fecha_hecho: string;
    fecha_aproximada: boolean;
    precision: string;
    en_nucleo: boolean;
  }[];
};

/**
 * Reads `publicaciones.jsonl` and each Publication's text from `textos/<id>.txt` (not versioned; see
 * the golden set's README to regenerate them). The text's first line is the headline.
 */
export async function readGoldenSet(directory: string): Promise<GoldPublication[]> {
  const lines = (await readFile(join(directory, "publicaciones.jsonl"), "utf8")).trim().split("\n");
  return Promise.all(
    lines.map(async (raw) => {
      const line = JSON.parse(raw) as Line;
      let text: string;
      try {
        text = await readFile(join(directory, "textos", `${line.id}.txt`), "utf8");
      } catch {
        throw new Error(`Missing ${line.id}.txt in ${join(directory, "textos")}: regenerate the texts as the golden set's README says.`);
      }
      return {
        id: line.id,
        publication: { url: line.url, title: text.split("\n")[0] ?? null, text, publishedOn: line.fecha_publicacion },
        discardReason: line.motivo_descarte ? (DISCARD[line.motivo_descarte] ?? "other") : null,
        incidents: line.hechos.map((hecho) => ({
          crimeType: hecho.tipo_delito,
          status: hecho.estado === "pendiente_revision" ? "pending_review" : "confirmed",
          occurredOn: hecho.fecha_hecho,
          approximate: hecho.fecha_aproximada,
          locationPrecision: PRECISION[hecho.precision] ?? "none",
          inUrbanArea: hecho.en_nucleo,
        })),
      };
    }),
  );
}
