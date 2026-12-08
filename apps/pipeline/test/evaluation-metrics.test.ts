import { describe, expect, it } from "vitest";
import type { GoldPublication } from "../src/evaluation/golden-set.ts";
import { extractorEndToEndMetrics, extractorMetrics, filterMetrics } from "../src/evaluation/metrics.ts";
import type { ExtractedIncident } from "../src/incidents/index.ts";

const publication = (id: string, incidents: number): GoldPublication => ({
  id,
  publication: { url: `https://example.com/${id}`, title: id, text: id, publishedOn: "2026-12-01" },
  discardReason: incidents === 0 ? "not_crime" : null,
  incidents: Array.from({ length: incidents }, () => ({
    crimeType: "robo",
    status: "confirmed",
    occurredOn: "2026-12-01",
    approximate: false,
    locationPrecision: "address",
    inUrbanArea: true,
  })),
});

const robbery: ExtractedIncident = {
  crimeType: "robo",
  occurredOn: "2026-12-01",
  occurredOnApproximate: false,
  locationText: "Bv. Gálvez al 1200",
  localityHint: "Santa Fe",
  neighborhood: "Candioti",
  locationPrecision: "address",
  title: "Arrebato",
  vehicle: null,
  status: "confirmed",
  reviewReason: null,
  dismissalReason: null,
};

// Two Publications with an Incident each, two without.
const gold = [publication("a", 1), publication("b", 1), publication("c", 0), publication("d", 0)];

describe("evaluation metrics", () => {
  it("the filter's precision is the share of what it lets through that has Incidents", () => {
    const metrics = filterMetrics(gold, [{ passes: true }, { passes: false }, { passes: true }, { passes: false }]);

    expect(metrics).toMatchObject({ recall: 0.5, precision: 0.5, dropRate: 0.5, passRate: 0.5, missed: ["b"] });
  });

  it("the extractor's end-to-end precision counts the Incidents it makes up from notes that report none", () => {
    const extracted = [[robbery], [robbery], [robbery, robbery], []];

    expect(extractorMetrics(gold.slice(0, 2), extracted.slice(0, 2))).toMatchObject({ recall: 1, precision: 1 });
    expect(extractorEndToEndMetrics(gold, extracted)).toEqual({ endToEndPrecision: 0.5, madeUpFrom: ["c"] });
  });

  it("a follow-up's report that rules a crime out is no extracted Incident: the golden set labels such a note no crime", () => {
    const ruledOut: ExtractedIncident = { ...robbery, status: "dismissed", dismissalReason: "ruled_out" };
    const extracted = [[robbery], [robbery], [ruledOut], []];

    expect(extractorEndToEndMetrics(gold, extracted)).toEqual({ endToEndPrecision: 1, madeUpFrom: [] });
  });
});
