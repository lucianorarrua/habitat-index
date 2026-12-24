import type { ExportedIncident } from "@habitat/shared";
import { describe, expect, it } from "vitest";
import { formatSum, placeText, sumRangeText } from "../src/text.ts";

const place = (locationText: string | null, neighborhood: string | null) => placeText({ locationText, neighborhood } as ExportedIncident);

describe("the place of an Incident as the visitor reads it", () => {
  it.each([
    ["Barrio Sur", "Moreno 3600, Barrio Sur"],
    ["barrio sur", "Moreno 3600, barrio sur"],
    ["BARRIO SUR", "Moreno 3600, BARRIO SUR"],
    ["B° Chalet", "Moreno 3600, B° Chalet"],
    ["Bº Chalet", "Moreno 3600, Bº Chalet"],
    ["Candioti", "Moreno 3600, barrio Candioti"],
    ["Barriolandia", "Moreno 3600, barrio Barriolandia"],
    ["Belgrano", "Moreno 3600, barrio Belgrano"],
  ])("names the neighborhood %j with one prefix", (neighborhood, text) => {
    expect(place("Moreno 3600", neighborhood)).toBe(text);
  });

  it.each([
    ["Barrio Sur", "Barrio Sur"],
    ["barrio sur", "Barrio sur"],
    ["Candioti", "Barrio Candioti"],
  ])("names only the neighborhood %j when nothing else is known", (neighborhood, text) => {
    expect(place(null, neighborhood)).toBe(text);
  });
});

describe("a range of weighted sums", () => {
  it("has one decimal, with a comma, and is a single figure when both ends read the same", () => {
    expect(sumRangeText(7.24, 50.1)).toBe("7,2 a 50,1");
    expect(sumRangeText(12, 12)).toBe("12,0");
    expect(sumRangeText(12.01, 12.04)).toBe("12,0");
  });
});

describe("a weighted sum as the visitor reads it", () => {
  it.each([
    [7.2341, "7,2"],
    [50, "50,0"],
    [1234.56, "1.234,6"],
    [0.05, "0,1"],
    [0.049, "menos de 0,1"],
  ])("writes %d as %j", (value, text) => {
    expect(formatSum(value)).toBe(text);
  });
});
