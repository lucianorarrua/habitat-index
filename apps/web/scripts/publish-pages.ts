/**
 * Publishes the web, with the data exported on this machine, on GitHub Pages: builds it for the path where Pages
 * serves it and pushes only the result to the `gh-pages` branch, as its single commit, so that the branch keeps no
 * earlier export. The working tree, which must have no uncommitted changes, its index and its branch are left as
 * they were.
 *
 *   pnpm publish:pages
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { dayOf, incidentExportSchema, urbanAreaExportSchema } from "@habitat/shared";
import { build } from "vite";
import { parseSecurityLayer } from "../src/security-layer.ts";
import { DATA, isExpected, NO_JEKYLL, PAGES } from "./site-files.ts";

const WEB = join(import.meta.dirname, "..");
const BASE = "/habitat-index/";
const SITE_URL = `https://lucianorarrua.github.io${BASE}`;
const BRANCH = "refs/heads/gh-pages";
/** A stale export fails once per Incident: the start of the error is enough. */
const MAX_DETAIL = 500;

/** How the web reads each exported file. */
const PARSERS: Record<(typeof DATA)[number], (content: unknown) => { generatedAt: string }> = {
  "data/gran-santa-fe/incidents.json": (content) => incidentExportSchema.parse(content),
  "data/gran-santa-fe/security-layer.json": parseSecurityLayer,
  "data/gran-santa-fe/urban-area.json": (content) => urbanAreaExportSchema.parse(content),
};

const runGit = (args: string[], env = process.env) =>
  execFileSync("git", args, { cwd: WEB, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], env }).trimEnd();

/** The commit the web is built from. Fails when the working tree is not exactly that commit. */
function sourceCommit(): string {
  const changes = runGit(["status", "--porcelain", "--untracked-files=normal"]);
  if (changes) throw new Error(`The working tree has uncommitted changes, so nothing was published:\n${changes}\nCommit or stash them first.`);
  return runGit(["rev-parse", "--short", "HEAD"]);
}

/** Fails unless the web can read every exported file, and prints the date of each. */
function checkData() {
  const missing = DATA.filter((file) => !existsSync(join(WEB, "public", file)));
  if (missing.length > 0) {
    throw new Error(
      `The exported data is missing, so nothing was published:\n${missing.map((file) => `  apps/web/public/${file}`).join("\n")}\nExport it with \`pnpm -F @habitat/pipeline pipeline export\`.`,
    );
  }
  for (const file of DATA) {
    try {
      const { generatedAt } = PARSERS[file](JSON.parse(readFileSync(join(WEB, "public", file), "utf8")));
      console.log(`${file}: exported on ${dayOf(generatedAt)}`);
    } catch (cause) {
      const detail = (cause instanceof Error ? cause.message : String(cause)).slice(0, MAX_DETAIL);
      throw new Error(`apps/web/public/${file} is not valid, so nothing was published: ${detail}`, { cause });
    }
  }
}

function publish(work: string, source: string) {
  const site = join(work, "site");
  const git = (...args: string[]) => runGit(args, { ...process.env, GIT_INDEX_FILE: join(work, "index") });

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

  // Empty the first time, when the branch does not exist yet.
  const [published = ""] = git("ls-remote", "origin", BRANCH).split("\t");
  if (published) {
    git("fetch", "--quiet", "origin", BRANCH);
    const isSame = git("rev-parse", `${published}^{tree}`) === tree;
    // With a parent, the branch still carries earlier exports: it is published again, even if nothing changed, to drop them.
    const hasParent = git("rev-parse", `${published}^@`) !== "";
    if (isSame && !hasParent) return console.log(`Nothing changed since the last time: ${SITE_URL}`);
  }
  const commit = git("commit-tree", tree, "-m", `Publish the web built from ${source}`);
  // Replaces only the commit read above, or creates the branch if there was none: when somebody else published meanwhile, it is rejected.
  git("push", `--force-with-lease=${BRANCH}:${published}`, "origin", `${commit}:${BRANCH}`);
  console.log(`Pushed ${files.length} files to gh-pages. In a minute or two: ${SITE_URL}`);
}

const work = mkdtempSync(join(tmpdir(), "habitat-pages-"));
try {
  const source = sourceCommit();
  checkData();
  await build({ root: WEB, base: BASE, build: { outDir: join(work, "site"), emptyOutDir: true } });
  publish(work, source);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  rmSync(work, { recursive: true, force: true });
}
