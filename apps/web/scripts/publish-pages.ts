/**
 * Publishes the web, with the data exported on this machine, on GitHub Pages: builds it for the path where Pages
 * serves it and pushes only the result to the `gh-pages` branch, as one more commit. The working tree, its index and
 * its branch are left as they were.
 *
 *   pnpm publish:pages
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { build } from "vite";

const WEB = join(import.meta.dirname, "..");
const BASE = "/habitat-index/";
const SITE_URL = `https://lucianorarrua.github.io${BASE}`;
const BRANCH = "refs/heads/gh-pages";
const DATA = ["incidents.json", "security-layer.json", "urban-area.json"].map((file) => `data/gran-santa-fe/${file}`);
/** Without it, Pages runs the files through Jekyll. */
const NO_JEKYLL = ".nojekyll";
const PAGES = ["index.html", "metodologia.html"];

/** The branch is public and keeps its history: a file nobody expected must not reach it. */
const isExpected = (file: string) => [...PAGES, ...DATA, "favicon.svg", NO_JEKYLL].includes(file) || /^assets\/[^/]+\.(js|css|woff2)$/.test(file);

function publish(work: string) {
  const site = join(work, "site");
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: WEB, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, GIT_INDEX_FILE: join(work, "index") } }).trim();

  writeFileSync(join(site, NO_JEKYLL), "");
  const files = readdirSync(site, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(site, join(entry.parentPath, entry.name)).replaceAll(sep, "/"));
  const absent = [...PAGES, ...DATA].filter((file) => !files.includes(file));
  if (absent.length > 0) throw new Error(`The build left out ${absent.join(", ")}.`);
  const unexpected = files.filter((file) => !isExpected(file));
  if (unexpected.length > 0) throw new Error(`The build has files that are not part of the web, so nothing was published: ${unexpected.join(", ")}`);

  // `--force` because the exported data is git-ignored.
  git("--git-dir", git("rev-parse", "--absolute-git-dir"), "--work-tree", site, "add", "--all", "--force", site);
  const tree = git("write-tree");

  const published = git("ls-remote", "origin", BRANCH).split("\t")[0];
  if (published) {
    git("fetch", "--quiet", "origin", BRANCH);
    if (git("rev-parse", `${published}^{tree}`) === tree) return console.log(`Nothing changed since the last time: ${SITE_URL}`);
  }
  // What was built is the working tree, uncommitted changes included. Asked with its own index, not the temporary one.
  const source = execFileSync("git", ["describe", "--always", "--dirty", "--exclude", "*"], { cwd: WEB, encoding: "utf8" }).trim();
  const message = `Publish the web built from ${source}`;
  const commit = git("commit-tree", tree, ...(published ? ["-p", published] : []), "-m", message);
  git("push", "origin", `${commit}:${BRANCH}`);
  console.log(`Pushed ${files.length} files to gh-pages. In a minute or two: ${SITE_URL}`);
}

const missing = DATA.filter((file) => !existsSync(join(WEB, "public", file)));
if (missing.length > 0) {
  console.error(`The exported data is missing, so nothing was published:\n${missing.map((file) => `  apps/web/public/${file}`).join("\n")}\nExport it with \`pnpm -F @habitat/pipeline pipeline export\`.`);
  process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), "habitat-pages-"));
try {
  await build({ root: WEB, base: BASE, build: { outDir: join(work, "site"), emptyOutDir: true } });
  publish(work);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  rmSync(work, { recursive: true, force: true });
}
