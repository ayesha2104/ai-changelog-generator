import { readFile } from 'node:fs/promises';

/**
 * A small fictional payments SDK release. The diffs and SHAs came from a real
 * git history, so it exercises the same parsing and grounding as a live repo.
 */
export async function loadSampleComparison() {
  return JSON.parse(await readFile(new URL('./sampleComparison.json', import.meta.url), 'utf8'));
}
