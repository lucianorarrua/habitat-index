import { describe, expect, it } from "vitest";
import { photonGeocoder } from "../../src/incidents/index.ts";
import { fakeHttp } from "../fake-http.ts";
import { recorded } from "./fixtures.ts";

const API = "https://photon.komoot.io/structured";
const query = (fields: Record<string, string>, city = "Santa Fe") =>
  `${API}?${new URLSearchParams({ ...fields, city, state: "Santa Fe", countrycode: "AR", limit: "1" })}`;

// Recorded from photon.komoot.io's structured endpoint on 2026-12-07.
describe("Photon contract (recorded responses)", () => {
  const http = fakeHttp();
  http.serve(query({ street: "Javier de la Rosa", housenumber: "400" }), recorded("photon-address.json"));
  http.serve(query({ street: "Bulevar Gálvez" }), recorded("photon-street.json"));
  http.serve(query({ district: "Candioti" }), recorded("photon-neighborhood.json"));
  http.serve(query({}, "Recreo"), recorded("photon-locality.json"));
  // A street Photon does not know in Santa Fe: it answers its namesake in another town of the province.
  http.serve(query({ street: "Pasaje Inexistente", housenumber: "99999" }), recorded("photon-other-city.json"));
  const photon = photonGeocoder({ http: http.client, state: "Santa Fe", defaultLocality: "Santa Fe" });

  it("places an address with a structured query, never free text", async () => {
    const place = await photon.locate({ locationText: "Javier de la Rosa al 400", neighborhood: null, locality: "Santa Fe", precision: "address" });

    expect(place).toEqual({ point: { longitude: -60.6688804, latitude: -31.6042403 }, precision: "address" });
  });

  it("places an intersection only as far as its first street", async () => {
    const place = await photon.locate({ locationText: "Bulevar Gálvez y Rivadavia", neighborhood: null, locality: "Santa Fe", precision: "intersection" });

    expect(place).toEqual({ point: { longitude: -60.7009494, latitude: -31.635982 }, precision: "street" });
  });

  it("places a neighborhood", async () => {
    const place = await photon.locate({ locationText: "barrio Candioti", neighborhood: "Candioti", locality: "Santa Fe", precision: "neighborhood" });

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
    http.serve(query({ street: "Calle Rechazada", housenumber: "1" }), JSON.stringify({ message: "bad request" }), 400);

    const place = await photon.locate({ locationText: "Calle Rechazada 1", neighborhood: "Candioti", locality: "Santa Fe", precision: "address" });

    expect(place).toEqual({ point: { longitude: -60.6915746, latitude: -31.6328127 }, precision: "neighborhood" });
  });
});
