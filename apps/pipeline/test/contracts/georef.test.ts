import { describe, expect, it } from "vitest";
import { georefGeocoder } from "../../src/incidents/index.ts";
import { fakeHttp } from "../fake-http.ts";
import { recorded } from "./fixtures.ts";

const API = "https://apis.datos.gob.ar/georef/api/direcciones";
const query = (direccion: string, localidad = "Santa Fe") =>
  `${API}?${new URLSearchParams({ direccion, localidad_censal: localidad, provincia: "Santa Fe", max: "1" })}`;

// Recorded from apis.datos.gob.ar/georef on 2026-12-23.
describe("Georef contract (recorded responses)", () => {
  const http = fakeHttp();
  http.serve(query("Javier de la Rosa 400"), recorded("georef-address.json"));
  http.serve(query("Bv. Gálvez y Rivadavia"), recorded("georef-intersection.json"));
  http.serve(query("Pasaje Inexistente 99999"), recorded("georef-empty.json"));
  // An avenue of Santo Tomé, asked in Santa Fe: Georef does not answer with the one next door.
  http.serve(query("7 de Marzo 2000"), recorded("georef-other-town.json"));
  // Without the province, Georef answers with the Sarmiento of Santo Tomé, Corrientes.
  http.serve(query("Sarmiento", "Santo Tomé"), recorded("georef-street.json"));
  const georef = georefGeocoder({ http: http.client, province: "Santa Fe", defaultLocality: "Santa Fe" });

  it("places an address, asking with the Publication's locality and its text cleaned up", async () => {
    const place = await georef.locate({
      locationText: "calle Javier de la Rosa al 400 (frente a la escuela)",
      neighborhood: "Guadalupe",
      locality: "Santa Fe",
      precision: "address",
    });

    expect(place).toEqual({ point: { longitude: -60.6689889138187, latitude: -31.6042964329097 }, precision: "address" });
  });

  it("places an intersection", async () => {
    const place = await georef.locate({ locationText: "Bv. Gálvez y Rivadavia", neighborhood: null, locality: "Santa Fe", precision: "intersection" });

    expect(place).toEqual({ point: { longitude: -60.7011136909791, latitude: -31.6361125526758 }, precision: "intersection" });
  });

  it("places a street in the town of the urban area's province, not in its namesake elsewhere", async () => {
    const place = await georef.locate({ locationText: "calle Sarmiento", neighborhood: null, locality: "Santo Tomé", precision: "street" });

    expect(place).toEqual({ point: { longitude: -60.791406878588, latitude: -31.656881521939454 }, precision: "street" });
  });

  it("asks for the configured main city when the Publication names no locality", async () => {
    const place = await georef.locate({ locationText: "Javier de la Rosa 400", neighborhood: null, locality: null, precision: "address" });

    expect(place?.precision).toBe("address");
  });

  it.each([
    ["an address it does not know", "Pasaje Inexistente 99999"],
    ["an address of another town", "7 de Marzo al 2000"],
  ])("answers null for %s, so the fallback tries", async (_case, locationText) => {
    expect(await georef.locate({ locationText, neighborhood: null, locality: "Santa Fe", precision: "address" })).toBeNull();
  });

  it("leaves neighborhoods and bare localities to the fallback, without asking", async () => {
    http.requests.length = 0;

    expect(await georef.locate({ locationText: "barrio Candioti", neighborhood: "Candioti", locality: "Santa Fe", precision: "neighborhood" })).toBeNull();
    expect(await georef.locate({ locationText: null, neighborhood: null, locality: "Recreo", precision: "none" })).toBeNull();
    expect(http.requests).toEqual([]);
  });

  it("fails when Georef is down, so the next geocoder tries", async () => {
    const down = fakeHttp();
    down.serve(query("Javier de la Rosa 400"), "error code: 521", 521);

    await expect(
      georefGeocoder({ http: down.client, province: "Santa Fe", defaultLocality: "Santa Fe" }).locate({ locationText: "Javier de la Rosa 400", neighborhood: null, locality: "Santa Fe", precision: "address" }),
    ).rejects.toThrow(/521/);
  });

  it.each([
    [429, "rate limited"],
    [408, "timed out"],
  ])("fails when Georef answers %i (%s), so the Incident is retried later", async (status) => {
    const busy = fakeHttp();
    busy.serve(query("Javier de la Rosa 400"), "{}", status);

    await expect(
      georefGeocoder({ http: busy.client, province: "Santa Fe", defaultLocality: "Santa Fe" }).locate({ locationText: "Javier de la Rosa 400", neighborhood: null, locality: "Santa Fe", precision: "address" }),
    ).rejects.toThrow(String(status));
  });

  it("answers null for a query it rejects for good (400), as for a place it does not know, so it is never retried", async () => {
    const strict = fakeHttp();
    strict.serve(query("Javier de la Rosa 400"), JSON.stringify({ errores: [{ mensaje: "Parámetro inválido" }] }), 400);

    expect(
      await georefGeocoder({ http: strict.client, province: "Santa Fe", defaultLocality: "Santa Fe" }).locate({ locationText: "Javier de la Rosa 400", neighborhood: null, locality: "Santa Fe", precision: "address" }),
    ).toBeNull();
  });
});
