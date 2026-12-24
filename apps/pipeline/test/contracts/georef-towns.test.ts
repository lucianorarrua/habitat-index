import { describe, expect, it } from "vitest";
import { georefTownGeocoder } from "../../src/incidents/index.ts";
import { GRAN_SANTA_FE } from "../../src/urban-areas/index.ts";
import { fakeHttp } from "../fake-http.ts";
import { recorded } from "./fixtures.ts";

const url = (resource: string, nombre: string, provincia?: string) =>
  `https://apis.datos.gob.ar/georef/api/${resource}?${new URLSearchParams({ nombre, exacto: "true", ...(provincia ? { provincia } : {}), campos: "nombre,centroide", max: "10" })}`;

// Recorded from apis.datos.gob.ar/georef on 2026-12-24.
describe("Georef contract: where a town is (recorded responses)", () => {
  const http = fakeHttp();
  http.serve(url("provincias", "Córdoba"), recorded("georef-towns-cordoba.json"));
  http.serve(url("provincias", "Ciudad Autónoma de Buenos Aires"), recorded("georef-towns-buenos-aires-city.json"));
  for (const name of ["Rosario", "La Plata", "Nogués", "Los Zapallos"]) http.serve(url("provincias", name), recorded("georef-towns-none.json"));
  http.serve(url("localidades", "Rosario"), recorded("georef-towns-rosario.json"));
  http.serve(url("localidades", "Rosario", "Santa Fe"), recorded("georef-towns-rosario.json"));
  http.serve(url("localidades", "La Plata"), recorded("georef-towns-la-plata.json"));
  const { province, cities } = GRAN_SANTA_FE;
  const towns = georefTownGeocoder({ http: http.client, province, cities });
  const locate = (locality: string | null, neighborhood: string | null = null) =>
    towns.locate({ locationText: null, neighborhood, locality, precision: "none" });

  it.each([
    ["Córdoba", -64],
    ["La Paz, Córdoba", -64],
    ["Ciudad de Buenos Aires", -58],
    ["Capital Federal", -58],
    ["Rosario", -61],
    ["ciudad de Rosario", -61],
    ["Rosario, Santa Fe", -61],
    ["Abasto, La Plata", -58],
  ])("%s is found, no finer than its locality", async (locality, longitude) => {
    const place = await locate(locality);

    expect(place?.precision).toBe("none");
    expect(Math.round(place!.point.longitude)).toBe(longitude);
  });

  it.each(["Santa Fe", "Santo Tomé", "Colastiné", "Colastiné, Santa Fe", "Abasto", "San Lorenzo", "barrio Abasto", null])(
    "%s may be of the urban area: it answers null without asking",
    async (locality) => {
      http.requests.length = 0;

      expect(await locate(locality)).toBeNull();
      expect(http.requests).toEqual([]);
    },
  );

  it.each([
    ["Rosario", "Rosario"],
    ["Rosario", "barrio Rosario"],
    ["Rosario", "B° ROSARIO"],
    ["Rosario, Santa Fe", "Rosario"],
  ])("does not trust a locality that is the Incident's own neighborhood: %s, %s", async (locality, neighborhood) => {
    http.requests.length = 0;

    expect(await locate(locality, neighborhood)).toBeNull();
    expect(http.requests).toEqual([]);
  });

  it.each([
    ["Villa Adelina, Santo Tomé", null],
    ["Villa Adelina (Santo Tomé)", null],
    ["Villa Adelina, Santo Tomé, Santa Fe", null],
    ["Villa Adelina, ciudad de Santa Fe", null],
    ["Las Heras, Santa Fe Capital", null],
    ["barrio Las Heras", "Las Heras"],
    ["B° Las Heras", null],
  ])("%s is in the urban area or a neighborhood of who knows where: it answers null without asking", async (locality, neighborhood) => {
    http.requests.length = 0;

    expect(await locate(locality, neighborhood)).toBeNull();
    expect(http.requests).toEqual([]);
  });

  it("fails when Georef is down, so the Incident waits for a later run", async () => {
    const down = fakeHttp();
    down.serve(url("provincias", "Rosario"), "error code: 521", 521);

    await expect(
      georefTownGeocoder({ http: down.client, province, cities }).locate({ locationText: null, neighborhood: null, locality: "Rosario", precision: "none" }),
    ).rejects.toThrow(/521/);
  });
});
