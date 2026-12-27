import { describe, expect, it } from "vitest";
import { geocodersFor } from "../src/geocoders.ts";
import { locateWith, type LocationPrecision, sameTown } from "../src/incidents/index.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { recorded } from "./contracts/fixtures.ts";
import { fakeHttp, NO_SUCH_PLACE } from "./fake-http.ts";

/** Gran Santa Fe's geocoders, with Georef and Photon finding only what a test serves. */
const http = fakeHttp({ unserved: NO_SUCH_PLACE });
const GEOREF = "https://apis.datos.gob.ar/georef/api/direcciones";
http.serve(
  `${GEOREF}?${new URLSearchParams({ direccion: "Las Baleares", localidad_censal: "Santo Tomé", provincia: "Santa Fe", max: "1" })}`,
  recorded("georef-street-baleares.json"),
);
const geocoders = geocodersFor(GRAN_SANTA_FE, { georef: http.client, photon: { http: http.client, baseUrl: "https://photon.test" } });
const locate = (locationText: string, precision: LocationPrecision, neighborhood: string | null = null, locality: string | null = "Santa Fe") =>
  locateWith(geocoders, { locationText, neighborhood, locality, precision });

describe("the places of Gran Santa Fe that notes name", () => {
  // The rounded points are those of the street, the hospital, the police station and the bridge on a map.
  it.each([
    ["vivienda en barrio Abasto", "neighborhood", "Abasto", "Santa Fe", [-60.744, -31.562]],
    ["parada de colectivos en barrio Abasto", "neighborhood", "Abasto", "Santa Fe", [-60.744, -31.562]],
    ["vivienda 122, barrio Favaloro de Colastiné", "neighborhood", "Favaloro", "Colastiné", [-60.605, -31.623]],
    ["casa 122 del barrio Favaloro, Colastiné", "address", "Favaloro", "Santa Fe", [-60.605, -31.623]],
    ["Samco de Santo Tomé", "neighborhood", null, "Santo Tomé", [-60.778, -31.679]],
    ["Comisaría 8ª", "neighborhood", null, "Santa Fe", [-60.675, -31.604]],
    ["letras corpóreas frente al Puente Colgante", "neighborhood", null, "Santa Fe", [-60.683, -31.64]],
    ["Imprenta Oficial, sobre avenida Peñaloza", "street", null, "Santa Fe", [-60.713, -31.616]],
  ] as const)("%s is placed as a neighborhood", async (text, precision, neighborhood, locality, [longitude, latitude]) => {
    const { place } = await locate(text, precision, neighborhood, locality);

    expect(place?.precision).toBe("neighborhood");
    expect(place!.point.longitude).toBeCloseTo(longitude, 2);
    expect(place!.point.latitude).toBeCloseTo(latitude, 2);
  });

  it("finds the street named after something that is no street", async () => {
    const place = await locate("complejo para eventos en inmediaciones de calle Las Baleares y el acceso a la autopista Santa Fe-Rosario", "intersection", null, "Santo Tomé");

    expect(place).toMatchObject({ geocoder: "georef", place: { precision: "street" } });
  });

  it.each([
    ["the Abasto of La Plata", "vivienda en Abasto", "Abasto", "Abasto, La Plata"],
    ["the Samco of another town", "Samco de Gálvez", null, "Gálvez"],
    ["a Favaloro with nothing of Colastiné", "barrio Favaloro", "Favaloro", "Santa Fe"],
    ["the Abasto of no named city", "vivienda en Abasto", "Abasto", "Abasto"],
    ["another police station", "Comisaría 18", null, "Santa Fe"],
  ])("does not take %s for one of them", async (_, text, neighborhood, locality) => {
    expect((await locate(text, "neighborhood", neighborhood, locality)).place).toBeNull();
  });
});

describe("whether two localities are one town", () => {
  it.each([
    ["Colastiné", "Santa Fe", true],
    ["COLASTINE", "Alto Verde", true],
    ["Santo Tomé, Santa Fe", "Santo Tomé", true],
    ["Santo Tomé", "Santa Fe", false],
    ["Santo Tomé, Corrientes", "Santo Tomé", false],
    ["Recreo", "Santa Fe", false],
    ["Abasto, La Plata", "Santa Fe", false],
  ])("%s and %s: %s", (a, b, expected) => {
    expect(sameTown(GRAN_SANTA_FE.cities, a, b)).toBe(expected);
    expect(sameTown(GRAN_SANTA_FE.cities, b, a)).toBe(expected);
  });
});
