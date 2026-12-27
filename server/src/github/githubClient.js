/**
 * GitHub access: compare two refs (or a pull request) and work out which
 * commits touched which file.
 */
import { Octokit } from '@octokit/rest';
import { AppError } from '../lib/errors.js';
import { mapWithConcurrency } from '../lib/concurrency.js';

const COMMITS_PER_PAGE = 100;
const MAX_COMMIT_PAGES = 20;
const GITHUB_FILE_LIMIT = 300;
const ATTRIBUTION_CONCURRENCY = 5;

function toAppError(error, notFoundMessage) {
  if (error instanceof AppError || error.name === 'AbortError') return error;
  const headers = error.response?.headers ?? {};
  const rateLimited =
    error.status === 429 ||
    (error.status === 403 && (headers['x-ratelimit-remaining'] === '0' || headers['retry-after']));
  if (rateLimited) {
    return new AppError(429, 'github_rate_limited',
      'GitHub rate limit reached. Set GITHUB_TOKEN on the server or try again later.', { cause: error });
  }
  if (error.status === 401) {
    return new AppError(502, 'github_auth_failed', 'GitHub rejected the server\'s GITHUB_TOKEN.', { cause: error });
  }
  if (error.status === 404) return new AppError(404, 'github_not_found', notFoundMessage, { cause: error });
  return new AppError(502, 'github_error', 'GitHub request failed.', { cause: error });
}

export function createGithubClient(config) {
  const octokit = new Octokit({
    auth: config.GITHUB_TOKEN,
    baseUrl: config.GITHUB_API_URL,
    userAgent: 'release-notes-generator',
  });

  async function resolvePullRequest(owner, repo, pullNumber, signal) {
    try {
      const { data } = await octokit.rest.pulls.get({
        owner, repo, pull_number: pullNumber, request: { signal },
      });
      return { base: data.base.sha, head: data.head.sha };
    } catch (error) {
      throw toAppError(error, `Pull request ${pullNumber} was not found in ${owner}/${repo}.`);
    }
  }

  async function fetchComparison({ owner, repo, base, head, pullNumber }, signal) {
    const label = pullNumber ? `Pull request ${pullNumber}` : `${base}...${head}`;
    if (pullNumber) ({ base, head } = await resolvePullRequest(owner, repo, pullNumber, signal));

    const warnings = [];
    const rawCommits = [];
    let rawFiles = [];
    let totalCommits = 0;

    try {
      for (let page = 1; page <= MAX_COMMIT_PAGES; page++) {
        const { data } = await octokit.rest.repos.compareCommitsWithBasehead({
          owner, repo, basehead: `${base}...${head}`,
          per_page: COMMITS_PER_PAGE, page, request: { signal },
        });
        // Commits are paginated, but files only come with the first page.
        if (page === 1) {
          rawFiles = data.files ?? [];
          totalCommits = data.total_commits;
        }
        rawCommits.push(...data.commits);
        if (data.commits.length === 0 || rawCommits.length >= totalCommits) break;
      }
    } catch (error) {
      throw toAppError(error,
        `Could not compare ${base}...${head} in ${owner}/${repo}. Check that the repo is public and both refs exist.`);
    }

    if (rawCommits.length === 0) {
      throw new AppError(422, 'empty_range',
        `No commits found in ${base}...${head}. The refs may be identical or in the wrong order.`);
    }
    if (rawCommits.length < totalCommits) {
      warnings.push(`Only the first ${rawCommits.length} of ${totalCommits} commits were loaded.`);
    }
    if (rawFiles.length >= GITHUB_FILE_LIMIT) {
      warnings.push(`GitHub lists at most ${GITHUB_FILE_LIMIT} files per comparison. Some files may be missing; compare a smaller range.`);
    }

    const repoUrl = `https://github.com/${owner}/${repo}`;
    return {
      source: {
        repo: `${owner}/${repo}`,
        label,
        base,
        head,
        repo_url: repoUrl,
        compare_url: pullNumber ? `${repoUrl}/pull/${pullNumber}` : `${repoUrl}/compare/${base}...${head}`,
        is_sample: false,
      },
      commits: rawCommits.map((c) => ({ sha: c.sha, message: c.commit.message })),
      files: rawFiles.map((f) => ({
        path: f.filename,
        previousPath: f.previous_filename ?? null,
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
        patch: f.patch ?? null,
      })),
      warnings,
    };
  }

  /**
   * Adds `commitShas` to each file: the commits in this range that touched it.
   *
   * The compare endpoint returns one combined diff with no per-commit detail,
   * so without this step a citation could only be checked for "this SHA
   * exists", not "this commit changed this file". It costs one request per
   * path, which MAX_FILES bounds however many commits the range has.
   */
  async function attributeCommits(files, comparison, signal) {
    const [owner, repo] = comparison.source.repo.split('/');
    const headSha = comparison.commits.at(-1).sha;
    const shasInRange = new Set(comparison.commits.map((c) => c.sha));

    return mapWithConcurrency(files, ATTRIBUTION_CONCURRENCY, async (file) => {
      const touched = new Set();
      for (const path of [file.path, file.previousPath].filter(Boolean)) {
        try {
          const { data } = await octokit.rest.repos.listCommits({
            owner, repo, path, sha: headSha, per_page: 100, request: { signal },
          });
          for (const { sha } of data) if (shasInRange.has(sha)) touched.add(sha);
        } catch (error) {
          throw toAppError(error, `Could not read the commit history of ${path}.`);
        }
      }
      return { ...file, commitShas: [...touched] };
    });
  }

  return { fetchComparison, attributeCommits };
}
