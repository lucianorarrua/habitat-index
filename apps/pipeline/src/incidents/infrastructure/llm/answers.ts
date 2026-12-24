import { DISCARD_REASONS, type DiscardReason, type IncidentDraft } from "../../domain/extraction.ts";
import type { DuplicateVerdict } from "../../domain/placement.ts";
import type { Classification, Extraction, LlmUsage } from "../../domain/ports.ts";

// Turns a model's JSON answer into the domain's shapes without trusting it: missing or mistyped fields
// fall back to the cautious value, and the domain's taxonomy rules close every code to its allowed set.

type Json = Record<string, unknown>;

const asObject = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const asString = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);
const asInteger = (value: unknown): number | null => (typeof value === "number" && Number.isInteger(value) ? value : null);
const asDiscardReason = (value: unknown): DiscardReason | null =>
  (DISCARD_REASONS as readonly unknown[]).includes(value) ? (value as DiscardReason) : null;

export function parseJson(text: string): Json {
  // Some models wrap JSON in a Markdown fence even when asked not to.
  const unfenced = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return asObject(JSON.parse(unfenced));
}

/** The LLM filter's answer; anything but an explicit `false` passes, since losing an Incident costs more. */
export const parseFilterAnswer = (answer: Json): { passes: boolean } => ({ passes: answer.mightReportCrime !== false });

export function parseClassification(answer: Json): Classification {
  if (answer.reportsIncident !== false) return { reportsIncident: true };
  return { reportsIncident: false, discardReason: asDiscardReason(answer.discardReason) ?? "other" };
}

export function parseExtraction(answer: Json): Extraction {
  const incidents = Array.isArray(answer.incidents) ? answer.incidents.map(asObject) : [];
  return {
    discardReason: asDiscardReason(answer.discardReason),
    incidents: incidents.map(
      (incident): IncidentDraft => ({
        crimeType: asString(incident.crimeType) ?? "otro",
        occurredOn: asString(incident.occurredOn),
        daysBeforePublication: asInteger(incident.daysBeforePublication),
        dateApproximate: incident.dateApproximate === true,
        undatedPast: incident.undatedPast === true,
        locationText: asString(incident.locationText),
        localityHint: asString(incident.localityHint),
        neighborhood: asString(incident.neighborhood),
        locationPrecision: asString(incident.locationPrecision) ?? "none",
        title: asString(incident.title) ?? "",
        vehicle: asString(incident.vehicle),
        gunshotWound: incident.gunshotWound === true,
        domestic: incident.domestic === true,
        drugSalePoint: incident.drugSalePoint === true,
        unconfirmedCause: incident.unconfirmedCause === true,
        ruledOut: incident.ruledOut === true,
      }),
    ),
  };
}

/** The duplicate judge's verdict; anything but a clear `same` or `different` is a doubt for a reviewer. */
export const parseDuplicateVerdict = (answer: Json): { verdict: DuplicateVerdict } => ({
  verdict: answer.verdict === "same" || answer.verdict === "different" ? answer.verdict : "unsure",
});

/** USD per million tokens. */
export type Price = { input: number; output: number };

export function usageCost(model: string, price: Price, inputTokens: number, outputTokens: number, discount = 1): LlmUsage {
  const costUsd = ((inputTokens * price.input + outputTokens * price.output) / 1_000_000) * discount;
  return { model, inputTokens, outputTokens, costUsd };
}

/** What a provider adds to a request around the texts it is sent (roles, structured-output instructions). */
const REQUEST_OVERHEAD_TOKENS = 2000;

/**
 * The most a call sending `texts` can cost. No tokenizer yields more tokens than a text has UTF-8 bytes, so
 * the bytes bound the input without asking the provider to count it.
 */
export function maxCallCost(price: Price, texts: string[], maxOutputTokens: number, discount = 1): number {
  const inputTokens = texts.reduce((total, text) => total + Buffer.byteLength(text), REQUEST_OVERHEAD_TOKENS);
  return usageCost("", price, inputTokens, maxOutputTokens, discount).costUsd;
}

export function priceOf(prices: Record<string, Price>, model: string, provider: string): Price {
  const price = prices[model];
  // An unknown price would let spend go unrecorded and the budget leak, so it is refused up front.
  if (!price) throw new Error(`No price is known for ${provider} model "${model}"; add it to its price table.`);
  return price;
}
