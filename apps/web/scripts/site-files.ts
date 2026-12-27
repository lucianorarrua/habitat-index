/** The exported data the web cannot do without, as paths inside the build and inside `public/`. */
export const DATA = ["data/gran-santa-fe/incidents.json", "data/gran-santa-fe/security-layer.json", "data/gran-santa-fe/urban-area.json"] as const;
/** The housing cost Layer: without its file, the web shows only the security one. */
export const HOUSING_COST_DATA = "data/gran-santa-fe/housing-cost-layer.json";
export const PAGES = ["index.html", "metodologia.html"] as const;
/** Without it, Pages runs the files through Jekyll. */
export const NO_JEKYLL = ".nojekyll";

const FILES: readonly string[] = [...PAGES, ...DATA, HOUSING_COST_DATA, "favicon.svg", NO_JEKYLL];

/** Whether a file of the build, by its path inside it, is part of the web. The branch is public: a file nobody expected must not reach it. */
export const isExpected = (file: string): boolean => FILES.includes(file) || /^assets\/[^/]+\.(js|css|woff2)$/.test(file);
