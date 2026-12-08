/**
 * What produced an Incident or a Publication's assessment, so it can be reprocessed selectively and
 * models compared: each stage's adapter, named `<adapter>@<prompt version>` when it prompts a model, and the
 * geocoder that placed the Incident, once one did.
 * Shared so the database column is typed with the same shape the pipeline writes.
 */
export type Provenance = { filter: string; classifier: string; extractor: string; geocoder?: string };
