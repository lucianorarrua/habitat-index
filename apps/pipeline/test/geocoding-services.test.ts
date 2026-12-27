import { connect, type Db, schema, sql } from "@habitat/db";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { expectedErrorMessage } from "../src/cli-errors.ts";
import { geocodersFor, geocodingServices } from "../src/geocoders.ts";
import { sharedPace } from "../src/http/shared-pace.ts";
import { GeocodingHalt, locateWith, type LocationPrecision, rememberingAnswers } from "../src/incidents/index.ts";
import { photonServerFrom } from "../src/settings.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { recorded } from "./contracts/fixtures.ts";
import { testDatabaseUrl } from "./env.ts";
import { fakeHttp } from "./fake-http.ts";

const PUBLIC = "https://photon.komoot.io";
const LOCAL = "http://127.0.0.1:2322";
const DAY_MS = 24 * 60 * 60 * 1000;

const { db, close } = connect(testDatabaseUrl());
const http = fakeHttp();
let now: Date;
beforeEach(async () => {
  http.reset();
  now = new Date("2026-12-01T12:00:00Z");
  await db.execute(sql`TRUNCATE geocoder_answer, request_slot`);
});
afterAll(close);

const photonUrl = (fields: Record<string, string>, base = PUBLIC) =>
  `${base}/structured?${new URLSearchParams({ ...fields, city: "Santa Fe", state: "Santa Fe", countrycode: "AR", limit: "1" })}`;
const georefUrl = (direccion: string) =>
  `https://apis.datos.gob.ar/georef/api/direcciones?${new URLSearchParams({ direccion, localidad_censal: "Santa Fe", provincia: "Santa Fe", max: "1" })}`;
const NOTHING = JSON.stringify({ type: "FeatureCollection", features: [] });
const GEOREF_NOTHING = JSON.stringify({ cantidad: 0, total: 0, inicio: 0, direcciones: [] });

/** Locates as a run of the pipeline started now would: with nothing in memory. */
function locate(locationText: string, { photon, precision = "street", database = db }: { photon?: string; precision?: LocationPrecision; database?: Db } = {}) {
  const services = geocodingServices(database, { http: http.client, unpacedHttp: http.client, photon: photonServerFrom(photon), photonIntervalMs: 0, now: () => now });
  return locateWith(geocodersFor(GRAN_SANTA_FE, services), { locationText, neighborhood: null, locality: "Santa Fe", precision });
}

function serveStreetOnlyPhotonKnows(base = PUBLIC) {
  http.serve(georefUrl("Bulevar Gálvez"), GEOREF_NOTHING);
  http.serve(photonUrl({ street: "Bulevar Gálvez" }, base), recorded("photon-street.json"));
}

describe("the answers of the geocoding services", () => {
  it("are kept: locating a place again asks nothing, however it is spaced", async () => {
    serveStreetOnlyPhotonKnows();
    const first = await locate("Bulevar Gálvez");
    expect(first).toMatchObject({ geocoder: "photon", place: { precision: "street" } });
    expect(http.requests).toHaveLength(2);

    expect(await locate("Bulevar Gálvez")).toEqual(first);
    expect(await locate(" Bulevar   Gálvez ")).toEqual(first);

    expect(http.requests).toHaveLength(2);
  });

  it("are kept apart by capitals, which tell initials from a word", async () => {
    const answer = JSON.parse(recorded("georef-address.json").toString("utf8"));
    const [found] = answer.direcciones;
    const direcciones = [{ ...found, calle: { ...found.calle, nombre: "AV JUAN JOSE PASO" } }];
    // Georef repeats the street as it was asked, and "JJ" is only read as initials beside a word in lower case.
    for (const street of ["JJ PASO", "JJ Paso"]) {
      http.serve(georefUrl(`${street} 3200`), JSON.stringify({ ...answer, direcciones, parametros: { direccion: { calles: [street] } } }));
    }
    expect((await locate("JJ PASO 3200", { precision: "address" })).place).toBeNull();

    expect(await locate("JJ Paso 3200", { precision: "address" })).toMatchObject({ geocoder: "georef", place: { precision: "address" } });
  });

  it("are asked again once they expire, those that found nothing sooner", async () => {
    serveStreetOnlyPhotonKnows();
    await locate("Bulevar Gálvez");

    now = new Date(now.getTime() + 31 * DAY_MS);
    await locate("Bulevar Gálvez");
    expect(http.requests.slice(2)).toEqual([georefUrl("Bulevar Gálvez")]);

    now = new Date(now.getTime() + 150 * DAY_MS);
    await locate("Bulevar Gálvez");
    expect(http.requests.slice(3)).toEqual([georefUrl("Bulevar Gálvez"), photonUrl({ street: "Bulevar Gálvez" })]);
  });

  it("count as finding nothing when the place is a namesake in another town", async () => {
    http.serve(georefUrl("Pasaje Inexistente"), GEOREF_NOTHING);
    http.serve(photonUrl({ street: "Pasaje Inexistente" }), recorded("photon-other-city.json"));
    http.serve(photonUrl({}), NOTHING);
    await locate("Pasaje Inexistente");
    const asked = http.requests.length;

    now = new Date(now.getTime() + 31 * DAY_MS);
    await locate("Pasaje Inexistente");

    expect(http.requests.slice(asked)).toContain(photonUrl({ street: "Pasaje Inexistente" }));
  });

  it("are read with today's rules: one kept on another street places nothing, and asks nothing", async () => {
    // Kept as it came, as a version that did not compare the street would have used it.
    const url = photonUrl({ street: "Bulevar Gálvez" });
    http.serve(url, recorded("photon-other-street.json"));
    http.serve(georefUrl("Bulevar Gálvez"), GEOREF_NOTHING);
    http.serve(photonUrl({}), NOTHING);
    await rememberingAnswers(db, http.client, { found: () => true, now: () => now }).get(url);
    http.requests.length = 0;

    expect(await locate("Bulevar Gálvez")).toEqual({ place: null, deferred: false });

    expect(http.requests).not.toContain(url);
  });

  it.each([
    ["Photon", photonUrl({ street: "Bulevar Gálvez" }), "photon-other-street.json"],
    ["Georef", georefUrl("Bulevar Gálvez"), "georef-other-street.json"],
  ])("on another street, from %s, expire as those that found nothing", async (_, url, fixture) => {
    http.serve(georefUrl("Bulevar Gálvez"), GEOREF_NOTHING);
    http.serve(photonUrl({ street: "Bulevar Gálvez" }), NOTHING);
    http.serve(photonUrl({}), NOTHING);
    http.serve(url, recorded(fixture));
    expect((await locate("Bulevar Gálvez")).place).toBeNull();
    http.requests.length = 0;

    now = new Date(now.getTime() + 29 * DAY_MS);
    await locate("Bulevar Gálvez");
    expect(http.requests).toEqual([]);

    now = new Date(now.getTime() + 2 * DAY_MS);
    await locate("Bulevar Gálvez");
    expect(http.requests).toContain(url);
  });

  it("expire by what today's geocoder reads in them, not by what the one that asked did", async () => {
    http.serve("https://photon.test/", "{}");
    const readBy = (found: boolean) => rememberingAnswers(db, http.client, { found: () => found, now: () => now });
    await readBy(true).get("https://photon.test/");
    now = new Date(now.getTime() + 31 * DAY_MS);

    await readBy(true).get("https://photon.test/");
    expect(http.requests).toHaveLength(1);

    await readBy(false).get("https://photon.test/");
    expect(http.requests).toHaveLength(2);
  });

  it("are kept too when the service rejects the query for good", async () => {
    http.serve(georefUrl("Pasaje Rechazado"), "{}", 400);
    http.serve(photonUrl({ street: "Pasaje Rechazado" }), "{}", 400);
    http.serve(photonUrl({}), NOTHING);
    expect(await locate("Pasaje Rechazado")).toEqual({ place: null, deferred: false });
    const asked = http.requests.length;

    await locate("Pasaje Rechazado");

    expect(http.requests).toHaveLength(asked);
  });

  it.each([
    ["an error", 503, "down"],
    ["too many requests", 429, "slow down"],
    ["a refusal of this machine", 403, "blocked"],
    ["an address with no such service", 404, "not found"],
    ["a rejection that is not its own", 400, "<html>proxy</html>"],
    ["a page that is no answer", 200, "<html>maintenance</html>"],
    ["a JSON that is no answer", 200, `{"message":"maintenance"}`],
  ])("are not kept when the service fails with %s", async (_, status, body) => {
    http.serve(georefUrl("Bulevar Gálvez"), GEOREF_NOTHING);
    http.serve(photonUrl({ street: "Bulevar Gálvez" }), body, status);
    http.serve(photonUrl({}), NOTHING);
    expect(await locate("Bulevar Gálvez")).toEqual({ place: null, deferred: true });

    http.serve(photonUrl({ street: "Bulevar Gálvez" }), recorded("photon-street.json"));

    expect(await locate("Bulevar Gálvez")).toMatchObject({ geocoder: "photon", afterFailure: false });
  });
});

describe("a database that fails while locating", () => {
  /** The test database, with a Postgres setting that makes it fail. */
  function failingDatabase(setting: string, value: string) {
    const url = new URL(testDatabaseUrl());
    url.searchParams.set(setting, value);
    return connect(url.href);
  }

  it("stops it, rather than passing for a geocoder that is down, and says to run setup when the tables are missing", async () => {
    serveStreetOnlyPhotonKnows();
    const unmigrated = failingDatabase("search_path", "nowhere");

    const error = await locate("Bulevar Gálvez", { database: unmigrated.db }).catch((error: unknown) => error).finally(unmigrated.close);

    expect(expectedErrorMessage(error)).toMatch(/setup/);
    expect(http.requests).toEqual([]);
  });

  it("stops it too when an answer cannot be stored", async () => {
    serveStreetOnlyPhotonKnows();
    const readOnly = failingDatabase("default_transaction_read_only", "on");

    const error = await locate("Bulevar Gálvez", { database: readOnly.db }).catch((error: unknown) => error).finally(readOnly.close);

    expect(error).toBeInstanceOf(GeocodingHalt);
    expect(expectedErrorMessage(error)).toBeUndefined();
  });

  it("stops it too when no turn can be reserved", async () => {
    const unmigrated = failingDatabase("search_path", "nowhere");

    const error = await sharedPace(unmigrated.db, http.client).get(photonUrl({})).catch((error: unknown) => error).finally(unmigrated.close);

    expect(error).toBeInstanceOf(GeocodingHalt);
    expect(expectedErrorMessage(error)).toMatch(/setup/);
    expect(http.requests).toEqual([]);
  });
});

describe("the pace against Photon", () => {
  const pacedHosts = async () => (await db.select({ host: schema.requestSlots.host }).from(schema.requestSlots)).map(({ host }) => host);

  it("is shared through the database when it is the public one", async () => {
    serveStreetOnlyPhotonKnows();

    await locate("Bulevar Gálvez");

    expect(await pacedHosts()).toEqual(["photon.komoot.io"]);
  });

  it("is not kept when it is local", async () => {
    serveStreetOnlyPhotonKnows(LOCAL);

    expect(await locate("Bulevar Gálvez", { photon: LOCAL })).toMatchObject({ geocoder: "photon" });

    expect(await pacedHosts()).toEqual([]);
  });
});

describe("the local Photon", () => {
  it("gets every request meant for Photon, even while it is down", async () => {
    await locate("Bulevar Gálvez", { photon: LOCAL });

    expect(http.requests.filter((url) => url.startsWith(LOCAL)).length).toBeGreaterThan(0);
    expect(http.requests.filter((url) => url.startsWith(PUBLIC))).toEqual([]);
  });

  it("keeps its answers apart from the public one's", async () => {
    serveStreetOnlyPhotonKnows();
    await locate("Bulevar Gálvez");
    serveStreetOnlyPhotonKnows(LOCAL);

    await locate("Bulevar Gálvez", { photon: LOCAL });

    expect(http.requests.at(-1)).toBe(photonUrl({ street: "Bulevar Gálvez" }, LOCAL));
  });
});

describe("PHOTON_URL", () => {
  it.each([
    [undefined, { baseUrl: PUBLIC, isLocal: false }],
    ["", { baseUrl: PUBLIC, isLocal: false }],
    ["http://localhost:2322/", { baseUrl: "http://localhost:2322", isLocal: true }],
    ["http://127.0.0.1:2322", { baseUrl: LOCAL, isLocal: true }],
    // Anything that is not this machine is someone else's server.
    ["https://photon.example.org/geo/", { baseUrl: "https://photon.example.org/geo", isLocal: false }],
  ])("%s", (setting, server) => {
    expect(photonServerFrom(setting)).toEqual(server);
  });

  it.each(["localhost:2322", "ftp://localhost", "photon", "http://localhost:2322/?a=1", "http://localhost:2322/?", "http://localhost:2322#"])("%s is refused", (setting) => {
    expect(() => photonServerFrom(setting)).toThrow(/PHOTON_URL/);
  });
});
