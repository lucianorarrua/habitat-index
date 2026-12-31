import { describe, expect, it } from "vitest";
import { type Room, shiftByPage } from "../src/free-area.ts";

const ROOM: Room = { top: 119, height: 633, windowWidth: 390, windowHeight: 844 };

describe("how far the page moves what is on the map, whose centre stays in the middle of its room", () => {
  it("is half of the room that what is under it takes", () => {
    expect(shiftByPage(ROOM, { ...ROOM, height: 617 })).toBe(-8);
    expect(shiftByPage(ROOM, { ...ROOM, height: 649 })).toBe(8);
  });

  it("is half of what the bar over it takes, to the other side", () => {
    expect(shiftByPage(ROOM, { ...ROOM, top: 139, height: 613 })).toBe(10);
  });

  it("is nothing to undo when the window changes, as on turning a phone", () => {
    expect(shiftByPage(ROOM, { top: 66, height: 251, windowWidth: 844, windowHeight: 390 })).toBeUndefined();
    expect(shiftByPage(ROOM, { ...ROOM, height: 577, windowHeight: 788 })).toBeUndefined();
  });
});
