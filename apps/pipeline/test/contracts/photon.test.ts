import { describe, expect, it } from "vitest";
import { photonGeocoder } from "../../src/incidents/index.ts";
import { fakeHttp } from "../fake-http.ts";
import { recorded } from "./fixtures.ts";

const API = "https://photon.komoot.io";
const query = (fields: Record<string, string>, city = "Santa Fe") =>
  `${API}/structured?${new URLSearchParams({ ...fields, city, state: "Santa Fe", countrycode: "AR", limit: "1" })}`;

// Recorded from photon.komoot.io's structured endpoint on 2026-12-07.
describe("Photon contract (recorded responses)", () => {
  const http = fakeHttp();
  http.serve(query({ street: "Javier de la Rosa", housenumber: "400" }), recorded("photon-address.json"));
  http.serve(query({ street: "Bulevar Gálvez" }), recorded("photon-street.json"));
  http.serve(query({ district: "Candioti Norte" }), recorded("photon-neighborhood.json"));
  http.serve(query({}, "Recreo"), recorded("photon-locality.json"));
  // A street Photon does not know in Santa Fe: it answers its namesake in another town of the province.
  http.serve(query({ street: "Pasaje Inexistente", housenumber: "99999" }), recorded("photon-other-city.json"));
  const photon = photonGeocoder({ http: http.client, state: "Santa Fe", defaultLocality: "Santa Fe", baseUrl: API });

  it("places an address with a structured query, never free text", async () => {
    const place = await photon.locate({ locationText: "Javier de la Rosa al 400", neighborhood: null, locality: "Santa Fe", precision: "address" });

    expect(place).toEqual({ point: { longitude: -60.6688804, latitude: -31.6042403 }, precision: "address" });
  });

  it("places an intersection only as far as its first street", async () => {
    const place = await photon.locate({ locationText: "Bulevar Gálvez y Rivadavia", neighborhood: null, locality: "Santa Fe", precision: "intersection" });

    expect(place).toEqual({ point: { longitude: -60.7009494, latitude: -31.635982 }, precision: "street" });
  });

  // It knows no corners, so reading one here could only move the Incident to the other street: "Circunvalación" is kilometers long.
  it("is asked for the streets as they are worded when one is given near another", async () => {
    const locationText = "Circunvalación Oeste a la altura de calle Mendoza";
    const nothing = JSON.stringify({ type: "FeatureCollection", features: [] });
    for (const fields of [{ street: locationText }, { street: "Mendoza" }, {}] as Record<string, string>[]) http.serve(query(fields), nothing);
    http.requests.length = 0;

    await photon.locate({ locationText, neighborhood: null, locality: "Santa Fe", precision: "intersection" });

    expect(http.requests).toEqual([query({ street: locationText }), query({ street: "Mendoza" }), query({})]);
  });

  it("places a neighborhood", async () => {
    const place = await photon.locate({ locationText: "barrio Candioti Norte", neighborhood: "Candioti Norte", locality: "Santa Fe", precision: "neighborhood" });

    expect(place).toEqual({ point: { longitude: -60.6915746, latitude: -31.6328127 }, precision: "neighborhood" });
  });

  it("finds a bare locality, in the province's own town and not its namesake elsewhere", async () => {
    const place = await photon.locate({ locationText: null, neighborhood: null, locality: "Recreo", precision: "none" });

    expect(place).toEqual({ point: { longitude: -60.7354891, latitude: -31.4909067 }, precision: "none" });
  });

  it("refuses a result in another town and falls back to the locality", async () => {
    http.serve(query({}), JSON.stringify({ type: "FeatureCollection", features: [] }));

    const place = await photon.locate({ locationText: "Pasaje Inexistente 99999", neighborhood: null, locality: "Santa Fe", precision: "address" });

    expect(place).toBeNull();
    expect(http.requests.slice(-2)).toEqual([query({ street: "Pasaje Inexistente", housenumber: "99999" }), query({})]);
  });

  it("takes a query it rejects for good (400) as no answer and tries the next, coarser one", async () => {
    http.serve(query({ street: "Rechazada", housenumber: "1" }), JSON.stringify({ message: "bad request" }), 400);

    const place = await photon.locate({ locationText: "Calle Rechazada 1", neighborhood: "Candioti Norte", locality: "Santa Fe", precision: "address" });

    expect(place).toEqual({ point: { longitude: -60.6915746, latitude: -31.6328127 }, precision: "neighborhood" });
  });

  // Recorded on 2026-12-27: it answers with the closest name it knows, and has "La Guardia" only further down its list.
  describe("when it answers with another neighborhood", () => {
    const nowhereButTheTown = () => http.serve(query({}), JSON.stringify({ type: "FeatureCollection", features: [] }));

    it("refuses it, so that the Incident waits for a reviewer", async () => {
      http.serve(query({ district: "La Guardia" }), recorded("photon-other-neighborhood.json"));
      nowhereButTheTown();

      expect(await photon.locate({ locationText: "barrio La Guardia", neighborhood: "La Guardia", locality: "Santa Fe", precision: "neighborhood" })).toBeNull();
    });

    it("refuses a part of the one asked for: Candioti is also Candioti Sur", async () => {
      http.serve(query({ district: "Candioti" }), recorded("photon-neighborhood.json"));
      nowhereButTheTown();

      expect(await photon.locate({ locationText: "barrio Candioti", neighborhood: "Candioti", locality: "Santa Fe", precision: "neighborhood" })).toBeNull();
    });

    it("refuses one for a place that is no neighborhood", async () => {
      const locationText = "costanera de La Guardia";
      http.serve(query({ district: locationText }), recorded("photon-other-neighborhood.json"));
      nowhereButTheTown();

      expect(await photon.locate({ locationText, neighborhood: null, locality: "Santa Fe", precision: "neighborhood" })).toBeNull();
    });

    it("refuses one for a street, though it has the street's name", async () => {
      http.serve(query({ street: "Candioti Norte" }), recorded("photon-neighborhood.json"));
      nowhereButTheTown();

      expect(await photon.locate({ locationText: "calle Candioti Norte", neighborhood: null, locality: "Santa Fe", precision: "street" })).toBeNull();
    });

    it("takes the one that the place's own text names", async () => {
      const locationText = "vivienda en barrio Candioti Norte";
      http.serve(query({ district: locationText }), recorded("photon-neighborhood.json"));

      expect((await photon.locate({ locationText, neighborhood: null, locality: "Santa Fe", precision: "neighborhood" }))?.precision).toBe("neighborhood");
    });
  });

  // Recorded on 2026-12-26: asked for a street it does not know by that name, Photon answers with another one of the town.
  describe("when it answers with another street", () => {
    const candioti = { neighborhood: "Candioti Norte", locality: "Santa Fe" };
    const inCandioti = { point: { longitude: -60.6915746, latitude: -31.6328127 }, precision: "neighborhood" };

    it("finds 1 de Mayo however the Publication writes its ordinal, and not 25 de Mayo", async () => {
      http.serve(query({ street: "1ro de Mayo", housenumber: "1600" }), recorded("photon-1ro-de-mayo.json"));
      http.serve(query({ street: "1 de Mayo", housenumber: "1600" }), recorded("photon-1-de-mayo.json"));

      const place = await photon.locate({ ...candioti, locationText: "1ro de Mayo al 1600, entre General López y Monseñor Zaspe", precision: "address" });

      expect(place).toEqual({ point: { longitude: -60.7135129, latitude: -31.6564718 }, precision: "address" });
    });

    it("refuses a door number on it", async () => {
      http.serve(query({ street: "Pasaje Lasaga", housenumber: "3900" }), recorded("photon-other-street.json"));

      expect(await photon.locate({ ...candioti, locationText: "Pasaje Lasaga al 3900", precision: "address" })).toEqual(inCandioti);
    });

    it("refuses the street and asks for the next one the text names", async () => {
      http.serve(query({ street: "Imprenta Oficial de la Provincia" }), recorded("photon-no-street.json"));
      http.serve(query({ street: "Bulevar Gálvez" }), recorded("photon-street.json"));

      const place = await photon.locate({ ...candioti, locationText: "Imprenta Oficial de la Provincia, calle Bulevar Gálvez", precision: "street" });

      expect(place).toEqual({ point: { longitude: -60.7009494, latitude: -31.635982 }, precision: "street" });
    });

    it("refuses it as the answer for a neighborhood", async () => {
      http.serve(query({ district: "Lasaga" }), recorded("photon-other-street.json"));
      http.serve(query({}), JSON.stringify({ type: "FeatureCollection", features: [] }));

      expect(await photon.locate({ locationText: "barrio Lasaga", neighborhood: "Lasaga", locality: "Santa Fe", precision: "neighborhood" })).toBeNull();
    });
  });
});
