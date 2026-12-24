import { describe, expect, it } from "vitest";
import { mayBeSameCrime, merge } from "../src/incidents/domain/placement.ts";
import type { DedupIncident } from "../src/incidents/index.ts";

const incident = (overrides: Partial<DedupIncident>): DedupIncident => ({
  id: "a",
  crimeType: "robo",
  occurredOn: "2026-12-01",
  occurredOnApproximate: false,
  locationText: "barrio Sur",
  neighborhood: "Sur",
  localityHint: "Santa Fe",
  vehicle: null,
  title: "Robo",
  location: { longitude: -60.7, latitude: -31.633 },
  geocodedPrecision: "neighborhood",
  urbanArea: "gran-santa-fe",
  geocoder: "photon",
  status: "confirmed",
  reviewReason: null,
  dismissalReason: null,
  possibleDuplicateOf: null,
  ...overrides,
});

describe("merging a later report into an Incident", () => {
  it("adopts the later report's place whole when it is more precise: its point, locality, precision, urban area and geocoder", () => {
    const target = incident({ id: "target" });
    const incoming = incident({
      id: "incoming",
      locationText: "Moreno 3600",
      localityHint: "Santo Tomé",
      location: { longitude: -60.71, latitude: -31.64 },
      geocodedPrecision: "address",
      urbanArea: "other-area",
      geocoder: "georef",
    });

    expect(merge(target, incoming)).toMatchObject({
      locationText: "Moreno 3600",
      localityHint: "Santo Tomé",
      location: incoming.location,
      geocodedPrecision: "address",
      urbanArea: "other-area",
      geocoder: "georef",
    });
  });

  it("keeps its own place, urban area and geocoder when the later report is no more precise", () => {
    const target = incident({ id: "target", geocodedPrecision: "address", geocoder: "georef" });

    expect(merge(target, incident({ id: "incoming", urbanArea: "other-area" }))).toMatchObject({
      geocodedPrecision: "address",
      urbanArea: "gran-santa-fe",
      geocoder: "georef",
    });
  });

  describe("when only the less precise report names the locality", () => {
    const vague = incident({ id: "vague", locationText: "barrio Centro", localityHint: "Santo Tomé" });
    const precise = incident({ id: "precise", locationText: "Sarmiento 1200", localityHint: null, geocodedPrecision: "address" });

    it("keeps that locality with the later report's more precise place", () => {
      expect(merge(vague, precise)).toMatchObject({ locationText: "Sarmiento 1200", localityHint: "Santo Tomé" });
    });

    it("adds that locality to its own more precise place", () => {
      expect(merge(precise, vague)).toMatchObject({ locationText: "Sarmiento 1200", localityHint: "Santo Tomé" });
    });
  });

  it("learns the stolen vehicle from the later report when it did not know it, and otherwise keeps its own", () => {
    const theft = (overrides: Partial<DedupIncident>) => incident({ crimeType: "robo_vehiculo", ...overrides });
    const later = theft({ id: "incoming", vehicle: "motorcycle" });

    expect(merge(theft({ id: "target" }), later).vehicle).toBe("motorcycle");
    expect(merge(theft({ id: "target", vehicle: "car" }), later).vehicle).toBe("car");
  });

  it("takes no vehicle into an Incident that is not a vehicle theft", () => {
    const theft = incident({ id: "incoming", crimeType: "robo_vehiculo", vehicle: "motorcycle" });

    expect(merge(incident({ id: "target", crimeType: "robo_con_arma" }), theft).vehicle).toBeNull();
  });

  it("takes the more severe type with its title, but not from a death whose cause is not confirmed", () => {
    const target = incident({ id: "target", crimeType: "herido_arma_fuego", title: "Baleado" });
    const death = incident({ id: "incoming", crimeType: "homicidio", title: "Homicidio" });

    expect(merge(target, death)).toMatchObject({ crimeType: "homicidio", title: "Homicidio" });
    expect(merge(target, { ...death, status: "pending_review", reviewReason: "unconfirmed_cause" })).toMatchObject({
      crimeType: "herido_arma_fuego",
      title: "Baleado",
    });
  });
});

describe("whether two notes placed only on a street, kilometers apart, may tell one crime", () => {
  const onStreet = (locationText: string | null, neighborhood: string | null) =>
    incident({ locationText, neighborhood, geocodedPrecision: "street" });

  it.each([
    ["the same neighborhood, one with its prefix", onStreet("Lamadrid", "barrio Chalet"), onStreet("Jujuy", "Chalet"), true],
    ["the same neighborhood, abbreviated", onStreet("Lamadrid", "B° Chalet"), onStreet("Jujuy", "Barrio Chalet"), true],
    ["a neighborhood the other names in its place", onStreet("Lamadrid", "Chalet"), onStreet("vivienda en barrio Chalet", null), true],
    ["the same, the other way around", onStreet("B° Sur", null), onStreet("Jujuy", "barrio Sur"), true],
    ["different neighborhoods", onStreet("Lamadrid", "barrio Chalet"), onStreet("Jujuy", "barrio Sur"), false],
    ["no neighborhood at all", onStreet("Lamadrid", null), onStreet("Jujuy", null), false],
    ["a prefix with no name", onStreet("Lamadrid", "barrio "), onStreet("barrio Sur", null), false],
    ["only common words", onStreet("ruta 1, pasaje 5", null), onStreet("Ruta 11, pasaje 9, bulevar", null), false],
  ])("%s", (_, a, b, expected) => {
    expect(mayBeSameCrime(a, b, 9000)).toBe(expected);
    expect(mayBeSameCrime(b, a, 9000)).toBe(expected);
  });
});
