import { beforeEach, describe, expect, it } from "vitest";
import { GRAN_SANTA_FE_SOURCES, type Lt10IdWalkFeed, lt10IdWalkReader } from "../../src/sources/index.ts";
import { fakeHttp } from "../fake-http.ts";
import { recorded } from "./fixtures.ts";

const note = (id: number) => `https://www.lt10.com.ar/noticia/${id}--x`;

const feed: Lt10IdWalkFeed = {
  kind: "lt10-id-walk",
  url: "https://www.lt10.com.ar/noticia/{id}--x",
  schedule: "*/10 * * * *",
  startId: 515319,
  batchSize: 10,
  maxMisses: 3,
  sections: ["policiales", "judiciales", "locales"],
};

describe("LT10 ID walk reader contract (recorded responses)", () => {
  const http = fakeHttp();
  const reader = lt10IdWalkReader(http.client);

  beforeEach(() => {
    http.reset();
    // Any ID LT10 does not have answers 200 with a "Página no encontrada" page.
    for (let id = 515319; id <= 515330; id++) http.serve(note(id), recorded("lt10-not-found.html"));
    http.serve(note(515320), recorded("lt10-note-515320.html"));
  });

  it("walks the IDs from the start, keeps the notes of the configured sections with their page, and stops at the head", async () => {
    const { discovered, scannedUntil } = await reader.read(feed, null);

    expect(discovered).toEqual([
      {
        url: note(515320),
        title: "Atacaron a tiros a dos hombres en barrio Zaspe: hay detenidos",
        publishedAt: "2026-12-01T23:39:00.000Z",
        content: recorded("lt10-note-515320.html").toString("utf8"),
      },
    ]);
    // 515321-515323 are three misses in a row, and nothing exists 100 or 1000 IDs further: the walk
    // reached the newest note.
    expect(http.requests).toEqual([515319, 515320, 515321, 515322, 515323, 515423, 516323].map(note));
    expect(scannedUntil).toBe("515320");
  });

  it("resumes after the mark", async () => {
    await reader.read(feed, "515319");

    expect(http.requests[0]).toBe(note(515320));
  });

  it("walks past the notes of other sections without keeping them", async () => {
    const { discovered, scannedUntil } = await reader.read({ ...feed, sections: ["policiales"] }, null);

    expect(discovered).toEqual([]);
    expect(scannedUntil).toBe("515320");
  });

  it("keeps, as configured, the crime notes from before LT10 renamed its sections in 2026", async () => {
    const configured = GRAN_SANTA_FE_SOURCES.flatMap((source) => source.feeds).find((f) => f.kind === "lt10-id-walk")!;
    http.serve(note(462064), recorded("lt10-note-462064.html"));

    const { discovered } = await reader.read({ ...configured, startId: 462064, batchSize: 1 }, null);

    expect(discovered).toMatchObject([{ url: note(462064), title: 'El ladrón menos pensado: un "abuelo" entró a robar armado a una dietética', publishedAt: expect.stringMatching(/^2025-04-/) }]);
  });

  it("walks at most `batchSize` IDs per scan", async () => {
    const { scannedUntil } = await reader.read({ ...feed, batchSize: 2 }, null);

    expect(http.requests).toEqual([note(515319), note(515320)]);
    expect(scannedUntil).toBe("515320");
  });

  it("tells whether it reached the newest note or stopped at its limit", async () => {
    expect(await reader.read(feed, null)).toMatchObject({ reachedEnd: true });
    expect(await reader.read({ ...feed, batchSize: 2 }, null)).toMatchObject({ reachedEnd: false });
    // The limit falls among the misses: there may be a note right after.
    expect(await reader.read({ ...feed, batchSize: 4 }, null)).toMatchObject({ reachedEnd: false });
    expect(await reader.read({ ...feed, batchSize: 5 }, null)).toMatchObject({ reachedEnd: true });
  });

  it("fails when none of the pages it finds is a note, but not for a single odd one", async () => {
    http.serve(note(515320), "<html><title>LT10</title></html>");
    expect(await reader.read(feed, null)).toMatchObject({ scannedUntil: null, reachedEnd: true });

    http.serve(note(515321), "<html><title>LT10</title></html>");
    await expect(reader.read(feed, null)).rejects.toThrow(/none of the 2 pages/);

    http.serve(note(515322), recorded("lt10-note-515320.html"));
    expect(await reader.read(feed, null)).toMatchObject({ scannedUntil: "515322" });
  });

  it("keeps the mark at the last real note when pages that are not notes follow it, and fails while they go on", async () => {
    for (let id = 515321; id <= 515330; id++) http.serve(note(id), "<html><title>LT10</title></html>");

    expect(await reader.read(feed, null)).toMatchObject({ scannedUntil: "515320", reachedEnd: false });
    await expect(reader.read(feed, "515320")).rejects.toThrow(/none of the 10 pages from ID 515321 on is a note/);
  });

  it("keeps the mark when it finds nothing new", async () => {
    const { discovered, scannedUntil } = await reader.read(feed, "515320");

    expect(discovered).toEqual([]);
    expect(scannedUntil).toBe("515320");
  });

  it("walks past a gap of missing IDs in the history instead of taking it for the head", async () => {
    // A note 100 IDs further on means 515321-515323 were deleted, not yet to be published.
    http.serve(note(515423), recorded("lt10-note-515320.html"));

    expect(await reader.read(feed, "515320")).toMatchObject({ scannedUntil: "515323", reachedEnd: false });
  });
});
