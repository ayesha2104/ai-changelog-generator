/** Orchestrates one run: ingest, filter, map, reduce, render. */
import { AppError } from '../lib/errors.js';
import { neutralize, scanForInjection } from '../llm/promptSafety.js';
import { CATEGORIES } from '../llm/schemas.js';
import { parseDiff } from './diffParser.js';
import { summarizeFiles } from './mapSummarizer.js';
import { reduceChangelog } from './reduceChangelog.js';
import { renderMarkdown } from './renderMarkdown.js';
import { createTelemetry } from './telemetry.js';

const MAX_EVIDENCE_CHARS = 8000;

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

const emptyChangelog = () => Object.fromEntries(CATEGORIES.map((category) => [category, []]));

/**
 * The commits and diffs behind the citations, so a reader can check a claim
 * without leaving the page. Only cited evidence is included.
 */
function collectEvidence(changelog, commits, files) {
  const citations = CATEGORIES.flatMap((category) => changelog[category].flatMap((item) => item.citations));
  const shas = new Set(citations.map((c) => c.commit_sha));
  const paths = new Set(citations.map((c) => c.file_path));
  const clip = (diff) => (diff.length <= MAX_EVIDENCE_CHARS
    ? diff
    : `${diff.slice(0, diff.lastIndexOf('\n', MAX_EVIDENCE_CHARS))}\n[... diff shortened for display ...]`);
  return {
    commits: Object.fromEntries(commits.filter((c) => shas.has(c.sha))
      .map((c) => [c.sha, neutralize(c.message.split('\n')[0])])),
    diffs: Object.fromEntries(files.filter((f) => paths.has(f.path)).map((f) => [f.path, neutralize(clip(f.diff))])),
  };
}

/**
 * @param {object} options
 * @param {() => Promise<object>} options.loadComparison
 *   Returns `{ source, commits, files, warnings }`.
 * @param {(files, comparison) => Promise<object[]>} [options.attributeCommits]
 *   Adds `commitShas` to the files that survived filtering. Fixtures already
 *   carry them, so the default leaves files unchanged.
 */
export async function runPipeline({
  loadComparison, attributeCommits = async (files) => files, llm, config, signal,
}) {
  const telemetry = createTelemetry();

  const { comparison, analyzed, filtered } = await telemetry.timePhase('ingest', async () => {
    const loaded = await loadComparison();
    const parsed = parseDiff(loaded.files, {
      maxFiles: config.MAX_FILES,
      maxCharsPerFile: config.MAX_DIFF_CHARS_PER_FILE,
    });
    return {
      comparison: loaded,
      analyzed: await attributeCommits(parsed.analyzed, loaded),
      filtered: parsed.filtered,
    };
  });
  const { source, commits } = comparison;
  const warnings = [...comparison.warnings];

  const countFiltered = (reason) => filtered.filter((f) => f.reason === reason).length;
  const overLimit = countFiltered('over_file_limit');
  const tooLarge = countFiltered('patch_unavailable');
  if (overLimit > 0) {
    warnings.push(`${plural(overLimit, 'file was', 'files were')} skipped because a run is limited to ${config.MAX_FILES} files.`);
  }
  if (tooLarge > 0) {
    warnings.push(`${plural(tooLarge, 'file was', 'files were')} skipped because the diff is too large for GitHub to serve.`);
  }

  const { summaries, failures } = await telemetry.timePhase('map', () =>
    summarizeFiles({ files: analyzed, commits, llm, config, telemetry, signal }));
  if (failures.length > 0) {
    if (summaries.length === 0) {
      throw new AppError(502, 'map_failed', `No file could be summarized. First error: ${failures[0].message}`);
    }
    warnings.push(`${plural(failures.length, 'file', 'files')} could not be summarized, so the changelog may be incomplete.`);
  }

  // With nothing meaningful to describe there is no reason to pay for Reduce.
  const reduced = summaries.length === 0
    ? { changelog: emptyChangelog(), rejectedItems: [], droppedCitations: [], unreportedBreaks: [] }
    : await telemetry.timePhase('reduce', () =>
        reduceChangelog({ summaries, commits, llm, config, telemetry, signal }));
  if (reduced.rejectedItems.length > 0) {
    warnings.push(`${plural(reduced.rejectedItems.length, 'changelog item was', 'changelog items were')} rejected because no citation could be verified.`);
  }
  if (reduced.unreportedBreaks.length > 0) {
    warnings.push(`${plural(reduced.unreportedBreaks.length, 'file', 'files')} may contain a breaking change that the changelog does not list. Review by hand.`);
  }

  const accepted = CATEGORIES.reduce((sum, category) => sum + reduced.changelog[category].length, 0);
  return {
    source,
    changelog: reduced.changelog,
    markdown: renderMarkdown(reduced.changelog, source),
    evidence: collectEvidence(reduced.changelog, commits, analyzed),
    grounding: {
      accepted_items: accepted,
      rejected_items: reduced.rejectedItems,
      dropped_citations: reduced.droppedCitations,
      unreported_breaks: reduced.unreportedBreaks.map((s) => ({ file_path: s.path, reason: s.breaking_reason })),
    },
    security: { suspected_injections: scanForInjection({ commits, files: analyzed }) },
    files: {
      total: comparison.files.length,
      analyzed: summaries.length,
      filtered,
      truncated: analyzed.filter((f) => f.truncated).map((f) => f.path),
      failed: failures,
    },
    telemetry: telemetry.report(),
    warnings,
  };
}
