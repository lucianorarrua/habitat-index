import { describe, expect, it } from "vitest";
import { type Choice, hasColours, onIndexOn, onLayerChange, type Panel, withPanel } from "../src/panels.ts";

const CELL = "88b24d36e7fffff";
const OTHER = "88b24d36e3fffff";
const cellPanel = (h3: string): Panel => ({ kind: "cell", h3 });
const INCIDENT: Panel = { kind: "incident", id: "1" };

/** To the security Layer with its index off, where a Cell has no panel, and back to the prices. */
const toSecurityOff = (choice: Choice, cell: string | undefined) => onLayerChange(choice, cell, false);
const toPrices = (choice: Choice, cell?: string) => onLayerChange(choice, cell, true);

describe("changing the Layer", () => {
  it("keeps the chosen Cell, whose panel is then that of the other one", () => {
    expect(onLayerChange({ panel: cellPanel(CELL) }, CELL, true).panel).toEqual(cellPanel(CELL));
  });

  it("turns a Zone into the Cell that was tapped, and closes what is not on the ground", () => {
    expect(toPrices({ panel: { kind: "zone", h3: CELL } }, CELL).panel).toEqual(cellPanel(CELL));
    expect(toPrices({ panel: INCIDENT }).panel).toBeUndefined();
  });

  it("brings the Cell back on returning to the prices from the security index turned off, which shows no panel for it", () => {
    const inSecurity = toSecurityOff({ panel: cellPanel(CELL) }, CELL);

    expect(inSecurity.panel).toBeUndefined();
    expect(toPrices(inSecurity).panel).toEqual(cellPanel(CELL));
  });

  it("still brings it back after a tap that had nothing to close", () => {
    const inSecurity = withPanel(toSecurityOff({ panel: cellPanel(CELL) }, CELL), undefined);

    expect(toPrices(inSecurity).panel).toEqual(cellPanel(CELL));
  });

  it("does not bring it back once something else was chosen, open or already closed", () => {
    const withIncident = withPanel(toSecurityOff({ panel: cellPanel(CELL) }, CELL), INCIDENT);

    expect(toPrices(withIncident).panel).toBeUndefined();
    expect(toPrices(withPanel(withIncident, undefined)).panel).toBeUndefined();
    expect(toPrices(withPanel(withIncident, cellPanel(OTHER)), OTHER).panel).toEqual(cellPanel(OTHER));
  });

  it("opens it in the security Layer when its index is turned on, unless something else was chosen", () => {
    const inSecurity = toSecurityOff({ panel: cellPanel(CELL) }, CELL);
    expect(onIndexOn(inSecurity)).toEqual({ panel: cellPanel(CELL) });

    const withIncident = withPanel(inSecurity, INCIDENT);
    expect(onIndexOn(withIncident)).toEqual({ panel: INCIDENT });
    expect(onIndexOn(withPanel(withIncident, undefined)).panel).toBeUndefined();
  });

  it.each(["failed", "loading"] as const)("keeps the Cell waiting while the security Layer is %s, though its index is on", (status) => {
    const inSecurity = onLayerChange({ panel: cellPanel(CELL) }, CELL, hasColours("security", true, status));

    expect(inSecurity.panel).toBeUndefined();
    expect(onLayerChange(inSecurity, undefined, hasColours("housing", true, status)).panel).toEqual(cellPanel(CELL));
  });

  it("shows a Cell's panel in the security Layer only with its index on and loaded", () => {
    expect(hasColours("security", true, "ready")).toBe(true);
    expect(hasColours("security", false, "ready")).toBe(false);
  });

  it("does not bring back one that was closed in the prices", () => {
    const back = toPrices(toSecurityOff({ panel: cellPanel(CELL) }, CELL));
    const closed = withPanel(back, undefined);

    expect(toPrices(toSecurityOff(closed, undefined)).panel).toBeUndefined();
  });
});
