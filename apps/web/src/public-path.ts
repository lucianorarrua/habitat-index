/** The path of something the web serves (`data/...`, `metodologia`), under the base path it was built for: `/`, or `/habitat-index/` on GitHub Pages. */
export const publicPath = (path = "") => `${import.meta.env.BASE_URL}${path}`;
