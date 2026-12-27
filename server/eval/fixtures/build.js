import { createHash } from 'node:crypto';

/** Stable 40-character SHA, so fixtures stay readable and runs comparable. */
const fakeSha = (seed) => createHash('sha1').update(seed).digest('hex');

/**
 * Builds the same comparison shape githubClient returns.
 * Each commit is `{ message, files: { [path]: { status?, patch } } }`.
 */
export function buildComparison(name, commits) {
  const withSha = commits.map((c, i) => ({ ...c, sha: fakeSha(`${name}:${i}:${c.message}`) }));
  const files = withSha.flatMap((commit) =>
    Object.entries(commit.files).map(([path, { status = 'modified', patch }]) => {
      const count = (marker) => patch.split('\n').filter((line) => line.startsWith(marker)).length;
      return {
        path, previousPath: null, status, patch,
        additions: count('+'), deletions: count('-'), commitShas: [commit.sha],
      };
    }));
  return {
    source: {
      repo: `eval/${name}`, label: name, base: 'v1.0.0', head: 'v1.1.0',
      repo_url: null, compare_url: null, is_sample: true,
    },
    commits: withSha.map(({ sha, message }) => ({ sha, message })),
    files,
    warnings: [],
  };
}
