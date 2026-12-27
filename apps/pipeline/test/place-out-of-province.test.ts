import { beforeEach, describe, expect, it } from "vitest";
import { georefGeocoder, photonGeocoder } from "../src/incidents/index.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { recorded } from "./contracts/fixtures.ts";
import { fakeHttp, NO_SUCH_PLACE } from "./fake-http.ts";
import { fakeLlm } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";
import { AIRE, scenario } from "./scenario.ts";

const API = "https://apis.datos.gob.ar/georef/api";
const llm = fakeLlm();
const http = fakeHttp({ unserved: NO_SUCH_PLACE });
const { province, mainLocality } = GRAN_SANTA_FE;
// The real geocoders, over Georef's recorded answers; Photon, with none, finds nothing.
const pipeline = usePipeline({
  llm: llm.stages,
  geocoders: [
    georefGeocoder({ http: http.client, province, defaultLocality: mainLocality }),
    photonGeocoder({ http: http.client, state: province, defaultLocality: mainLocality, baseUrl: "https://photon.test" }),
  ],
});
const { publish, settle } = scenario(pipeline);

const serve = (resource: string, params: Record<string, string>, fixture: string) =>
  http.serve(`${API}/${resource}?${new URLSearchParams(params)}`, recorded(fixture));

/** Serves what Georef answers when `direccion` is not in `locality` within the province, and what it knows of that locality. */
function serveLookup(direccion: string, locality: string, name: string, fixture: string) {
  serve("direcciones", { direccion, localidad_censal: locality, provincia: "Santa Fe", max: "1" }, `${fixture}-none.json`);
  serve("asentamientos", { nombre: name, provincia: "Santa Fe", max: "1" }, `${fixture}-in-santa-fe.json`);
}
const serveNamesakes = (name: string, fixture: string) =>
  serve("localidades-censales", { nombre: name, exacto: "true", campos: "nombre,departamento.nombre,provincia.nombre" }, `${fixture}-namesakes.json`);

beforeEach(async () => {
  llm.reset();
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
  await pipeline.loadSources([AIRE]);
});

describe("an Incident on a street of another province", () => {
  it("is dismissed as outside the urban area; one whose town may be of the province stays pending review", async () => {
    serveLookup("Colón 500", "Córdoba", "Córdoba", "georef-cordoba");
    serveNamesakes("Córdoba", "georef-cordoba");
    serve("direcciones", { direccion: "Colón 500", localidad_censal: "14014010", max: "1" }, "georef-cordoba-address.json");
    serveLookup("Belgrano 500", "Buenos Aires", "Ciudad Autónoma de Buenos Aires", "georef-buenos-aires");
    serveNamesakes("Ciudad Autónoma de Buenos Aires", "georef-buenos-aires");
    serve("direcciones", { direccion: "Belgrano 500", localidad_censal: "02000010", max: "1" }, "georef-buenos-aires-address.json");
    serveLookup("José G. Artigas", "Santo Tomé", "Santo Tomé", "georef-santo-tome");
    serveLookup("San Martín 500", "Alto Verde", "Alto Verde", "georef-alto-verde");
    serveNamesakes("Alto Verde", "georef-alto-verde");
    const reported = [
      ["cordoba", "Colón 500", "Córdoba", "address"],
      ["buenos-aires", "Belgrano 500", "Buenos Aires", "address"],
      ["santo-tome", "José G. Artigas", "Santo Tomé", "street"],
      ["alto-verde", "San Martín 500", "Alto Verde", "address"],
    ] as const;
    const urls = [];
    for (const [slug, locationText, localityHint, locationPrecision] of reported) {
      llm.script(slug, { incidents: [{ locationText, localityHint, locationPrecision, neighborhood: null }] });
      urls.push(await publish(slug, `Robo: ${slug}.`));
    }

    const incidents = await settle(urls);

    expect(Object.fromEntries(incidents.map((i) => [i.localityHint, [i.status, i.dismissalReason ?? i.reviewReason, i.provenance.geocoder ?? null]]))).toEqual({
      Córdoba: ["dismissed", "outside_urban_area", "georef"],
      "Buenos Aires": ["dismissed", "outside_urban_area", "georef"],
      "Santo Tomé": ["pending_review", "unresolved_location", null],
      "Alto Verde": ["pending_review", "unresolved_location", null],
    });
  });
});
