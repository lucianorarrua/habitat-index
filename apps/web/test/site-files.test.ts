import { describe, expect, it } from "vitest";
import { DATA, HOUSING_COST_DATA, isExpected, NO_JEKYLL, PAGES } from "../scripts/site-files.ts";

describe("the files that can be published", () => {
  it.each([...PAGES, ...DATA, HOUSING_COST_DATA, NO_JEKYLL, "favicon.svg", "assets/main-BFWUjCdL.js", "assets/main-Dh5YW0iZ.css", "assets/asap-latin-wght-normal-C35zWjpn.woff2"])(
    "include %s",
    (file) => {
      expect(isExpected(file)).toBe(true);
    },
  );

  it.each([
    ["an environment file", ".env"],
    ["an environment file among the assets", "assets/.env"],
    ["a source map", "assets/main-BFWUjCdL.js.map"],
    ["a nested asset", "assets/nested/main.js"],
    ["an asset under another folder", "other/assets/main.js"],
    ["a script outside the assets", "main.js"],
    ["a nested page", "nested/index.html"],
    ["a copy of a page", "index.html.bak"],
    ["a copy of the data", "data/gran-santa-fe/incidents.json.bak"],
    ["another file next to the data", "data/gran-santa-fe/pending.json"],
    ["the data of another urban area", "data/rosario/incidents.json"],
    ["a file of listings", "data/gran-santa-fe/listings.json"],
    ["the data outside its folder", "incidents.json"],
  ])("leave out %s, %s", (_, file) => {
    expect(isExpected(file)).toBe(false);
  });
});
