import type { PublicationFilter } from "../domain/ports.ts";

/**
 * Word stems that a local news item reporting a crime almost always contains, accents removed. The
 * list leans on recall: the filter only has to drop what is clearly not about a crime (weather,
 * politics, sports...), and the LLM stages decide the rest. Measured against the golden set with
 * `pnpm -F @habitat/pipeline evaluate --filter keyword`.
 */
const CRIME_STEMS = [
  // Violence and weapons
  "homicid", "femicid", "asesin", "mataron", "matar", "muert", "murio", "cadaver", "cuerpo sin vida",
  "sin vida", "baleo", "balea", "balacera", "bala", "disparo", "dispararon", "tiro", "tirotea", "tiratiros",
  "arma", "cuchill", "faca", "apunal", "herido", "herida", "lesion", "golpe", "golpiz", "agresion",
  "agredi", "atac", "pelea", "rina",
  // Robbery and theft
  "robo", "robar", "robaron", "roban", "ladron", "asalt", "arrebat", "motochorro", "entradera", "escruche",
  "hurto", "hurta", "sustraj", "sustrac", "le sacaron", "pirana", "boqueteros", "delincuente", "malviviente",
  "cables", "medidor",
  // Sexual crimes, kidnapping, threats, extortion
  "abuso", "abusad", "violacion", "violad", "secuestr", "privacion", "rapt", "amenaz", "extorsi",
  // Drugs
  "bunker", "narco", "droga", "estupefaciente", "cocaina", "marihuana", "kiosco",
  // Damage and trespass
  "incendi", "quemacoche", "vandal", "dano", "destroz", "usurp", "toma de terreno",
  // Police and justice vocabulary around an incident
  "policia", "policial", "detenid", "aprehendid", "allanamiento", "allanaron", "fiscal", "imputad",
  "investig", "denunci", "victima", "sospechos", "comisaria", "patrullero", "crimen", "delito",
];

/** Lowercases and drops accents (ñ kept as n), so stems match however the outlet spells them. */
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Stems match at the start of a word, so "bala" finds "balacera" but not "balance". */
const CRIME_PATTERN = new RegExp(`(?<![a-z0-9])(?:${CRIME_STEMS.map(normalize).join("|")})`);

/** The free filter that runs before any LLM: a Publication passes when its text holds any crime stem. */
export function keywordFilter(): PublicationFilter {
  return {
    name: "keyword-v1",
    maxCostUsd: () => 0,
    async filter(publications) {
      const answers = publications.map(({ title, text }) => ({
        passes: CRIME_PATTERN.test(normalize(`${title ?? ""}\n${text}`)),
      }));
      return { answers, usage: [] };
    },
  };
}
