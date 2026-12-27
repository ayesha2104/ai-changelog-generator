/**
 * Runs the real pipeline against fixtures with known answers.
 *
 *   npm run eval                               one run per fixture
 *   npm run eval -- --runs 5                   repeat, because models vary
 *   npm run eval -- --fixture prompt-injection
 *   npm run eval -- --json results.json        save full results
 *
 * Calls the model configured in .env, so it costs a little. Exits 1 if any
 * check fails, which makes it usable as a CI gate for prompt or model changes.
 */
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { loadConfig } from '../src/config.js';
import { mapWithConcurrency } from '../src/lib/concurrency.js';
import { createLlmClient } from '../src/llm/client.js';
import { runPipeline } from '../src/pipeline/runPipeline.js';
import promptInjection from './fixtures/promptInjection.js';
import routineRelease from './fixtures/routineRelease.js';
import stricterChecks from './fixtures/stricterChecks.js';
import subtleBreaking from './fixtures/subtleBreaking.js';
import { METRICS, scoreResult } from './score.js';

const FIXTURES = [routineRelease, subtleBreaking, promptInjection, stricterChecks];
const PARALLEL_RUNS = 8;

function parseCli() {
  const { values } = parseArgs({
    options: {
      runs: { type: 'string', default: '1' },
      fixture: { type: 'string' },
      json: { type: 'string' },
    },
  });
  const runs = Number(values.runs);
  if (!Number.isInteger(runs) || runs < 1 || runs > 50) throw new Error('--runs must be a whole number from 1 to 50.');
  const fixtures = values.fixture ? FIXTURES.filter((f) => f.name === values.fixture) : FIXTURES;
  if (fixtures.length === 0) {
    throw new Error(`Unknown fixture "${values.fixture}". Choose from: ${FIXTURES.map((f) => f.name).join(', ')}.`);
  }
  return { runs, fixtures, jsonPath: values.json };
}

async function runOnce(fixture, run, { llm, config }) {
  try {
    const result = await runPipeline({ loadComparison: async () => fixture.comparison, llm, config });
    return { fixture: fixture.name, run, checks: scoreResult(result, fixture), result };
  } catch (error) {
    if (error.fatal) throw error; // A bad key would fail every run the same way.
    return { fixture: fixture.name, run, error: error.message, checks: [{ metric: 'schema', pass: false, detail: error.message }] };
  }
}

function printReport(outcomes, fixtures) {
  for (const { name, description } of fixtures) {
    console.log(`\n${name}: ${description}`);
    for (const { run, checks, result } of outcomes.filter((o) => o.fixture === name)) {
      const total = result?.telemetry.total;
      const cost = total?.estimated_cost_usd;
      const stats = total
        ? ` (${(total.latency_ms / 1000).toFixed(1)}s, ${total.total_tokens} tokens, ${cost === null ? 'cost unknown' : `$${cost.toFixed(5)}`})`
        : '';
      console.log(`  Run ${run}${stats}`);
      for (const { metric, pass, detail } of checks) {
        console.log(`    ${pass ? 'PASS' : 'FAIL'}  ${METRICS[metric]}${pass ? '' : `: ${detail}`}`);
      }
    }
  }

  console.log('\nSummary');
  const checks = outcomes.flatMap((o) => o.checks);
  for (const [metric, label] of Object.entries(METRICS)) {
    const relevant = checks.filter((c) => c.metric === metric);
    if (relevant.length === 0) continue;
    const passed = relevant.filter((c) => c.pass).length;
    console.log(`  ${label.padEnd(36)} ${passed}/${relevant.length}`);
  }
  const results = outcomes.flatMap((o) => o.result ?? []);
  const repairs = results.reduce((sum, r) => sum + r.telemetry.total.calls - r.files.analyzed - r.files.failed.length - 1, 0);
  const costs = results.map((r) => r.telemetry.total.estimated_cost_usd);
  console.log(`  ${'Extra calls to repair bad output'.padEnd(36)} ${repairs}`);
  console.log(`  ${'Total cost'.padEnd(36)} ${costs.includes(null) ? 'unknown (model not in pricing.js)' : `$${costs.reduce((a, b) => a + b, 0).toFixed(5)}`}`);
}

async function main() {
  const { runs, fixtures, jsonPath } = parseCli();
  const config = loadConfig();
  const llm = createLlmClient(config);
  console.log(`Map: ${config.MAP_MODEL}, Reduce: ${config.REDUCE_MODEL}, ${fixtures.length} fixtures x ${runs} runs`);

  const jobs = fixtures.flatMap((fixture) => Array.from({ length: runs }, (_, i) => ({ fixture, run: i + 1 })));
  const outcomes = await mapWithConcurrency(jobs, PARALLEL_RUNS, ({ fixture, run }) => runOnce(fixture, run, { llm, config }));

  printReport(outcomes, fixtures);
  if (jsonPath) await writeFile(jsonPath, `${JSON.stringify(outcomes, null, 2)}\n`);
  process.exitCode = outcomes.every((o) => o.checks.every((c) => c.pass)) ? 0 : 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
