import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readGoldenSet } from "./evaluation/golden-set.ts";
import { classifierMetrics, costOf, extractorMetrics, filterMetrics } from "./evaluation/metrics.ts";
import {
  applyTaxonomyRules,
  classifierFrom,
  type Classification,
  extractorFrom,
  type ExtractedIncident,
  filterFrom,
  type LlmUsage,
  type PublicationText,
} from "./incidents/index.ts";

/**
 * Model evaluation against the golden set, outside the test suite because it costs money and is not
 * deterministic. Each stage's candidates run on their own over the same Publications: filters and
 * classifiers over all of them, extractors over those with Incidents (so a weak classifier does not
 * hide a good extractor). Prints recall, precision and cost per stage and model.
 *
 *   pnpm -F @habitat/pipeline evaluate --filter keyword,jev --classifier anthropic:claude-haiku-5-5 \
 *     --extractor anthropic:claude-sonnet-5-5,google:gemini-3.1-flash-lite [--limit 40] [--out report.json]
 */
const { values } = parseArgs({
  options: {
    filter: { type: "string", default: "" },
    classifier: { type: "string", default: "" },
    extractor: { type: "string", default: "" },
    limit: { type: "string" },
    "golden-set": { type: "string", default: fileURLToPath(new URL("../../../evals/golden-set", import.meta.url)) },
    out: { type: "string" },
  },
});

const specs = (list: string) => list.split(",").map((s) => s.trim()).filter(Boolean);
/** Publications per call to a stage, so batch-capable adapters get them together. */
const CHUNK = 20;

async function inChunks<A>(
  publications: PublicationText[],
  run: (chunk: PublicationText[]) => Promise<{ answers: A[]; usage: LlmUsage[] }>,
) {
  const answers: A[] = [];
  const usage: LlmUsage[] = [];
  for (let i = 0; i < publications.length; i += CHUNK) {
    const result = await run(publications.slice(i, i + CHUNK));
    answers.push(...result.answers);
    usage.push(...result.usage);
    process.stderr.write(`  ${Math.min(i + CHUNK, publications.length)}/${publications.length}\r`);
  }
  process.stderr.write("\n");
  return { answers, usage };
}

const percent = (value: number | null) => (value === null ? "—" : `${(value * 100).toFixed(1)}%`);
const usd = (value: number) => `$${value.toFixed(4)}`;

let gold = await readGoldenSet(values["golden-set"]);
if (values.limit) gold = gold.slice(0, Number(values.limit));
const withIncidents = gold.filter((g) => g.incidents.length > 0);
const report: Record<string, unknown[]> = { filter: [], classifier: [], extractor: [] };
console.log(`Golden set: ${gold.length} Publications, ${withIncidents.length} with Incidents.\n`);

for (const spec of specs(values.filter)) {
  console.error(`filter ${spec}`);
  const filter = filterFrom(spec);
  const { answers, usage } = await inChunks(gold.map((g) => g.publication), (chunk) => filter.filter(chunk));
  report.filter!.push({ spec, name: filter.name, ...filterMetrics(gold, answers), cost: costOf(usage, gold.length) });
}

for (const spec of specs(values.classifier)) {
  console.error(`classifier ${spec}`);
  const classifier = classifierFrom(spec);
  const { answers, usage } = await inChunks<Classification>(gold.map((g) => g.publication), (chunk) => classifier.classify(chunk));
  report.classifier!.push({ spec, name: classifier.name, ...classifierMetrics(gold, answers), cost: costOf(usage, gold.length) });
}

for (const spec of specs(values.extractor)) {
  console.error(`extractor ${spec}`);
  const extractor = extractorFrom(spec);
  const { answers, usage } = await inChunks(withIncidents.map((g) => g.publication), (chunk) => extractor.extract(chunk));
  const extracted: ExtractedIncident[][] = answers.map((answer, i) =>
    applyTaxonomyRules(answer.incidents, withIncidents[i]!.publication.publishedOn),
  );
  report.extractor!.push({
    spec,
    name: extractor.name,
    ...extractorMetrics(withIncidents, extracted),
    cost: costOf(usage, withIncidents.length),
  });
}

type Row = Record<string, unknown> & { spec: string; cost: ReturnType<typeof costOf> };
const table = (title: string, rows: Row[], columns: [string, (row: Row) => string][]) => {
  if (rows.length === 0) return;
  console.log(`## ${title}\n`);
  console.log(`| model | ${columns.map(([name]) => name).join(" | ")} | cost | per 1000 |`);
  console.log(`|---|${columns.map(() => "---").join("|")}|---|---|`);
  for (const row of rows) {
    const cells = columns.map(([, cell]) => cell(row));
    console.log(`| ${row.spec} | ${cells.join(" | ")} | ${usd(row.cost.usd)} | ${usd(row.cost.usdPer1000Publications)} |`);
  }
  console.log();
};
const pct = (key: string) => (row: Row) => percent(row[key] as number | null);

table("Filter (recall must be ≥ 98%)", report.filter as Row[], [
  ["recall", pct("recall")],
  ["drops without Incidents", pct("dropRate")],
  ["missed", (row) => (row.missed as string[]).join(", ") || "—"],
]);
table("Classifier", report.classifier as Row[], [
  ["recall", pct("recall")],
  ["precision", pct("precision")],
  ["discard reason", pct("discardReasonAccuracy")],
]);
table("Extractor (over Publications with Incidents)", report.extractor as Row[], [
  ["recall", pct("recall")],
  ["precision", pct("precision")],
  ["date", pct("dateAccuracy")],
  ["approximate", pct("approximateAccuracy")],
  ["status", pct("statusAccuracy")],
  ["location precision", pct("locationPrecisionAccuracy")],
]);

if (values.out) {
  await writeFile(values.out, `${JSON.stringify({ evaluatedAt: new Date().toISOString(), publications: gold.length, ...report }, null, 2)}\n`);
  console.log(`Report written to ${values.out}`);
}
