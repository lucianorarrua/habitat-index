import { describe, expect, it } from "vitest";
import { DataDates } from "../src/data-dates.tsx";
import { read } from "./read-markup.ts";

const shown = (dates: { scannedOn?: string | null; readOn?: string; today?: string }) =>
  read(<DataDates scannedOn={dates.scannedOn} readOn={dates.readOn} today={dates.today ?? "2026-12-31"} />);

describe("how recent the data is", () => {
  it("says up to when the Incidents were searched and when the prices were read", () => {
    expect(shown({ scannedOn: "2026-12-31", readOn: "2026-12-26" })).toBe("Hechos al 31 dic · Precios al 26 dic | ");
  });

  it("says only that of the Incidents while there are no prices", () => {
    expect(shown({ scannedOn: "2026-12-05" })).toBe("Hechos al 5 dic | ");
  });

  it("gives the year of a date that is not of the current one", () => {
    expect(shown({ scannedOn: "2027-01-02", readOn: "2026-12-31", today: "2027-01-03" })).toBe("Hechos al 2 ene · Precios al 31 dic 2026 | ");
  });

  it("makes no date up for the Incidents when it is not known", () => {
    expect(shown({ scannedOn: null, readOn: "2026-12-26" })).toBe("Precios al 26 dic | ");
    expect(shown({ scannedOn: null })).toBe("");
  });
});
