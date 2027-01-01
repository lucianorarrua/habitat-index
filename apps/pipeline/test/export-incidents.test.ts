import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type CrimeType, EXPORT_WINDOW_MONTHS, exportedIncidentSchema, exportedPublicationSchema, incidentExportSchema, isWithinMonths } from "@habitat/shared";
import { beforeEach, describe, expect, it } from "vitest";
import {
  type ExportableIncident,
  exportIncidents,
  fileExportTarget,
  type IncidentRepository,
  InvalidExport,
  UrbanAreaNotLoaded,
} from "../src/incidents/index.ts";
import { GRAN_SANTA_FE } from "../src/urban-areas/index.ts";
import { fakeGeocoder, PLACES } from "./fake-geocoder.ts";
import { fakeLlm } from "./fake-llm.ts";
import { usePipeline } from "./harness.ts";
import { AIRE, LIVED_IN_EVERYWHERE, scenario } from "./scenario.ts";

/** When every export of these tests runs, so that the window it covers does not move with the clock. */
const NOW = new Date("2026-12-24T15:00:00.000Z");

let target: string;
const llm = fakeLlm();
const georef = fakeGeocoder();
const pipeline = usePipeline({ exportDirectory: () => target, llm: llm.stages, geocoders: [georef.geocoder], now: () => NOW });
const { publish, settle } = scenario(pipeline);

beforeEach(async () => {
  target = await mkdtemp(join(tmpdir(), "habitat-export-"));
  llm.reset();
  georef.reset();
  await pipeline.loadUrbanArea(GRAN_SANTA_FE);
  await pipeline.loadCensus(GRAN_SANTA_FE.slug, LIVED_IN_EVERYWHERE);
  await pipeline.loadSources([AIRE, { slug: "uno", name: "Uno Santa Fe", type: "portal", feeds: [] }]);
});

async function readExport(slug: string) {
  return incidentExportSchema.parse(JSON.parse(await readFile(join(target, slug, "incidents.json"), "utf8")));
}

describe("export an urban area's Incidents", () => {
  it("writes the confirmed Incidents of the urban area with their detail and the Publications that support them", async () => {
    llm.script("kiosco", {
      incidents: [
        {
          crimeType: "robo_con_arma",
          title: "Asalto a un kiosco",
          locationText: "Bv. Gálvez y Rivadavia",
          neighborhood: "Candioti",
          locationPrecision: "intersection",
          daysBeforePublication: null,
          dateApproximate: true,
        },
      ],
    });
    georef.knows("Bv. Gálvez y Rivadavia", PLACES.downtownSantaFe, "intersection");
    // Both dates are approximate, so the model is asked; it says both notes tell the same robbery.
    llm.judgeSays("same");
    const aire = await publish("kiosco", "Asaltaron un kiosco.");
    const uno = "https://www.unosantafe.com.ar/policiales/kiosco-n1";
    await pipeline.storePublication({ url: uno, sourceSlug: "uno", publishedAt: "2026-12-02T12:00:00.000Z", content: "<p>Otro kiosco asaltado.</p>" });
    await settle([aire, uno]);

    await pipeline.exportIncidentsAndLayer("gran-santa-fe");

    const exported = await readExport("gran-santa-fe");
    expect(exported.urbanArea).toBe("gran-santa-fe");
    expect(exported.incidents).toEqual([
      {
        id: expect.any(String),
        crimeType: "robo_con_arma",
        occurredOn: "2026-12-01",
        occurredOnApproximate: true,
        title: "Asalto a un kiosco",
        locationText: "Bv. Gálvez y Rivadavia",
        neighborhood: "Candioti",
        locality: "Santa Fe",
        vehicle: null,
        geocodedPrecision: "intersection",
        isAnywhereOnStreet: false,
        coordinates: [...PLACES.downtownSantaFe],
        publications: [
          { url: aire, source: "Aire de Santa Fe", publishedOn: "2026-12-01" },
          { url: uno, source: "Uno Santa Fe", publishedOn: "2026-12-02" },
        ],
      },
    ]);
  });

  it("leaves out pending, dismissed and outside Incidents", async () => {
    llm.script("estafa", { incidents: [{ crimeType: "cuento_del_tio", locationText: "Moreno 3600" }] });
    llm.script("recreo", { incidents: [{ crimeType: "homicidio", locationText: "Brasil 1700", localityHint: "Recreo" }] });
    llm.script("accidente", { incidents: [{ crimeType: "homicidio", ruledOut: true, locationText: "Moreno 3600" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    georef.knows("Brasil 1700", PLACES.recreo);
    await settle([await publish("estafa", "Una estafa."), await publish("recreo", "En Recreo."), await publish("accidente", "Un accidente.")]);

    await pipeline.exportIncidentsAndLayer("gran-santa-fe");

    expect((await readExport("gran-santa-fe")).incidents).toEqual([]);
  });

  it("says the locality and the stolen vehicle as the Publications tell them, and null when none does", async () => {
    const moto = { crimeType: "robo_vehiculo", locationText: "Sarmiento 1200", localityHint: "Santo Tomé", vehicle: "motorcycle" };
    const unknown = { crimeType: "robo_vehiculo", locationText: "Moreno 3600", localityHint: null, vehicle: null };
    llm.script("moto", { incidents: [moto] });
    llm.script("vehiculo", { incidents: [unknown] });
    georef.knows("Sarmiento 1200", PLACES.santoTome);
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    await settle([await publish("moto", "Robaron una moto."), await publish("vehiculo", "Robaron un vehiculo.")]);

    await pipeline.exportIncidentsAndLayer("gran-santa-fe");

    const { incidents } = await readExport("gran-santa-fe");
    expect(Object.fromEntries(incidents.map((i) => [i.locationText, [i.locality, i.vehicle]]))).toEqual({
      "Sarmiento 1200": ["Santo Tomé", "motorcycle"],
      "Moreno 3600": [null, null],
    });
  });

  it("two reports merged into one say the locality of the place that was kept, and the vehicle that only one tells", async () => {
    llm.script("primera", {
      incidents: [{ crimeType: "robo_vehiculo", locationText: "barrio Centro", localityHint: null, locationPrecision: "neighborhood", vehicle: null }],
    });
    llm.script("segunda", { incidents: [{ crimeType: "robo_vehiculo", locationText: "Sarmiento 1200", localityHint: "Santo Tomé", vehicle: "motorcycle" }] });
    georef.knows("barrio Centro", PLACES.santoTome, "neighborhood");
    georef.knows("Sarmiento 1200", PLACES.santoTome);
    llm.judgeSays("same");
    await settle([await publish("primera", "Primera nota.")]);
    await settle([await publish("segunda", "Segunda nota.")]);

    await pipeline.exportIncidentsAndLayer("gran-santa-fe");

    expect((await readExport("gran-santa-fe")).incidents).toMatchObject([
      { locationText: "Sarmiento 1200", locality: "Santo Tomé", vehicle: "motorcycle", publications: [{}, {}] },
    ]);
  });

  it.each(["locality", "vehicle"])("rejects an Incident with no %s field: an unknown one is null, never left out", (field) => {
    const incident = {
      id: "1",
      crimeType: "robo_vehiculo",
      occurredOn: "2026-12-01",
      occurredOnApproximate: false,
      title: "Robo",
      locationText: null,
      neighborhood: null,
      locality: null,
      vehicle: null,
      geocodedPrecision: "address",
      isAnywhereOnStreet: false,
      coordinates: [-60.7, -31.633],
      publications: [{ url: "https://example.com/a", source: "Aire", publishedOn: "2026-12-01" }],
    };
    const without = Object.fromEntries(Object.entries(incident).filter(([key]) => key !== field));

    expect(exportedIncidentSchema.safeParse(incident).success).toBe(true);
    expect(exportedIncidentSchema.safeParse(without).success).toBe(false);
  });

  it("leaves out an Incident still waiting to be compared, as when the model that decides is down, until it is", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo", title: "Arrebato", locationText: "Moreno 3600" }] });
    llm.script("cartera", { incidents: [{ crimeType: "robo", title: "Cartera", locationText: "Moreno 3100" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    georef.knows("Moreno 3100", [-60.7, -31.6276]);
    llm.judgeSays(() => {
      throw new Error("provider outage");
    });
    const urls = [await publish("arrebato", "Un arrebato."), await publish("cartera", "Una cartera.", "2026-12-02")];
    await expect(settle(urls)).rejects.toThrow("provider outage");
    const titles = async () => (await pipeline.exportIncidentsAndLayer("gran-santa-fe")).incidents.map((i) => i.title);
    expect(await titles()).toEqual(["Arrebato"]);

    llm.judgeSays("different");
    await pipeline.placeIncidents();

    expect(await titles()).toEqual(["Arrebato", "Cartera"]);
  });

  it("one a reviewer confirms or places before it was compared is exported once the next run compares it", async () => {
    llm.script("estafa", { incidents: [{ crimeType: "cuento_del_tio", title: "Estafa", locationText: "Moreno 3600" }] });
    llm.script("descampado", { incidents: [{ crimeType: "robo", title: "Descampado", locationText: "un descampado" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    await pipeline.assessPublications([await publish("estafa", "Una estafa."), await publish("descampado", "Robo en un descampado.")]);
    await pipeline.geocodeIncidents();
    const idOf = Object.fromEntries((await pipeline.extractedIncidents()).map((i) => [i.title, i.id]));
    await pipeline.resolveIncident(idOf.Estafa!, { action: "confirm" });
    await pipeline.resolveIncident(idOf.Descampado!, { action: "locate", point: { longitude: -60.71, latitude: -31.64 } });
    const titles = async () => (await pipeline.exportIncidentsAndLayer("gran-santa-fe")).incidents.map((i) => i.title).sort();
    expect(await titles()).toEqual([]);

    await pipeline.placeIncidents();

    expect(await titles()).toEqual(["Descampado", "Estafa"]);
  });

  it("an Incident the extractor gave no title is titled with its crime type, rather than failing the whole export", async () => {
    llm.script("arrebato", { incidents: [{ crimeType: "robo", title: "", locationText: "Moreno 3600" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    await settle([await publish("arrebato", "Un arrebato.")]);

    await pipeline.exportIncidentsAndLayer("gran-santa-fe");

    expect((await readExport("gran-santa-fe")).incidents).toMatchObject([{ title: "Robo sin arma" }]);
  });

  it("leaves out an Incident older than the window, saying how many, and keeps it stored", async () => {
    llm.script("viejo", { incidents: [{ crimeType: "robo", title: "Viejo", locationText: "Moreno 3600" }] });
    llm.script("nuevo", { incidents: [{ crimeType: "robo", title: "Nuevo", locationText: "Moreno 3600" }] });
    georef.knows("Moreno 3600", PLACES.downtownSantaFe);
    await settle([await publish("viejo", "Un robo viejo.", "2024-11-01"), await publish("nuevo", "Un robo nuevo.")]);

    const { olderThanWindow } = await pipeline.exportIncidentsAndLayer("gran-santa-fe");

    expect(olderThanWindow).toBe(1);
    expect((await readExport("gran-santa-fe")).incidents.map((i) => i.title)).toEqual(["Nuevo"]);
    expect(await pipeline.extractedIncidents()).toMatchObject([{ title: "Viejo", status: "confirmed" }, { title: "Nuevo" }]);
  });

  it.each([
    ["the same day 24 months before is in", "2026-12-24T15:00:00.000Z", "2024-12-23", "2024-12-24"],
    ["the day is Santa Fe's, not UTC's", "2026-12-24T02:59:59.000Z", "2024-12-22", "2024-12-23"],
    ["a day the month lacks becomes its last one", "2028-02-29T15:00:00.000Z", "2026-02-27", "2026-02-28"],
    ["a leap day right before it is out", "2026-03-01T15:00:00.000Z", "2024-02-29", "2024-03-01"],
  ])("covers 24 months back from the export: %s", async (_rule, generatedAt, lastOut, firstIn) => {
    const on = (occurredOn: string, occurredOnApproximate: boolean): ExportableIncident => ({
      id: `${occurredOn} ${occurredOnApproximate ? "approximate" : "exact"}`,
      crimeType: "robo",
      occurredOn,
      occurredOnApproximate,
      title: "Robo",
      locationText: null,
      neighborhood: null,
      locality: null,
      vehicle: null,
      geocodedPrecision: "address",
      isAnywhereOnStreet: false,
      coordinates: { longitude: -60.7, latitude: -31.633 },
      publications: [{ url: "https://example.com/a", source: "Aire", publishedOn: occurredOn }],
    });
    const repo: IncidentRepository = {
      extracted: () => Promise.resolve([]),
      exportable: () => Promise.resolve([on(lastOut, false), on(lastOut, true), on(firstIn, false), on(firstIn, true)]),
    };

    const { incidents, olderThanWindow } = await exportIncidents(repo, fileExportTarget(() => target), () => Promise.resolve(null), () => new Date(generatedAt))("gran-santa-fe");

    // An approximate date counts as the day it is stored with.
    expect(incidents.map((i) => i.id)).toEqual([`${firstIn} exact`, `${firstIn} approximate`]);
    expect(olderThanWindow).toBe(2);
    // The web's longest period is the same rule, so it hides none of them.
    expect(incidents.every((i) => isWithinMonths(i.occurredOn, generatedAt, EXPORT_WINDOW_MONTHS))).toBe(true);
  });

  it("fails and writes nothing when the urban area is not loaded", async () => {
    await expect(pipeline.exportIncidentsAndLayer("rosario")).rejects.toThrow(UrbanAreaNotLoaded);
    expect(await readdir(target)).toEqual([]);
  });

  // The CHECK constraint keeps an invalid crime type out of PostGIS, so this case feeds the use case
  // from an in-memory repository: it still proves the export validates before writing.
  it("fails and writes nothing when the file does not match the shared schema", async () => {
    const invalid: ExportableIncident = {
      id: "1",
      crimeType: "nonexistent_type" as CrimeType,
      occurredOn: "2025-09-23",
      occurredOnApproximate: false,
      title: "Robo",
      locationText: null,
      neighborhood: null,
      locality: null,
      vehicle: null,
      geocodedPrecision: "address",
      isAnywhereOnStreet: false,
      coordinates: { longitude: -60.7, latitude: -31.633 },
      publications: [{ url: "https://example.com/a", source: "Aire", publishedOn: "2025-09-23" }],
    };
    const repoWithInvalidData: IncidentRepository = {
      extracted: () => Promise.resolve([]),
      exportable: () => Promise.resolve([invalid]),
    };
    const exportWithInvalidData = exportIncidents(repoWithInvalidData, fileExportTarget(() => target), () => Promise.resolve(null), () => NOW);

    await expect(exportWithInvalidData("gran-santa-fe")).rejects.toThrow(InvalidExport);
    expect(await readdir(target)).toEqual([]);
  });

  it("leaves out a Publication whose link is not http or https, and an Incident left with none, exporting the rest", async () => {
    const incident = (id: string, urls: string[]): ExportableIncident => ({
      id,
      crimeType: "robo",
      occurredOn: "2026-12-01",
      occurredOnApproximate: false,
      title: "Robo",
      locationText: null,
      neighborhood: null,
      locality: null,
      vehicle: null,
      geocodedPrecision: "address",
      isAnywhereOnStreet: false,
      coordinates: { longitude: -60.7, latitude: -31.633 },
      publications: urls.map((url) => ({ url, source: "Aire", publishedOn: "2026-12-01" })),
    });
    const bad = "javascript:alert(document.domain)//https://www.airedesantafe.com.ar/x";
    const repo: IncidentRepository = {
      extracted: () => Promise.resolve([]),
      exportable: () =>
        Promise.resolve([incident("mixed", ["https://www.airedesantafe.com.ar/a", bad]), incident("only-bad", [bad]), incident("good", ["http://example.com/b"])]),
    };
    const warnings: string[] = [];

    await exportIncidents(repo, fileExportTarget(() => target), () => Promise.resolve(null), () => NOW, (message) => warnings.push(message))("gran-santa-fe");

    expect((await readExport("gran-santa-fe")).incidents.map((i) => [i.id, i.publications.map((p) => p.url)])).toEqual([
      ["mixed", ["https://www.airedesantafe.com.ar/a"]],
      ["good", ["http://example.com/b"]],
    ]);
    expect(warnings).toHaveLength(3);
    expect(warnings.filter((w) => w.startsWith("Incident only-bad: left out of the export"))).toHaveLength(1);
  });

  it.each(["javascript:alert(1)", "data:text/html,hola", "ftp://example.com/a"])("never exports a Publication link the map should not open: %s", (url) => {
    const publication = { url, source: "Aire", publishedOn: "2025-09-23" };

    expect(exportedPublicationSchema.safeParse(publication).success).toBe(false);
    expect(exportedPublicationSchema.safeParse({ ...publication, url: "https://example.com/a" }).success).toBe(true);
  });
});
