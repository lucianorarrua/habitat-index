import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readGoldenSet } from "./evaluation/golden-set.ts";
import { classifierMetrics, costOf, extractorEndToEndMetrics, extractorMetrics, filterMetrics } from "./evaluation/metrics.ts";
import {
  applyTaxonomyRules,
  classifierFrom,
  type Classification,
  extractorFrom,
  type ExtractedIncident,
  filterFrom,
  isCallFailure,
  type PublicationText,
  type StageResult,
} from "./incidents/index.ts";

/**
 * Model evaluation against the golden set, outside the test suite because it costs money and is not
 * deterministic. Each stage's candidates run on their own over the same Publications, all of them, so a
 * weak classifier does not hide a good extractor. An extractor's recall, precision and field accuracy
 * are measured over the Publications with Incidents; its end-to-end precision over all of them, so the
 * Incidents it makes up from notes that report none count against it. Prints recall, precision and
 * cost per stage and model.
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

/**
 * Runs a stage over the Publications in chunks. A Publication the model could not answer for counts as
 * the stage's worst answer for it (`onFailure`), and the failures are reported.
 */
async function inChunks<A extends object>(
  publications: PublicationText[],
  run: (chunk: PublicationText[]) => Promise<StageResult<A>>,
  onFailure: A,
) {
  const answers: A[] = [];
  const usage: StageResult<A>["usage"] = [];
  let failures = 0;
  for (let i = 0; i < publications.length; i += CHUNK) {
    const result = await run(publications.slice(i, i + CHUNK));
    for (const answer of result.answers) {
      if (isCallFailure(answer)) {
        failures++;
        answers.push(onFailure);
      } else {
        answers.push(answer);
      }
    }
    usage.push(...result.usage);
    process.stderr.write(`  ${Math.min(i + CHUNK, publications.length)}/${publications.length}\r`);
  }
  process.stderr.write("\n");
  return { answers, usage, failures };
}

const percent = (value: number | null) => (value === null ? "—" : `${(value * 100).toFixed(1)}%`);
const usd = (value: number) => `$${value.toFixed(4)}`;

let gold = await readGoldenSet(values["golden-set"]);
if (values.limit) gold = gold.slice(0, Number(values.limit));
const report: Record<string, unknown[]> = { filter: [], classifier: [], extractor: [] };
const withIncidents = gold.filter((g) => g.incidents.length > 0).length;
console.log(`Golden set: ${gold.length} Publications, ${withIncidents} with Incidents.\n`);

for (const spec of specs(values.filter)) {
  console.error(`filter ${spec}`);
  const filter = filterFrom(spec);
  const { answers, usage, failures } = await inChunks(gold.map((g) => g.publication), (chunk) => filter.filter(chunk), {
    passes: false,
  });
  report.filter!.push({ spec, name: filter.name, ...filterMetrics(gold, answers), failures, cost: costOf(usage, gold.length) });
}

for (const spec of specs(values.classifier)) {
  console.error(`classifier ${spec}`);
  const classifier = classifierFrom(spec);
  const { answers, usage, failures } = await inChunks<Classification>(
    gold.map((g) => g.publication),
    (chunk) => classifier.classify(chunk),
    { reportsIncident: false, discardReason: "other" },
  );
  report.classifier!.push({
    spec,
    name: classifier.name,
    ...classifierMetrics(gold, answers),
    failures,
    cost: costOf(usage, gold.length),
  });
}

for (const spec of specs(values.extractor)) {
  console.error(`extractor ${spec}`);
  const extractor = extractorFrom(spec);
  const { answers, usage, failures } = await inChunks(
    gold.map((g) => g.publication),
    (chunk) => extractor.extract(chunk),
    { incidents: [], discardReason: null },
  );
  const extracted: ExtractedIncident[][] = answers.map((answer, i) => applyTaxonomyRules(answer.incidents, gold[i]!.publication.publishedOn));
  const positives = gold.flatMap((g, i) => (g.incidents.length > 0 ? [i] : []));
  report.extractor!.push({
    spec,
    name: extractor.name,
    ...extractorMetrics(
      positives.map((i) => gold[i]!),
      positives.map((i) => extracted[i]!),
    ),
    ...extractorEndToEndMetrics(gold, extracted),
    failures,
    cost: costOf(usage, gold.length),
  });
}

type Row = Record<string, unknown> & { spec: string; failures: number; cost: ReturnType<typeof costOf> };
const table = (title: string, rows: Row[], columns: [string, (row: Row) => string][]) => {
  if (rows.length === 0) return;
  console.log(`## ${title}\n`);
  console.log(`| model | ${columns.map(([name]) => name).join(" | ")} | failed calls | cost | per 1000 |`);
  console.log(`|---|${columns.map(() => "---").join("|")}|---|---|---|`);
  for (const row of rows) {
    const cells = columns.map(([, cell]) => cell(row));
    console.log(
      `| ${row.spec} | ${cells.join(" | ")} | ${row.failures} | ${usd(row.cost.usd)} | ${usd(row.cost.usdPer1000Publications)} |`,
    );
  }
  console.log();
};
const pct = (key: string) => (row: Row) => percent(row[key] as number | null);

table("Filter (recall must be ≥ 98%)", report.filter as Row[], [
  ["recall", pct("recall")],
  ["precision", pct("precision")],
  ["drops without Incidents", pct("dropRate")],
  ["missed", (row) => (row.missed as string[]).join(", ") || "—"],
]);
table("Classifier", report.classifier as Row[], [
  ["recall", pct("recall")],
  ["precision", pct("precision")],
  ["discard reason", pct("discardReasonAccuracy")],
]);
table("Extractor (recall, precision and fields over Publications with Incidents)", report.extractor as Row[], [
  ["recall", pct("recall")],
  ["precision", pct("precision")],
  ["end-to-end precision", pct("endToEndPrecision")],
  ["made up from", (row) => (row.madeUpFrom as string[]).join(", ") || "—"],
  ["date", pct("dateAccuracy")],
  ["approximate", pct("approximateAccuracy")],
  ["status", pct("statusAccuracy")],
  ["location precision", pct("locationPrecisionAccuracy")],
]);

if (values.out) {
  await writeFile(values.out, `${JSON.stringify({ evaluatedAt: new Date().toISOString(), publications: gold.length, ...report }, null, 2)}\n`);
  console.log(`Report written to ${values.out}`);
}
