import { CRIME_TYPE_CODES, type Provenance } from "@habitat/shared";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  date,
  geometry,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/** SQL list of the taxonomy codes, derived from @habitat/shared so the CHECK never drifts from it by hand. */
const crimeTypeCodes = sql.raw(CRIME_TYPE_CODES.map((code) => `'${code}'`).join(", "));

/** WGS84 MultiPolygon stored as a PostGIS geometry; read and written as GeoJSON through SQL. */
const multiPolygon = customType<{ data: string; driverData: string }>({
  dataType: () => "geometry(MultiPolygon, 4326)",
});

export const urbanAreas = pgTable(
  "urban_area",
  {
    slug: text("slug").primaryKey(),
    name: text("name").notNull(),
    polygon: multiPolygon("polygon").notNull(),
    /**
     * Where the polygon comes from: a short name for the UI, the attribution text its licence requires,
     * and its version (for the IGN, the download date). Nullable so that rows loaded before these
     * columns existed survive the migration; loading the urban area fills them.
     */
    sourceName: text("source_name"),
    sourceAttribution: text("source_attribution"),
    sourceVersion: date("source_version"),
  },
  (t) => [index("urban_area_polygon_idx").using("gist", t.polygon)],
);

/**
 * The census an urban area's tracts come from: a short name, the attribution text its licence requires, the
 * dataset's own version and the sha256 of the file they were extracted from. No tract exists without it.
 */
export const censusSources = pgTable("census_source", {
  urbanAreaSlug: text("urban_area_slug")
    .primaryKey()
    .references(() => urbanAreas.slug, { onDelete: "cascade" }),
  name: text("name").notNull(),
  attribution: text("attribution").notNull(),
  version: text("version").notNull(),
  sha256: text("sha256").notNull(),
});

/** A census tract (radio censal) that touches the urban area, with its whole boundary: it is not clipped to the polygon. */
export const censusTracts = pgTable(
  "census_tract",
  {
    urbanAreaSlug: text("urban_area_slug")
      .notNull()
      .references(() => censusSources.urbanAreaSlug, { onDelete: "cascade" }),
    /** The census's code for the tract: province, department, fraction and tract. */
    code: text("code").notNull(),
    dwellings: integer("dwellings").notNull(),
    boundary: multiPolygon("boundary").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.urbanAreaSlug, t.code] }),
    index("census_tract_boundary_idx").using("gist", t.boundary),
    check("census_tract_dwellings_check", sql`${t.dwellings} >= 0`),
  ],
);

export const incidents = pgTable(
  "incident",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    crimeType: text("crime_type").notNull(),
    occurredOn: date("occurred_on").notNull(),
    /** Null until the Incident is geocoded. */
    location: geometry("location", { type: "point", mode: "tuple", srid: 4326 }),
    occurredOnApproximate: boolean("occurred_on_approximate").notNull().default(false),
    /** The place as the Publication words it. */
    locationText: text("location_text"),
    /** The locality the Publication names, a hint for the geocoder. */
    localityHint: text("locality_hint"),
    neighborhood: text("neighborhood"),
    /** address, intersection, street, neighborhood or none. */
    locationPrecision: text("location_precision"),
    /** Neutral title: no names, nicknames or ages. */
    title: text("title"),
    /** car or motorcycle, for robo_vehiculo only. */
    vehicle: text("vehicle"),
    /** confirmed, pending_review or dismissed. */
    status: text("status").notNull().default("confirmed"),
    /** Why it is pending review: other_type, unconfirmed_cause, possible_duplicate, unresolved_location or unknown_date. */
    reviewReason: text("review_reason"),
    /** Why it was dismissed: outside_urban_area or ruled_out. */
    dismissalReason: text("dismissal_reason"),
    /** What produced it: filter, classifier and extractor, each with its prompt version, and the geocoder. */
    provenance: jsonb("provenance").$type<Provenance>(),
    /** Precision the geocoder reached, which may be coarser than the Publication's (`locationPrecision`). */
    geocodedPrecision: text("geocoded_precision"),
    /** The urban area whose polygon contains the location, when one does. */
    urbanAreaSlug: text("urban_area_slug").references(() => urbanAreas.slug, { onDelete: "set null" }),
    /** The Incident it may duplicate, while a reviewer has not decided. */
    possibleDuplicateOf: uuid("possible_duplicate_of").references((): AnyPgColumn => incidents.id, { onDelete: "set null" }),
    /**
     * When the geocoding stage last tried it, placed or not: one left for a later run (a geocoder was down)
     * goes behind those never tried. Null while it was never tried.
     */
    geocodeAttemptedAt: timestamp("geocode_attempted_at", { withTimezone: true, mode: "string" }),
    /** When the geocoding stage placed it; null while it waits for that stage. */
    geocodedAt: timestamp("geocoded_at", { withTimezone: true, mode: "string" }),
    /** When the deduplication stage compared it with the others; null while it waits for that stage. */
    deduplicatedAt: timestamp("deduplicated_at", { withTimezone: true, mode: "string" }),
    /** When a reviewer last decided on it, so that reprocessing leaves it where they left it; null when none did. */
    reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "string" }),
  },
  (t) => [
    index("incident_location_idx").using("gist", t.location),
    // Changing the taxonomy codes changes this constraint: regenerate the migration with `pnpm -F @habitat/db generate`.
    check("incident_crime_type_check", sql`${t.crimeType} IN (${crimeTypeCodes})`),
    check("incident_status_check", sql`${t.status} IN ('confirmed', 'pending_review', 'dismissed')`),
    // The pipeline's own codes (apps/pipeline/src/incidents/domain/extraction.ts): changing them changes these.
    check(
      "incident_location_precision_check",
      sql`${t.locationPrecision} IN ('address', 'intersection', 'street', 'neighborhood', 'none')`,
    ),
    check("incident_vehicle_check", sql`${t.vehicle} IN ('car', 'motorcycle')`),
    check(
      "incident_review_reason_check",
      sql`${t.reviewReason} IN ('other_type', 'unconfirmed_cause', 'possible_duplicate', 'unresolved_location', 'unknown_date')`,
    ),
    check("incident_dismissal_reason_check", sql`${t.dismissalReason} IN ('outside_urban_area', 'ruled_out')`),
    check(
      "incident_geocoded_precision_check",
      sql`${t.geocodedPrecision} IN ('address', 'intersection', 'street', 'neighborhood', 'none')`,
    ),
    index("incident_crime_type_occurred_on_idx").on(t.crimeType, t.occurredOn),
  ],
);

/** Two Incidents a reviewer told apart, once per pair (`incident_id` is the lower id): they are never compared again. */
export const distinctIncidents = pgTable(
  "distinct_incident",
  {
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    otherId: uuid("other_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.incidentId, t.otherId] }),
    index("distinct_incident_other_idx").on(t.otherId),
    check("distinct_incident_order_check", sql`${t.incidentId} < ${t.otherId}`),
  ],
);

/** What the duplicate judge answered about each pair, by a hash of the question and the judge, so none is asked twice. */
export const duplicateVerdicts = pgTable(
  "duplicate_verdict",
  {
    questionHash: text("question_hash").primaryKey(),
    judge: text("judge").notNull(),
    /** same, different or unsure. */
    verdict: text("verdict").notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (t) => [check("duplicate_verdict_check", sql`${t.verdict} IN ('same', 'different', 'unsure')`)],
);

/**
 * What the geocoding services answered to each request, by a hash of it, so none is asked twice while its answer holds. It
 * is the answer as it came: what a geocoder reads in it is never stored.
 */
export const geocoderAnswers = pgTable("geocoder_answer", {
  requestHash: text("request_hash").primaryKey(),
  /** As it was sent, so that an operator can tell which service, and which of its servers, answered. */
  url: text("url").notNull(),
  status: integer("status").notNull(),
  body: text("body").notNull(),
  answeredAt: timestamp("answered_at", { withTimezone: true, mode: "string" }).notNull(),
});

/** The last moment reserved to send a request to each host whose pace every process of the pipeline shares. */
export const requestSlots = pgTable("request_slot", {
  host: text("host").primaryKey(),
  reservedFor: timestamp("reserved_for", { withTimezone: true, mode: "string" }).notNull(),
});

/** Origin of Publications the platform monitors (Fuente). */
export const sources = pgTable("source", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(),
});

/** A Source's channel (RSS, sitemap or ID walk), identified by its URL, with its own scan mark. */
export const feeds = pgTable("feed", {
  url: text("url").primaryKey(),
  sourceSlug: text("source_slug")
    .notNull()
    .references(() => sources.slug, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  schedule: text("schedule").notNull(),
  /** The kind's own settings (sections, start ID...), as configured. */
  options: jsonb("options").$type<Record<string, unknown>>().notNull(),
  /** Up to where the feed was scanned: a timestamp or an ID, as its reader defines it. */
  scannedUntil: text("scanned_until"),
  /** When the last scan that reached the end started; null while none has. */
  lastScannedAt: timestamp("last_scanned_at", { withTimezone: true, mode: "string" }),
});

/** An item emitted by a Source (Publicación), stored raw as it was fetched. */
export const publications = pgTable(
  "publication",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Normalized canonical URL: the Publication's key. */
    url: text("url").notNull().unique(),
    /** Normalized URL under which the feed listed it, so a rescan recognizes it without fetching. */
    discoveredUrl: text("discovered_url").notNull(),
    sourceSlug: text("source_slug")
      .notNull()
      .references(() => sources.slug),
    title: text("title"),
    publishedAt: timestamp("published_at", { withTimezone: true, mode: "string" }),
    content: text("content").notNull(),
    /** Whether only feeds that reach the history listed it: with no date, it cannot be told from an old one. */
    fromHistoricalFeed: boolean("from_historical_feed").notNull().default(false),
    fetchedAt: timestamp("fetched_at", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (t) => [index("publication_discovered_url_idx").on(t.discoveredUrl)],
);

/** The Publications that support each Incident. */
export const incidentPublications = pgTable(
  "incident_publication",
  {
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    publicationId: uuid("publication_id")
      .notNull()
      .references(() => publications.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.incidentId, t.publicationId] }), index("incident_publication_publication_idx").on(t.publicationId)],
);

/** How the LLM stages ended for a Publication; a Publication without a row is still waiting for them. */
export const publicationAssessments = pgTable(
  "publication_assessment",
  {
    publicationId: uuid("publication_id")
      .primaryKey()
      .references(() => publications.id, { onDelete: "cascade" }),
    /** filtered_out, discarded, extracted or failed. */
    outcome: text("outcome").notNull(),
    /** Taxonomy v1's discard reason, when discarded. */
    discardReason: text("discard_reason"),
    /** Why the model gave no usable answer, when failed; such a Publication is reprocessed by hand. */
    failure: text("failure"),
    provenance: jsonb("provenance").$type<Provenance>().notNull(),
    assessedAt: timestamp("assessed_at", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    check("publication_assessment_outcome_check", sql`${t.outcome} IN ('filtered_out', 'discarded', 'extracted', 'failed')`),
    check(
      "publication_assessment_discard_reason_check",
      sql`${t.discardReason} IN ('not_crime', 'aggregate', 'statistics', 'opinion', 'no_locatable_incident', 'road_accident', 'excluded_by_taxonomy', 'other')`,
    ),
  ],
);

/**
 * The Message Batches sent, so a run that dies while waiting for one is followed by another that takes it up
 * instead of paying for it again. A row is written before its batch is sent, so a batch the provider may have
 * created without us hearing its id leaves a trace.
 */
export const llmBatches = pgTable(
  "llm_batch",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The provider's id; null until it confirms the batch. */
    batchId: text("batch_id").unique(),
    stage: text("stage").notNull(),
    model: text("model").notNull(),
    /** The budget its cost counts against, as in `llm_spend`. */
    budget: text("budget").notNull(),
    /** Whether its cost is in `llm_spend`: both are written in one transaction. */
    billed: boolean("billed").notNull().default(false),
    sentAt: timestamp("sent_at", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    check("llm_batch_budget_check", sql`${t.budget} IN ('monthly', 'backfill')`),
    check("llm_batch_stage_check", sql`${t.stage} IN ('filter', 'classify', 'extract', 'deduplicate')`),
  ],
);

/** The batch that carries each request, so a request is known whatever others it was sent with. */
export const llmBatchRequests = pgTable(
  "llm_batch_request",
  {
    /** Hash of the request; it is also its `custom_id` in the batch. */
    requestHash: text("request_hash").primaryKey(),
    llmBatchId: uuid("llm_batch_id")
      .notNull()
      .references(() => llmBatches.id, { onDelete: "cascade" }),
  },
  (t) => [index("llm_batch_request_llm_batch_idx").on(t.llmBatchId)],
);

/** Every model call's spend, by pipeline stage. */
export const llmSpend = pgTable(
  "llm_spend",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** filter, classify, extract or deduplicate. */
    stage: text("stage").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    /** What it counts against: the monthly ceiling, or the historical backfill's own one-off budget. */
    budget: text("budget").notNull().default("monthly"),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6, mode: "number" }).notNull(),
    spentAt: timestamp("spent_at", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    index("llm_spend_spent_at_idx").on(t.spentAt),
    check("llm_spend_budget_check", sql`${t.budget} IN ('monthly', 'backfill')`),
    check("llm_spend_stage_check", sql`${t.stage} IN ('filter', 'classify', 'extract', 'deduplicate')`),
  ],
);
