import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../src/app.tsx";
import { MethodologyPage } from "../src/methodology-page.tsx";
import { Site } from "../src/site.tsx";
import { useExport } from "../src/use-export.ts";

vi.mock("../src/app.tsx", () => ({ App: vi.fn(() => null) }));
vi.mock("../src/methodology-page.tsx", () => ({ MethodologyPage: vi.fn(() => null) }));
vi.mock("../src/use-export.ts", () => ({ useExport: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// The map stays mounted under the methodology page: with a load of its own, it would not know that the other one tried again.
it.each([
  ["the map", "/", App],
  ["the methodology page", "/metodologia", MethodologyPage],
])("gives %s the only load of each Layer, and the way to try again", (_, pathname, page) => {
  const [layer, reload] = [{ status: "failed" } as const, () => {}];
  vi.mocked(useExport).mockReturnValue([layer, reload]);
  vi.stubGlobal("location", { pathname });

  renderToStaticMarkup(<Site urbanArea="gran-santa-fe" />);

  expect(vi.mocked(page).mock.lastCall![0]).toEqual({ urbanArea: "gran-santa-fe", layer, onReloadLayer: reload, housing: layer, onReloadHousing: reload });
});

it.each([
  ["the map", "/habitat-index/", App],
  ["the methodology page", "/habitat-index/metodologia", MethodologyPage],
  ["the methodology page", "/habitat-index/metodologia.html", MethodologyPage],
])("opens %s at %s when the web is published under a path", (_, pathname, page) => {
  vi.stubEnv("BASE_URL", "/habitat-index/");
  vi.mocked(useExport).mockReturnValue([{ status: "failed" }, () => {}]);
  vi.stubGlobal("location", { pathname });
  vi.mocked(page).mockClear();

  renderToStaticMarkup(<Site urbanArea="gran-santa-fe" />);

  expect(page).toHaveBeenCalledOnce();
});

it.each([
  ["is on its way", { status: "loading" } as const],
  ["was never exported", { status: "ready", data: null } as const],
])("offers no prices while their file %s", (_, load) => {
  vi.mocked(useExport).mockReturnValue([load, () => {}]);
  vi.stubGlobal("location", { pathname: "/" });

  renderToStaticMarkup(<Site urbanArea="gran-santa-fe" />);

  expect(vi.mocked(App).mock.lastCall![0].housing).toBeUndefined();
});
