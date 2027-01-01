import { describe, expect, it } from "vitest";
import { georefFound, georefStreetGeocoder, type LocationPrecision } from "../../src/incidents/index.ts";
import { GRAN_SANTA_FE } from "../../src/urban-areas/index.ts";
import { fakeHttp } from "../fake-http.ts";

const API = "https://apis.datos.gob.ar/georef/api";
const NONE = JSON.stringify({ total: 0, calles: [], direcciones: [] });

type Found = { streets: [string, string?]; number?: number; at: [number, number] };

/**
 * Georef as it answered on 2026-12-31, cut to what the geocoder reads: its lists of streets by the name asked, and what it
 * finds for each address. Anything else is not found.
 */
function georef(town: string, streets: Record<string, string[]>, addresses: Record<string, Found[]> = {}) {
  const http = fakeHttp({ unserved: { status: 200, body: Buffer.from(NONE) } });
  const params = { localidad_censal: town, provincia: "Santa Fe" };
  for (const [nombre, names] of Object.entries(streets)) {
    const calles = names.map((name) => ({ nombre: name, categoria: name.startsWith("PJE ") ? "PJE" : "CALLE", localidad_censal: { nombre: town } }));
    http.serve(`${API}/calles?${new URLSearchParams({ nombre, ...params, max: "20" })}`, JSON.stringify({ total: calles.length, calles }));
  }
  for (const [direccion, found] of Object.entries(addresses)) {
    const direcciones = found.map(({ streets: [one, other], number, at: [lon, lat] }) => ({
      altura: { valor: number ?? null },
      calle: { nombre: one },
      calle_cruce_1: { nombre: other ?? null },
      calle_cruce_2: { nombre: null },
      localidad_censal: { nombre: town },
      ubicacion: { lat, lon },
    }));
    http.serve(`${API}/direcciones?${new URLSearchParams({ direccion, ...params, max: "10" })}`, JSON.stringify({ total: found.length, direcciones }));
  }
  const geocoder = georefStreetGeocoder({ http: http.client, province: "Santa Fe", cities: GRAN_SANTA_FE.cities });
  return {
    http,
    locate: (locationText: string, precision: LocationPrecision = "address", { locality = town, neighborhood = null }: { locality?: string | null; neighborhood?: string | null } = {}) =>
      geocoder.locate({ locationText, neighborhood, locality, precision }),
  };
}

describe("a street looked up by Georef's own name for it", () => {
  it.each([
    ["avenida Beruti al 6400", { Beruti: ["BERUTI"] }, "BERUTI", 6400, [-60.739, -31.5827]],
    ["calle Juan Díaz de Solís al 3900", { "Solís": ["SOLIS"] }, "SOLIS", 3900, [-60.7201, -31.6285]],
    ["1ra Junta al 2.700, frente a la Caja de Jubilaciones", { "1 Junta": ["1 JUNTA"] }, "1 JUNTA", 2700, [-60.7084, -31.6476]],
    ["Pedro Díaz Colodrero al 3300", { Colodrero: ["COLODRERO"] }, "COLODRERO", 3300, [-60.7095, -31.6237]],
    ["hotel ubicado en la zona de Rivadavia al 2800", { Rivadavia: ["RIVADAVIA"] }, "RIVADAVIA", 2800, [-60.7031, -31.643]],
  ] as const)("places %j at its door", async (text, streets, name, number, at) => {
    const { locate } = georef("Santa Fe", streets as never, { [`${name} ${number}`]: [{ streets: [name], number, at: [...at] }] });

    expect(await locate(text)).toEqual({ point: { longitude: at[0], latitude: at[1] }, precision: "address" });
  });

  it.each([
    ["Escuela N° 76 Camila Cáceres Ballarini, Vieytes 5300", "Vieytes", "VIEYTES", 5300],
    ["Comisaría 3, Balcarce 1358", "Balcarce", "BALCARCE", 1358],
    ["local de venta de ropa al lado del quiosco, Gorriti al 5000", "Gorriti", "GORRITI", 5000],
    ["Puerta del hospital Mira y López, Blas Parera al 8400", "Blas Parera", "AV BLAS PARERA", 8400],
    ["galería La Macarena, Peatonal San Martín al 2900", "San Martín", "SAN MARTIN", 2900],
    ["galería Macarena (San Martín al 2900)", "San Martín", "SAN MARTIN", 2900],
    ["hall de ingreso de la Terminal de Ómnibus, Belgrano al 2.900", "Belgrano", "BELGRANO", 2900],
    ["Escuela N° 1321 Zapata Gollán, Beck Bernard al 8100", "Bernard", "L B BERNARD", 8100],
  ])("places %j at the address after the place's name", async (text, asked, name, number) => {
    const { locate } = georef("Santa Fe", { [asked]: [name] }, { [`${name} ${number}`]: [{ streets: [name], number, at: [-60.7, -31.6] }] });

    expect(await locate(text)).toMatchObject({ precision: "address" });
  });

  it.each([
    ["Seccional Primera, en 25 de Mayo y Primera Junta", { "25 de Mayo": ["25 DE MAYO"], "1 Junta": ["1 JUNTA"] }, "25 DE MAYO", "1 JUNTA"],
    ["complejo cultural La Redonda, Salvador del Carril y República de Siria", { "Salvador del Carril": ["SALVADOR DEL CARRIL"], "República de Siria": ["RCA DE SIRIA"] }, "SALVADOR DEL CARRIL", "RCA DE SIRIA"],
    ["Terminal de Ómnibus de Santa Fe, Hipólito Irigoyen y Belgrano", { "Hipólito Irigoyen": ["HIPOLITO YRIGOYEN"], Belgrano: ["BELGRANO"] }, "HIPOLITO YRIGOYEN", "BELGRANO"],
    ["inmediaciones de avenida Gorriti y República Dominicana", { Gorriti: ["GORRITI"], "República Dominicana": ["RCA DOMINICANA"] }, "GORRITI", "RCA DOMINICANA"],
    ["plazoleta de Quintana y Pasaje Lassaga", { Quintana: ["QUINTANA"], Lassaga: ["PJE LASSAGA"] }, "QUINTANA", "PJE LASSAGA"],
    ["avenida de Circunvalación Oeste y calle Mendoza", { "Circunvalación": ["AV CIRCUNVALACION"], Mendoza: ["MENDOZA"] }, "AV CIRCUNVALACION", "MENDOZA"],
  ])("places %j at its corner", async (text, streets, one, other) => {
    const { locate } = georef("Santa Fe", streets as never, { [`${one} y ${other}`]: [{ streets: [one, other], at: [-60.7, -31.6] }] });

    expect(await locate(text, "intersection")).toEqual({ point: { longitude: -60.7, latitude: -31.6 }, precision: "intersection" });
  });

  it.each([
    ["General José María Paz al 6500", "Paz", "AV GRL PAZ", 6500],
    ["Gral. José Paz al 6500", "Paz", "AV GRL PAZ", 6500],
    ["Lehmann al 100", "Lehmann", "GDOR LEHMANN", 100],
    ["Juan Pablo López al 2400", "López", "J P LOPEZ", 2400],
    ["Pablo López al 2400", "López", "J P LOPEZ", 2400],
    ["Cecilia Grierson al 2400", "Grierson", "C GRIERSON", 2400],
  ])("places %j at the door of the street with a title that it also says, or with no other first name or initials", async (text, asked, name, number) => {
    const { locate } = georef("Santa Fe", { [asked]: [name] }, { [`${name} ${number}`]: [{ streets: [name], number, at: [-60.7, -31.6] }] });

    expect(await locate(text)).toMatchObject({ precision: "address" });
  });

  it("places a corner on a street with a title, since the crossing tells which one it is", async () => {
    const { locate } = georef("Santa Fe", { Lehmann: ["GDOR LEHMANN"], Mendoza: ["MENDOZA"] }, { "GDOR LEHMANN y MENDOZA": [{ streets: ["GDOR LEHMANN", "MENDOZA"], at: [-60.7, -31.6] }] });

    expect(await locate("Rodolfo Lehmann y Mendoza", "intersection")).toMatchObject({ precision: "intersection" });
  });

  it("places a corner given in parentheses after the place", async () => {
    const streets = { "7 de Marzo": ["AV 7 DE MARZO"], "Luján": ["AV NUESTRA SENORA DEL LUJAN"] };
    const { locate } = georef("Santo Tomé", streets, { "AV 7 DE MARZO y AV NUESTRA SENORA DEL LUJAN": [{ streets: ["AV 7 DE MARZO", "AV NUESTRA SENORA DEL LUJAN"], at: [-60.764, -31.6666] }] });

    expect(await locate("a metros de las cinco esquinas (av. 7 de Marzo y Luján)", "intersection")).toMatchObject({ precision: "intersection" });
  });

  it("asks for the corner the other way round, as Georef needs for a name with a number", async () => {
    const { locate } = georef(
      "Santa Fe",
      { "Bartolomé Mitre": [], Mitre: ["MITRE", "PJE MITRE"], "Regimiento 12 de Infantería": ["REG 12 DE INFANTERIA"] },
      { "REG 12 DE INFANTERIA y MITRE": [{ streets: ["REG 12 DE INFANTERIA", "MITRE"], at: [-60.6803, -31.6008] }] },
    );

    expect(await locate("Bartolomé Mitre y Regimiento 12 de Infantería", "intersection")).toMatchObject({ precision: "intersection" });
  });

  it("takes the corner of the very streets among the others that Georef answers", async () => {
    const { locate } = georef("Santa Fe", { Sarmiento: ["SARMIENTO"], Alberti: ["ALBERTI", "ALBERDI"] }, {
      "SARMIENTO y ALBERTI": [
        { streets: ["SGT CABRAL", "ALBERDI"], at: [-60.6934, -31.6416] },
        { streets: ["SARMIENTO", "ALBERTI"], at: [-60.6835, -31.604] },
      ],
    });

    expect(await locate("Sarmiento y Alberti", "intersection")).toEqual({ point: { longitude: -60.6835, latitude: -31.604 }, precision: "intersection" });
  });

  it("looks for a street of Colastiné in its city", async () => {
    const { http, locate } = georef("Santa Fe", { Chanaes: ["CHANAES", "LOS CHANARES"] }, { "CHANAES 5300": [{ streets: ["CHANAES"], number: 5300, at: [-60.6158, -31.6355] }] });

    expect(await locate("Chanaes al 5300", "address", { locality: "Colastiné" })).toMatchObject({ precision: "address" });
    expect(http.requests.every((url) => url.includes("localidad_censal=Santa+Fe"))).toBe(true);
  });
});

describe("a bare \"Bulevar\", which in Santa Fe is Gálvez or Pellegrini", () => {
  const corner = (one: string, other: string): Record<string, Found[]> => ({ [`${one} y ${other}`]: [{ streets: [one, other], at: [-60.7, -31.6] }] });

  it.each([
    ["Boulevard y San Jerónimo", { "San Jerónimo": ["SAN JERONIMO"] }, corner("BV PELLEGRINI", "SAN JERONIMO")],
    ["Boulevard, casi Urquiza", { Urquiza: ["URQUIZA"] }, corner("BV PELLEGRINI", "URQUIZA")],
    ["intersección de Bulevar y Francia", { Francia: ["FRANCIA"] }, corner("BV PELLEGRINI", "FRANCIA")],
  ])("is placed at the only one that crosses the other street: %s", async (text, streets, addresses) => {
    expect(await georef("Santa Fe", streets as never, addresses).locate(text, "intersection")).toMatchObject({ precision: "intersection" });
  });

  it("is placed at the only one with that door", async () => {
    const { locate } = georef("Santa Fe", {}, { "BV PELLEGRINI 3500": [{ streets: ["BV PELLEGRINI"], number: 3500, at: [-60.7147, -31.633] }] });

    expect(await locate("Boulevard al 3500")).toMatchObject({ precision: "address" });
  });

  it("stays pending when both cross the other street", async () => {
    const { locate } = georef("Santa Fe", { Rivadavia: ["RIVADAVIA"] }, { ...corner("BV GALVEZ", "RIVADAVIA"), ...corner("BV PELLEGRINI", "RIVADAVIA") });

    expect(await locate("Bulevar y Rivadavia", "intersection")).toBeNull();
  });

  it("is neither of them in Santo Tomé", async () => {
    const { locate } = georef("Santo Tomé", { Francia: ["FRANCIA"] }, corner("BV PELLEGRINI", "FRANCIA"));

    expect(await locate("Bulevar y Francia", "intersection")).toBeNull();
  });
});

describe("a street that may be another one", () => {
  const door = (name: string, number: number): Record<string, Found[]> => ({ [`${name} ${number}`]: [{ streets: [name], number, at: [-60.7, -31.6] }] });

  it.each<[string, string, LocationPrecision, Record<string, string[]>, Record<string, Found[]>]>([
    ["a passage, when only a street has that name,", "pasaje Manuel Ruiz al 8100", "address", { "Manuel Ruiz": ["MANUEL RUIZ"] }, door("MANUEL RUIZ", 8100)],
    ["a passage that has only a part of the name", "Estanislao del Campo al 1200", "address", { Campo: ["PJE DEL CAMPO"] }, door("PJE DEL CAMPO", 1200)],
    ["one of two streets with that surname and that door", "Leiva al 4100", "address", { Leiva: ["MANUEL LEIVA", "GDOR LUCIANO LEIVA"] }, { ...door("MANUEL LEIVA", 4100), ...door("GDOR LUCIANO LEIVA", 4100) }],
    ["another street, when the one asked has no such door,", "Leiva al 4100", "address", { Leiva: ["LEIVA", "MANUEL LEIVA"] }, door("MANUEL LEIVA", 4100)],
    ["the namesake of another first name", "Juan Bautista Molina al 3200", "address", { Molina: ["TIRSO MOLINA"] }, door("TIRSO MOLINA", 3200)],
    ["the titled namesake of another first name", "Marcos Paz al 6500", "address", { Paz: ["AV GRL PAZ"] }, door("AV GRL PAZ", 6500)],
    ["the titled namesake of another first name and title", "Doctor Marcos Paz al 6500", "address", { Paz: ["AV GRL PAZ"] }, door("AV GRL PAZ", 6500)],
    ["a third street, when a titled one may be it,", "Estanislao López al 2400", "address", { "López": ["AV GRL LOPEZ", "J P LOPEZ"] }, { ...door("AV GRL LOPEZ", 2400), ...door("J P LOPEZ", 2400) }],
    ["the street of someone with other initials", "Estanislao López al 2400", "address", { "López": ["J P LOPEZ"] }, door("J P LOPEZ", 2400)],
    ["the street of someone with an initial that only sounds alike", "Santiago Grierson al 2400", "address", { Grierson: ["C GRIERSON"] }, door("C GRIERSON", 2400)],
    ["the street of someone with the same initials in another order", "Pablo Juan López al 2400", "address", { "López": ["J P LOPEZ"] }, door("J P LOPEZ", 2400)],
    ["another street, when one with other initials may be it,", "Estanislao López al 2400", "address", { "López": ["LOPEZ", "J P LOPEZ"] }, { ...door("LOPEZ", 2400), ...door("J P LOPEZ", 2400) }],
    ["one that is spelled alike", "Alberti al 400", "address", { Alberti: ["ALBERDI"] }, door("ALBERDI", 400)],
    ["a passage with no name", "Pasaje Público al 5900", "address", { "Público": ["PJE PUBLICO"] }, door("PJE PUBLICO", 5900)],
    ["a door at a distance", "a tres cuadras de la parroquia San Cayetano (Padre Genesio 1644)", "address", { "Padre Genesio": ["PADRE GENESIO"] }, door("PADRE GENESIO", 1644)],
    ["a street between two others", "plazoleta Haydee Guy de Vigo, San Martín entre Sylvestre Begnis y Entre Ríos", "intersection", { "Entre Ríos": ["ENTRE RIOS"], "Sylvestre Begnis": ["SYLVESTRE BEGNIS"] }, { "SYLVESTRE BEGNIS y ENTRE RIOS": [{ streets: ["SYLVESTRE BEGNIS", "ENTRE RIOS"], at: [-60.7, -31.6] }] }],
    ["the block between two parallel streets", "descampado entre las calles Domingo Silva y Luciano Molinas", "intersection", { "Domingo Silva": ["DOMINGO SILVA"], "Luciano Molinas": ["LUCIANO MOLINAS"] }, { "DOMINGO SILVA y LUCIANO MOLINAS": [{ streets: ["DOMINGO SILVA", "LUCIANO MOLINAS"], at: [-60.7, -31.6] }] }],
    ["a long road by its kilometer", "Ruta Provincial N° 1 km 7500", "address", { "Ruta 1": ["RUTA PCIAL 1"] }, door("RUTA PCIAL 1", 7500)],
  ])("is not taken for %s", async (_, text, precision, streets, addresses) => {
    expect(await georef("Santa Fe", streets, addresses).locate(text, precision)).toBeNull();
  });

  it("is not looked for when Georef has more streets of that name than it lists", async () => {
    const http = fakeHttp({ unserved: { status: 200, body: Buffer.from(NONE) } });
    const params = { localidad_censal: "Santa Fe", provincia: "Santa Fe" };
    http.serve(`${API}/calles?${new URLSearchParams({ nombre: "Leiva", ...params, max: "20" })}`, JSON.stringify({ total: 21, calles: [{ nombre: "LEIVA", localidad_censal: { nombre: "Santa Fe" } }] }));
    const geocoder = georefStreetGeocoder({ http: http.client, province: "Santa Fe", cities: GRAN_SANTA_FE.cities });

    expect(await geocoder.locate({ locationText: "Leiva al 4100", neighborhood: null, locality: "Santa Fe", precision: "address" })).toBeNull();
    expect(http.requests).toHaveLength(1);
  });

  it("is not placed when both corners of the same two streets lie far apart", async () => {
    const { locate } = georef("Santa Fe", { Mendoza: ["MENDOZA"], Rosas: ["ROSAS"] }, {
      "MENDOZA y ROSAS": [{ streets: ["MENDOZA", "ROSAS"], at: [-60.7, -31.6] }, { streets: ["MENDOZA", "ROSAS"], at: [-60.72, -31.6] }],
    });

    expect(await locate("Mendoza y Rosas", "intersection")).toBeNull();
  });

  it.each([null, "San Lorenzo", "Rosario"])("is not looked for with %j as the locality", async (locality) => {
    const { http, locate } = georef("Santa Fe", { Rivadavia: ["RIVADAVIA"] }, door("RIVADAVIA", 2800));

    expect(await locate("Rivadavia al 2800", "address", { locality })).toBeNull();
    expect(http.requests).toEqual([]);
  });

  it("is not asked for a place that names no door nor corner", async () => {
    const { http, locate } = georef("Santa Fe", { "Circunvalación": ["AV CIRCUNVALACION"] });

    expect(await locate("Circunvalación Oeste", "street")).toBeNull();
    expect(http.requests).toEqual([]);
  });
});

describe("an answer of Georef's, kept for later", () => {
  const url = `${API}/direcciones?${new URLSearchParams({ direccion: "SARMIENTO y ALBERTI", localidad_censal: "Santa Fe", provincia: "Santa Fe", max: "10" })}`;
  const answer = (...corners: [string, string][]) =>
    Buffer.from(
      JSON.stringify({
        total: corners.length,
        direcciones: corners.map(([one, other]) => ({ altura: { valor: null }, calle: { nombre: one }, calle_cruce_1: { nombre: other }, calle_cruce_2: { nombre: null }, ubicacion: { lat: -31.6, lon: -60.7 } })),
        parametros: { direccion: { calles: ["SARMIENTO", "ALBERTI"] } },
      }),
    );

  it("has the place when any of its addresses is on the streets asked, not only the first", () => {
    expect(georefFound(url, answer(["SGT CABRAL", "ALBERDI"], ["SARMIENTO", "ALBERTI"]))).toBe(true);
    expect(georefFound(url, answer(["SGT CABRAL", "ALBERDI"]))).toBe(false);
  });
});

it("gives its own name to what it places, which tells it from Georef asked as the Publication words it", () => {
  expect(georefStreetGeocoder({ http: fakeHttp().client, province: "Santa Fe", cities: [] }).name).toBe("georef-streets");
});
