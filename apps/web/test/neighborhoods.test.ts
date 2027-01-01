import type { ExportedIncident } from "@habitat/shared";
import { describe, expect, it } from "vitest";
import { inPeriod } from "../src/filters.ts";
import { groupByNeighborhood, neighborhoodKey, UNNAMED_KEY } from "../src/neighborhoods.ts";

const incident = (neighborhood: string | null, over: Partial<ExportedIncident> = {}): ExportedIncident => ({
  id: "1",
  crimeType: "robo",
  occurredOn: "2026-12-01",
  occurredOnApproximate: false,
  title: "Robo",
  locationText: null,
  neighborhood,
  locality: null,
  vehicle: null,
  geocodedPrecision: "neighborhood",
  isAnywhereOnStreet: false,
  coordinates: [-60.7, -31.6],
  publications: [{ url: "https://example.com/1", source: "Diario", publishedOn: "2026-12-01" }],
  ...over,
});

describe("whether two names are the same neighborhood", () => {
  it.each(["Barrio Candioti", "candioti", "CANDIOTI", "barrio candioti", "  Candioti ", "B° Candioti"])("takes %j for Candioti", (name) => {
    expect(neighborhoodKey(name)).toBe(neighborhoodKey("Candioti"));
  });

  it.each([
    ["Maria  Selva", "María Selva"],
    ["Barrio Sur", "sur"],
  ])("takes %j for %j", (one, other) => {
    expect(neighborhoodKey(one)).toBe(neighborhoodKey(other));
  });

  it.each([
    ["Candioti Norte", "Candioti"],
    ["Candioti Norte", "Candioti Sur"],
    ["Barriolandia", "landia"],
  ])("keeps %j apart from %j", (one, other) => {
    expect(neighborhoodKey(one)).not.toBe(neighborhoodKey(other));
  });
});

describe("the Incidents of each neighborhood", () => {
  const group = (incidents: ExportedIncident[], filtered = incidents) => groupByNeighborhood(incidents, filtered);

  it("puts each Incident without a mark in one neighborhood, whatever its spelling", () => {
    const { neighborhoods } = group([
      incident("Barrio Candioti", { id: "a" }),
      incident("candioti", { id: "b", geocodedPrecision: "street" }),
      incident("Candioti", { id: "c" }),
      incident("Candioti Norte", { id: "d" }),
    ]);
    expect(neighborhoods.map(({ name, withoutMark }) => [name, withoutMark.map(({ id }) => id)])).toEqual([
      ["Candioti", ["a", "b", "c"]],
      ["Candioti Norte", ["d"]],
    ]);
  });

  it("only counts the ones that have a mark", () => {
    const { neighborhoods } = group([
      incident("Roma", { id: "a", geocodedPrecision: "address" }),
      incident("barrio Roma", { id: "b", geocodedPrecision: "intersection" }),
      incident("Roma", { id: "c" }),
    ]);
    expect(neighborhoods).toMatchObject([{ name: "Roma", withMark: 2, withoutMark: [{ id: "c" }] }]);
  });

  it("goes from the latest to the oldest, and the neighborhoods alphabetically", () => {
    const { neighborhoods } = group([
      incident("Zaspe"),
      incident("Ángeles", { id: "old", occurredOn: "2026-01-05" }),
      incident("Ángeles", { id: "new", occurredOn: "2026-11-05" }),
      incident("Barrio Sur"),
      incident("Belgrano"),
    ]);
    expect(neighborhoods.map(({ name }) => name)).toEqual(["Ángeles", "Belgrano", "Sur", "Zaspe"]);
    expect(neighborhoods[0]!.withoutMark.map(({ id }) => id)).toEqual(["new", "old"]);
  });

  it("puts apart the ones that name no neighborhood", () => {
    const { neighborhoods, unnamed } = group([
      incident(null),
      incident(" "),
      incident("Barrio"),
      incident(null, { geocodedPrecision: "address" }),
      incident("Roma"),
    ]);
    expect(unnamed).toMatchObject({ key: UNNAMED_KEY, withMark: 1 });
    expect(unnamed.withoutMark).toHaveLength(3);
    expect(neighborhoods.map(({ name }) => name)).toEqual(["Roma"]);
  });

  it("counts what the filters leave, and keeps a neighborhood they empty, under the same name", () => {
    const all = [
      incident("María Selva", { id: "a", occurredOn: "2026-02-01" }),
      incident("María Selva", { id: "b", occurredOn: "2026-02-01" }),
      incident("maria selva", { id: "c", occurredOn: "2026-12-01" }),
      incident("Roma", { id: "d", occurredOn: "2026-02-01" }),
      incident(null, { id: "e", occurredOn: "2026-02-01" }),
    ];
    const { neighborhoods, unnamed } = group(all, inPeriod(all, "2026-12-24T12:00:00.000Z", 3));
    expect(neighborhoods.map(({ name, withoutMark }) => [name, withoutMark.length])).toEqual([
      ["María Selva", 1],
      ["Roma", 0],
    ]);
    expect(unnamed.withoutMark).toEqual([]);
  });

  it.each([
    [["centro"], "Centro"],
    [["Maria Selva", "María Selva"], "María Selva"],
    [["candioti norte", "Candioti Norte"], "Candioti Norte"],
  ])("shows %j as %j", (spellings, name) => {
    expect(group(spellings.map((spelling) => incident(spelling))).neighborhoods.map((one) => one.name)).toEqual([name]);
  });
});
