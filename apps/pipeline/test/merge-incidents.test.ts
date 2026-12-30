import { describe, expect, it } from "vitest";
import { mayBeSameCrime, merge, mergeByReviewer, namePlaceInCommon } from "../src/incidents/domain/placement.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import type { DedupIncident } from "../src/incidents/index.ts";

const incident = (overrides: Partial<DedupIncident>): DedupIncident => ({
  id: "a",
  crimeType: "robo",
  occurredOn: "2026-12-01",
  occurredOnApproximate: false,
  locationText: "barrio Sur",
  neighborhood: "Sur",
  localityHint: "Santa Fe", locationPrecision: "neighborhood",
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

  describe("when a reviewer placed one of them", () => {
    const byReviewer = incident({ id: "reviewed", locationText: "barrio Roma", location: { longitude: -60.72, latitude: -31.63 }, geocodedPrecision: "neighborhood", geocoder: "reviewer" });
    const byGeocoder = incident({ id: "geocoded", locationText: "Moreno 3600", geocodedPrecision: "address", geocoder: "georef" });

    it.each([
      ["the one absorbed", byGeocoder, byReviewer],
      ["the one that stays", byReviewer, byGeocoder],
      ["the one absorbed, as precise as the other", { ...byGeocoder, geocodedPrecision: "neighborhood" as const }, byReviewer],
    ])("keeps the reviewer's place, though less precise: %s", (_, target, incoming) => {
      expect(merge(target, incoming)).toMatchObject({ locationText: "barrio Roma", location: byReviewer.location, geocodedPrecision: "neighborhood", geocoder: "reviewer" });
    });

    it("keeps the more precise one when a reviewer placed both, or its own when they tie", () => {
      const finer = { ...byGeocoder, geocoder: "reviewer" };

      expect(merge(byReviewer, finer)).toMatchObject({ locationText: "Moreno 3600" });
      expect(merge(finer, byReviewer)).toMatchObject({ locationText: "Moreno 3600" });
      expect(merge(byReviewer, { ...byReviewer, locationText: "barrio Sur" })).toMatchObject({ locationText: "barrio Roma" });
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

  it("follows the type it ends with: a more severe vehicle theft brings its vehicle, and a more severe other type drops it", () => {
    const theft = incident({ crimeType: "robo_vehiculo", vehicle: "motorcycle" });
    const minor = incident({ crimeType: "hurto" });
    const armed = incident({ crimeType: "robo_con_arma" });

    expect(merge(minor, theft)).toMatchObject({ crimeType: "robo_vehiculo", vehicle: "motorcycle" });
    expect(merge(theft, armed)).toMatchObject({ crimeType: "robo_con_arma", vehicle: null });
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

describe("merging an Incident into its possible duplicate", () => {
  const doubted = (id: string, possibleDuplicateOf: string | null) =>
    incident({ id, status: "pending_review", reviewReason: "possible_duplicate", possibleDuplicateOf });
  const inDoubtAbout = (id: string | null) => ({ status: "pending_review", reviewReason: "possible_duplicate", possibleDuplicateOf: id });

  it("confirms it, as that was its only doubt", () => {
    expect(merge(doubted("target", "incoming"), doubted("incoming", "target"))).toMatchObject({ status: "confirmed", reviewReason: null, possibleDuplicateOf: null });
  });

  it("confirms it too when only the other one points to it, and the one it might duplicate was dismissed", () => {
    expect(merge(doubted("target", null), doubted("incoming", "target"))).toMatchObject({ status: "confirmed", possibleDuplicateOf: null });
    expect(merge(doubted("target", null), doubted("incoming", "third"))).toMatchObject({ status: "pending_review", reviewReason: "possible_duplicate" });
  });

  it("leaves it pending for the other reason it had when the other one does not settle that either", () => {
    const unconfirmed = (id: string, other: string) => ({ ...doubted(id, other), reviewReason: "unconfirmed_cause" as const });

    expect(merge(unconfirmed("target", "incoming"), unconfirmed("incoming", "target"))).toMatchObject({ status: "pending_review", reviewReason: "unconfirmed_cause", possibleDuplicateOf: null });
  });

  describe("when one is a death of unconfirmed cause and the other tells the crime for sure", () => {
    const unconfirmed = (id: string, other: string | null) => ({ ...doubted(id, other), reviewReason: "unconfirmed_cause" as const });

    it("leaves only the doubt that the sure one has about a third, whichever absorbs the other", () => {
      expect(merge(unconfirmed("target", null), doubted("incoming", "third"))).toMatchObject(inDoubtAbout("third"));
      expect(merge(unconfirmed("target", "incoming"), doubted("incoming", "third"))).toMatchObject(inDoubtAbout("third"));
      expect(merge(doubted("target", "third"), unconfirmed("incoming", null))).toMatchObject(inDoubtAbout("third"));
    });

    it("leaves only its own doubt about a third", () => {
      expect(merge(unconfirmed("target", "third"), incident({ id: "incoming" }))).toMatchObject(inDoubtAbout("third"));
      expect(merge(unconfirmed("target", "third"), doubted("incoming", "another"))).toMatchObject(inDoubtAbout("third"));
    });

    it("confirms no cause by one whose possible duplicate was dismissed: a reviewer has yet to say it is a crime", () => {
      expect(merge(unconfirmed("target", null), doubted("incoming", null))).toMatchObject({ status: "pending_review", reviewReason: "unconfirmed_cause" });
    });
  });

  it("keeps the doubt either has about a third", () => {
    expect(merge(doubted("target", "third"), doubted("incoming", "target"))).toMatchObject(inDoubtAbout("third"));
    expect(merge(doubted("target", "incoming"), doubted("incoming", "third"))).toMatchObject(inDoubtAbout("third"));
  });

  it("settles no doubt about another one", () => {
    expect(merge(doubted("target", "third"), incident({ id: "incoming" }))).toMatchObject(inDoubtAbout("third"));
  });
});

describe("a reviewer merging into a death whose cause is not confirmed", () => {
  const death = incident({ id: "target", crimeType: "homicidio", title: "Hallazgo", status: "pending_review", reviewReason: "unconfirmed_cause" });
  const wounded = incident({ id: "incoming", crimeType: "herido_arma_fuego", title: "Baleado" });

  it("confirms it with the type and title of the confirmed Incident, though less severe", () => {
    expect(mergeByReviewer(death, wounded)).toMatchObject({ status: "confirmed", reviewReason: null, crimeType: "herido_arma_fuego", title: "Baleado" });
  });

  describe.each(["possible_duplicate", "unresolved_location"] as const)("and one pending only for %s", (reviewReason) => {
    const place = reviewReason === "unresolved_location" ? { location: null, geocodedPrecision: null } : {};
    const doubted = (crimeType: DedupIncident["crimeType"]) =>
      incident({ id: "incoming", crimeType, title: "Otro", status: "pending_review", reviewReason, ...place });

    it.each(["lesiones", "herido_arma_fuego"] as const)("takes its type and title, as nobody doubts its crime: %s", (crimeType) => {
      expect(mergeByReviewer(death, doubted(crimeType))).toMatchObject({ status: "confirmed", reviewReason: null, crimeType, title: "Otro" });
    });

    it.each(["lesiones", "herido_arma_fuego"] as const)("keeps that type the other way around: %s", (crimeType) => {
      expect(mergeByReviewer(doubted(crimeType), death)).toMatchObject({ status: "confirmed", reviewReason: null, crimeType, title: "Otro" });
    });

    it("takes its vehicle with its type", () => {
      expect(mergeByReviewer(death, { ...doubted("robo_vehiculo"), vehicle: "car" })).toMatchObject({ crimeType: "robo_vehiculo", vehicle: "car" });
    });

    it("stays pending on its location when neither has a place", () => {
      const noPlace = { location: null, geocodedPrecision: null };

      expect(mergeByReviewer({ ...death, ...noPlace }, { ...doubted("lesiones"), ...noPlace })).toMatchObject({
        status: "pending_review",
        reviewReason: "unresolved_location",
        crimeType: "lesiones",
      });
    });
  });

  it("follows the confirmed type in the vehicle too", () => {
    const theft = incident({ id: "incoming", crimeType: "robo_vehiculo", vehicle: "car" });
    const guessedTheft = { ...death, crimeType: "robo_vehiculo" as const, vehicle: "car" as const };

    expect(mergeByReviewer(death, theft)).toMatchObject({ crimeType: "robo_vehiculo", vehicle: "car" });
    expect(mergeByReviewer(guessedTheft, wounded)).toMatchObject({ crimeType: "herido_arma_fuego", vehicle: null });
  });

  it("keeps its own type and title, and stays pending, when the other's cause is not confirmed either", () => {
    const other = { ...death, id: "incoming", crimeType: "lesiones" as const, title: "Otro" };

    expect(mergeByReviewer(death, other)).toMatchObject({
      status: "pending_review",
      reviewReason: "unconfirmed_cause",
      crimeType: "homicidio",
      title: "Hallazgo",
    });
  });

  it("takes the confirmed type but stays pending while neither has a place", () => {
    const noPlace = { location: null, geocodedPrecision: null };

    expect(mergeByReviewer({ ...death, ...noPlace }, { ...wounded, ...noPlace })).toMatchObject({
      status: "pending_review",
      reviewReason: "unresolved_location",
      crimeType: "herido_arma_fuego",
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
    expect(mayBeSameCrime(GRAN_SANTA_FE.cities, a, b, 9000)).toBe(expected);
    expect(mayBeSameCrime(GRAN_SANTA_FE.cities, b, a, 9000)).toBe(expected);
  });
});

describe("whether two notes name a place in common", () => {
  const note = (locationText: string, neighborhood: string | null) => incident({ locationText, neighborhood });

  it.each([
    ["only a generic wording", note("vía pública, barrio Chalet", "Chalet"), note("vía pública, barrio Pompeya", "Pompeya"), false],
    ["only a generic wording, with the neighborhood just in the text", note("vía pública, barrio Chalet", null), note("vía pública, barrio Pompeya", null), false],
    ["an abandoned warehouse in each", note("galpón abandonado", "Chalet"), note("un galpón abandonado de barrio Pompeya", null), false],
    ["a building site in each, with no neighborhood", note("obra en construcción", null), note("una obra en construcción", null), false],
    ["one unlisted word, in different neighborhoods", note("la gomería", "Chalet"), note("una gomería", "Pompeya"), false],
    ["one unlisted word, in different neighborhoods of the text", note("gomería de barrio Chalet", null), note("gomería, B° Pompeya", null), false],
    ["a corner, though each gives another neighborhood", note("Lamadrid y Jujuy", "Chalet"), note("esquina de calles Lamadrid y Jujuy", "Sur"), true],
    ["a street, when only one gives the neighborhood", note("Arenales al 2300", "Chalet"), note("calle Arenales", null), true],
    ["a street, in a neighborhood and a part of it", note("Arenales al 2300", "Candioti"), note("calle Arenales", "Candioti Sur"), true],
    ["a neighborhood that the other gives in its place", note("casa 122 del barrio Favaloro, Colastiné", "Favaloro"), note("vivienda en el sector conocido como Favaloro, Colastiné Norte", "Colastiné Norte"), true],
  ])("%s", (_, a, b, expected) => {
    expect(namePlaceInCommon(a, b)).toBe(expected);
    expect(namePlaceInCommon(b, a)).toBe(expected);
  });
});
