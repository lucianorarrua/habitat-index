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

/** A labeled Incident with what deduplication needs: its place as the note words it and its duplicate group. */
export type GoldPlacedIncident = {
  publicationId: string;
  publishedOn: string;
  crimeType: CrimeType;
  occurredOn: string;
  approximate: boolean;
  locationText: string | null;
  locality: string | null;
  neighborhood: string | null;
  locationPrecision: LocationPrecision;
  inUrbanArea: boolean;
  title: string | null;
  /** `dup-NN` when other Publications report the same Incident. */
  duplicateGroup: string | null;
};

type PlacedLine = {
  id: string;
  fecha_publicacion: string;
  hechos: {
    tipo_delito: CrimeType;
    fecha_hecho: string;
    fecha_aproximada: boolean;
    ubicacion_texto: string | null;
    localidad: string | null;
    barrio: string | null;
    precision: string;
    en_nucleo: boolean;
    titulo_neutro: string | null;
    grupo_duplicado: string | null;
  }[];
};

/** Reads only the labels of `publicaciones.jsonl`: no note text is needed to calibrate deduplication. */
export async function readGoldenIncidents(directory: string): Promise<GoldPlacedIncident[]> {
  const lines = (await readFile(join(directory, "publicaciones.jsonl"), "utf8")).trim().split("\n");
  return lines.flatMap((raw) => {
    const line = JSON.parse(raw) as PlacedLine;
    return line.hechos.map((hecho) => ({
      publicationId: line.id,
      publishedOn: line.fecha_publicacion,
      crimeType: hecho.tipo_delito,
      occurredOn: hecho.fecha_hecho,
      approximate: hecho.fecha_aproximada,
      locationText: hecho.ubicacion_texto,
      locality: hecho.localidad,
      neighborhood: hecho.barrio,
      locationPrecision: PRECISION[hecho.precision] ?? "none",
      inUrbanArea: hecho.en_nucleo,
      title: hecho.titulo_neutro,
      duplicateGroup: hecho.grupo_duplicado,
    }));
  });
}
