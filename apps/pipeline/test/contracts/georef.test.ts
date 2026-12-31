import { describe, expect, it } from "vitest";
import type { HttpClient } from "../../src/http/http-client.ts";
import { georefGeocoder } from "../../src/incidents/index.ts";
import { fakeHttp } from "../fake-http.ts";
import { recorded } from "./fixtures.ts";

const API = "https://apis.datos.gob.ar/georef/api";
const url = (resource: string, params: Record<string, string>) => `${API}/${resource}?${new URLSearchParams(params)}`;
const query = (direccion: string, localidad = "Santa Fe") =>
  url("direcciones", { direccion, localidad_censal: localidad, provincia: "Santa Fe", max: "1" });
/** The search for anything of the province with a similar name. */
const inProvince = (nombre: string) => url("asentamientos", { nombre, provincia: "Santa Fe", max: "1" });
/** The search for the towns of the country with that very name. */
const namesakes = (nombre: string) =>
  url("localidades-censales", { nombre, exacto: "true", campos: "nombre,departamento.nombre,provincia.nombre" });
/** An address asked in one town by its id, with no province. */
const queryIn = (direccion: string, townId: string) => url("direcciones", { direccion, localidad_censal: townId, max: "1" });

const georefWith = (http: HttpClient) => georefGeocoder({ http, province: "Santa Fe", defaultLocality: "Santa Fe" });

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
  const georef = georefWith(http.client);

  it("places an address, asking with the Publication's locality and its text cleaned up", async () => {
    const place = await georef.locate({
      locationText: "calle Javier de la Rosa al 400 (frente a la escuela)",
      neighborhood: "Guadalupe",
      locality: "Santa Fe",
      precision: "address",
    });

    expect(place).toEqual({ point: { longitude: -60.6689889138187, latitude: -31.6042964329097 }, precision: "address" });
  });

  // Recorded on 2026-12-26. Georef finds nothing for "1ro", "1º", "1er" nor "Primero de Mayo".
  it.each(["1ro de Mayo", "1º de Mayo", "1er de Mayo", "Primero de Mayo"])("places an address on %j", async (street) => {
    http.serve(query("1 de Mayo 1600"), recorded("georef-1-de-mayo.json"));

    const place = await georef.locate({ locationText: `${street} al 1600`, neighborhood: null, locality: "Santa Fe", precision: "address" });

    expect(place).toEqual({ point: { longitude: -60.7135696279304, latitude: -31.6563529569694 }, precision: "address" });
  });

  // Recorded on 2026-12-26. Georef finds nothing for "calle 25 de Mayo 800".
  it("places an address on a street named after a date, asked without its \"calle\"", async () => {
    http.serve(query("25 de Mayo 800", "Calchaquí"), recorded("georef-25-de-mayo.json"));

    const place = await georef.locate({ locationText: "calle 25 de Mayo al 800", neighborhood: null, locality: "Calchaquí", precision: "address" });

    expect(place).toEqual({ point: { longitude: -60.2890330032524, latitude: -29.8863546281368 }, precision: "address" });
  });

  it("places a corner whose second street is a date", async () => {
    http.serve(query("General López y 9 de Julio"), recorded("georef-9-de-julio-corner.json"));

    const place = await georef.locate({ locationText: "General López y calle 9 de Julio", neighborhood: null, locality: "Santa Fe", precision: "intersection" });

    expect(place).toEqual({ point: { longitude: -60.7122692055907, latitude: -31.6565721530878 }, precision: "intersection" });
  });

  // Recorded on 2026-12-30. Georef finds nothing for "López y Planes e Iturraspe": it takes the first "y" for the corner's.
  it("places a corner of the street López y Planes", async () => {
    http.serve(query("López Planes e Iturraspe"), recorded("georef-lopez-y-planes-corner.json"));

    const place = await georef.locate({ locationText: "López y Planes e Iturraspe", neighborhood: null, locality: "Santa Fe", precision: "intersection" });

    expect(place).toEqual({ point: { longitude: -60.7136799743424, latitude: -31.6264969367511 }, precision: "intersection" });
  });

  // Recorded on 2026-12-28. Georef finds nothing for "Circunvalación Oeste y Mendoza".
  it("places a corner given by a street near another, at the corner and not along the ring road", async () => {
    http.serve(query("Circunvalación y Mendoza"), recorded("georef-ring-road-corner.json"));

    const place = await georef.locate({ locationText: "Circunvalación Oeste a la altura de calle Mendoza", neighborhood: null, locality: "Santa Fe", precision: "intersection" });

    expect(place).toEqual({ point: { longitude: -60.7406706805052, latitude: -31.6416789899681 }, precision: "intersection" });
  });

  it("asks for the street alone when it does not find the corner given by a street near another", async () => {
    http.serve(query("Sarmiento y Inexistente", "Santo Tomé"), recorded("georef-empty.json"));
    http.serve(inProvince("Santo Tomé"), recorded("georef-santo-tome-in-santa-fe.json"));

    const place = await georef.locate({ locationText: "Sarmiento, a la altura de Inexistente", neighborhood: null, locality: "Santo Tomé", precision: "intersection" });

    expect(place).toEqual({ point: { longitude: -60.791406878588, latitude: -31.656881521939454 }, precision: "street" });
  });

  it("places an intersection", async () => {
    const place = await georef.locate({ locationText: "Bv. Gálvez y Rivadavia", neighborhood: null, locality: "Santa Fe", precision: "intersection" });

    expect(place).toEqual({ point: { longitude: -60.7011136909791, latitude: -31.6361125526758 }, precision: "intersection" });
  });

  // Georef finds nothing for a corner with these words before it.
  it.each([
    "esquina de calles Bv. Gálvez y Rivadavia",
    "la intersección de Bv. Gálvez y calle Rivadavia",
    "inmediaciones de Bv. Gálvez y Rivadavia",
    "en el cruce de las calles Bv. Gálvez y Rivadavia",
    "Esquina Bv. Gálvez y Rivadavia",
  ])("asks only for the streets of %j", async (locationText) => {
    const place = await georef.locate({ locationText, neighborhood: null, locality: "Santa Fe", precision: "intersection" });

    expect(place?.precision).toBe("intersection");
  });

  // Recorded on 2026-12-26: Georef forgives typos, up to answering with another street.
  it("answers null for another street than the one asked, so the fallback tries", async () => {
    http.serve(query("Tomás"), recorded("georef-other-street.json"));

    expect(await georef.locate({ locationText: "calle Tomás", neighborhood: null, locality: null, precision: "street" })).toBeNull();
  });

  it("asks for the next street the text names when the first answer is another street", async () => {
    http.serve(query("Tomás"), recorded("georef-other-street.json"));
    http.serve(query("Javier de la Rosa 400"), recorded("georef-address.json"));

    const place = await georef.locate({ locationText: "Tomás, calle Javier de la Rosa al 400", neighborhood: null, locality: null, precision: "address" });

    expect(place?.precision).toBe("address");
  });

  it.each(["calle", "calle_cruce_1"])("answers null for a corner whose %s is another street", async (street) => {
    // Written by hand from the recorded corner: no recorded one has come so.
    const answer = JSON.parse(recorded("georef-intersection.json").toString("utf8"));
    answer.direcciones[0][street].nombre = "PJE ALBERDI";
    const corner = fakeHttp();
    corner.serve(query("Bv. Gálvez y Rivadavia"), JSON.stringify(answer));

    expect(
      await georefWith(corner.client).locate({ locationText: "Bv. Gálvez y Rivadavia", neighborhood: null, locality: "Santa Fe", precision: "intersection" }),
    ).toBeNull();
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

  it("answers null for an address it knows but gives no coordinates for", async () => {
    // Written by hand, not recorded: Georef's schema allows it, though no recorded answer has come so.
    const answer = JSON.parse(recorded("georef-address.json").toString("utf8"));
    answer.direcciones[0].ubicacion = { lat: null, lon: null };
    const unlocated = fakeHttp();
    unlocated.serve(query("Javier de la Rosa 400"), JSON.stringify(answer));

    expect(
      await georefWith(unlocated.client).locate({ locationText: "Javier de la Rosa 400", neighborhood: null, locality: "Santa Fe", precision: "address" }),
    ).toBeNull();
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
      georefWith(down.client).locate({ locationText: "Javier de la Rosa 400", neighborhood: null, locality: "Santa Fe", precision: "address" }),
    ).rejects.toThrow(/521/);
  });

  it.each([
    [429, "rate limited"],
    [408, "timed out"],
  ])("fails when Georef answers %i (%s), so the Incident is retried later", async (status) => {
    const busy = fakeHttp();
    busy.serve(query("Javier de la Rosa 400"), "{}", status);

    await expect(
      georefWith(busy.client).locate({ locationText: "Javier de la Rosa 400", neighborhood: null, locality: "Santa Fe", precision: "address" }),
    ).rejects.toThrow(String(status));
  });

  it("answers null for a query it rejects for good (400), as for a place it does not know, so it is never retried", async () => {
    const strict = fakeHttp();
    strict.serve(query("Javier de la Rosa 400"), JSON.stringify({ errores: [{ mensaje: "Parámetro inválido" }] }), 400);

    expect(
      await georefWith(strict.client).locate({ locationText: "Javier de la Rosa 400", neighborhood: null, locality: "Santa Fe", precision: "address" }),
    ).toBeNull();
  });
});

// Recorded from apis.datos.gob.ar/georef on 2026-12-23.
describe("Georef contract: a locality of another province (recorded responses)", () => {
  function cordoba() {
    const http = fakeHttp();
    http.serve(query("Colón 500", "Córdoba"), recorded("georef-cordoba-none.json"));
    http.serve(inProvince("Córdoba"), recorded("georef-cordoba-in-santa-fe.json"));
    http.serve(namesakes("Córdoba"), recorded("georef-cordoba-namesakes.json"));
    http.serve(queryIn("Colón 500", "14014010"), recorded("georef-cordoba-address.json"));
    return http;
  }
  const colon500 = { locationText: "Colón 500", neighborhood: null, locality: "Córdoba", precision: "address" } as const;

  it("places the address there, once the locality is known not to be of the province, looking the town up once", async () => {
    const http = cordoba();
    const georef = georefWith(http.client);

    const place = await georef.locate(colon500);
    await georef.locate(colon500);

    expect(place).toEqual({ point: { longitude: -64.18980331675, latitude: -31.4116292973498 }, precision: "address" });
    expect(http.requests).toEqual([
      query("Colón 500", "Córdoba"),
      inProvince("Córdoba"),
      namesakes("Córdoba"),
      queryIn("Colón 500", "14014010"),
      query("Colón 500", "Córdoba"),
      queryIn("Colón 500", "14014010"),
    ]);
  });

  it("knows the City of Buenos Aires by its common name", async () => {
    const http = fakeHttp();
    http.serve(query("Belgrano 500", "Buenos Aires"), recorded("georef-buenos-aires-none.json"));
    http.serve(inProvince("Ciudad Autónoma de Buenos Aires"), recorded("georef-buenos-aires-in-santa-fe.json"));
    http.serve(namesakes("Ciudad Autónoma de Buenos Aires"), recorded("georef-buenos-aires-namesakes.json"));
    http.serve(queryIn("Belgrano 500", "02000010"), recorded("georef-buenos-aires-address.json"));

    const place = await georefWith(http.client).locate({ locationText: "Belgrano 500", neighborhood: null, locality: "Buenos Aires", precision: "address" });

    expect(place).toEqual({ point: { longitude: -58.3733163091272, latitude: -34.6125547618377 }, precision: "address" });
  });

  it("answers null for a street it does not know in a town of the province, though its namesake elsewhere has one", async () => {
    const http = fakeHttp();
    // Santo Tomé, Corrientes, does have an Av. José G. Artigas.
    http.serve(query("José G. Artigas", "Santo Tomé"), recorded("georef-santo-tome-none.json"));
    http.serve(inProvince("Santo Tomé"), recorded("georef-santo-tome-in-santa-fe.json"));

    expect(
      await georefWith(http.client).locate({ locationText: "José G. Artigas", neighborhood: null, locality: "Santo Tomé", precision: "street" }),
    ).toBeNull();
    expect(http.requests).toEqual([query("José G. Artigas", "Santo Tomé"), inProvince("Santo Tomé")]);
  });

  it("answers null for a district of the main city given as the locality, though small towns elsewhere share its name", async () => {
    const http = fakeHttp();
    http.serve(query("San Martín 500", "Alto Verde"), recorded("georef-alto-verde-none.json"));
    http.serve(inProvince("Alto Verde"), recorded("georef-alto-verde-in-santa-fe.json"));
    http.serve(namesakes("Alto Verde"), recorded("georef-alto-verde-namesakes.json"));

    expect(
      await georefWith(http.client).locate({ locationText: "San Martín 500", neighborhood: null, locality: "Alto Verde", precision: "address" }),
    ).toBeNull();
    expect(http.requests).toEqual([query("San Martín 500", "Alto Verde"), inProvince("Alto Verde"), namesakes("Alto Verde")]);
  });

  it("does not look the main city up", async () => {
    const http = fakeHttp();
    http.serve(query("Pasaje Inexistente 99999"), recorded("georef-empty.json"));

    await georefWith(http.client).locate({ locationText: "Pasaje Inexistente 99999", neighborhood: null, locality: "Santa Fe", precision: "address" });

    expect(http.requests).toEqual([query("Pasaje Inexistente 99999")]);
  });

  it.each([
    ["in the province", inProvince("Córdoba")],
    ["elsewhere", namesakes("Córdoba")],
  ])("fails when the lookup of the locality %s fails, never placing it elsewhere, and asks again the next time", async (_where, lookup) => {
    const http = cordoba();
    http.serve(lookup, "error code: 521", 521);
    const georef = georefWith(http.client);

    await expect(georef.locate(colon500)).rejects.toThrow(/521/);
    expect(http.requests).not.toContain(queryIn("Colón 500", "14014010"));

    const recovered = cordoba();
    http.serve(lookup, (await recovered.client.get(lookup)).body);
    expect((await georef.locate(colon500))?.precision).toBe("address");
  });

  it.each([
    ["rejects the lookup in the province", inProvince("Córdoba"), "{}", 400],
    ["answers the lookup in the province with no count", inProvince("Córdoba"), "{}", 200],
    ["rejects the lookup elsewhere", namesakes("Córdoba"), "{}", 400],
    ["cuts the list of namesakes short", namesakes("Córdoba"), recorded("georef-cordoba-namesakes.json").toString("utf8").replace('"total":1', '"total":2'), 200],
  ])("answers null when Georef %s: that proves nothing", async (_case, lookup, body, status) => {
    const http = cordoba();
    http.serve(lookup, body, status);

    expect(await georefWith(http.client).locate(colon500)).toBeNull();
    expect(http.requests).not.toContain(queryIn("Colón 500", "14014010"));
  });
});
