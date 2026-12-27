import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { loadSampleComparison } from '../src/fixtures/sample.js';
import { emptyDraft, fileSummary, isMapCall, startApp, startFakeLlm } from './helpers.js';

const sample = await loadSampleComparison();
const cite = (path) => ({ commit_sha: sample.files.find((f) => f.path === path).commitShas[0].slice(0, 12), file_path: path });
const bullet = (title, ...citations) => ({ title, description: 'Details.', citations });
const goodDraft = emptyDraft({ breaking_changes: [bullet('Amounts are in cents', cite('src/client.js'))] });

test('sample run: filters, maps, reduces, grounds and reports telemetry', async (t) => {
  let active = 0;
  let peak = 0;
  const llm = await startFakeLlm(t, async (body) => {
    if (!isMapCall(body)) return goodDraft;
    peak = Math.max(peak, ++active);
    await new Promise((r) => setTimeout(r, 30));
    active--;
    return fileSummary();
  });
  const post = await startApp(t, { LLM_BASE_URL: llm.url, MAP_CONCURRENCY: '2' });
  const { status, body } = await post('/api/changelog/sample');

  assert.equal(status, 200);
  assert.deepEqual(Object.fromEntries(body.files.filtered.map((f) => [f.path, f.reason])),
    { 'assets/logo.svg': 'asset', 'package-lock.json': 'lockfile', 'src/ids.js': 'whitespace_only' });
  assert.equal(body.files.analyzed, 5);
  assert.equal(peak, 2, 'the concurrency limit is reached and not exceeded');

  const [item] = body.changelog.breaking_changes;
  assert.equal(item.citations[0].commit_sha.length, 40);
  assert.equal(body.evidence.commits[item.citations[0].commit_sha], 'refactor: simplify amount handling in createCharge');
  assert.deepEqual(Object.keys(body.evidence.diffs), ['src/client.js'], 'only cited files are included');
  assert.match(body.markdown, /## Breaking Changes[^]*Amounts are in cents/);

  assert.equal(body.telemetry.map.calls, 5);
  assert.equal(body.telemetry.reduce.calls, 1);
  assert.equal(body.telemetry.total.total_tokens, 6600);
  assert.ok(body.telemetry.total.estimated_cost_usd > 0);
  assert.ok(body.telemetry.map.latency_ms > 0);

  const mapRequest = llm.requests.find(isMapCall);
  assert.equal(mapRequest.reasoning_effort, 'none');
  assert.equal(mapRequest.response_format.type, 'json_object');
  assert.match(mapRequest.messages[1].content, /<untrusted_git_diff>[^]*<\/untrusted_git_diff>/);

  const again = await post('/api/changelog/sample');
  assert.equal(again.body.cached, true);
  assert.equal(llm.requests.length, 6, 'the cached sample makes no new calls');
});

test('blank, malformed and off-schema replies are retried and still billed', async (t) => {
  const replies = ['   ', 'not json', { ...goodDraft, extra: 1 }];
  let i = 0;
  const llm = await startFakeLlm(t, (body) => (isMapCall(body) ? fileSummary() : replies[i++]));
  const post = await startApp(t, { LLM_BASE_URL: llm.url });
  const { status, body } = await post('/api/changelog/sample');
  assert.equal(status, 502);
  assert.equal(body.error.code, 'llm_invalid_output');
  assert.equal(i, 3);
  assert.match(llm.requests.at(-1).messages.at(-1).content, /not valid JSON/);
});

test('an ungrounded bullet gets one repair round, then is rejected', async (t) => {
  const bad = emptyDraft({
    ...goodDraft,
    new_features: [bullet('Invented', { commit_sha: 'deadbeef1234', file_path: 'src/client.js' })],
  });
  const llm = await startFakeLlm(t, (body) => (isMapCall(body) ? fileSummary() : bad));
  const post = await startApp(t, { LLM_BASE_URL: llm.url });
  const { body } = await post('/api/changelog/sample');
  assert.equal(body.telemetry.reduce.calls, 2);
  assert.equal(body.changelog.new_features.length, 0);
  assert.equal(body.changelog.breaking_changes.length, 1);
  assert.equal(body.grounding.rejected_items[0].title, 'Invented');
  assert.doesNotMatch(body.markdown, /Invented/);
});

test('a break found by Map but left out by Reduce is surfaced', async (t) => {
  const llm = await startFakeLlm(t, (body) => (isMapCall(body)
    ? fileSummary(body.messages[1].content.includes('b/src/client.js') ? { is_breaking: true, breaking_reason: 'Units changed.' } : {})
    : emptyDraft()));
  const post = await startApp(t, { LLM_BASE_URL: llm.url });
  const { body } = await post('/api/changelog/sample');
  assert.deepEqual(body.grounding.unreported_breaks, [{ file_path: 'src/client.js', reason: 'Units changed.' }]);
});

test('a bad API key stops the run at once and is not cached', async (t) => {
  const llm = await startFakeLlm(t, () => ({ status: 401 }));
  const post = await startApp(t, { LLM_BASE_URL: llm.url, MAP_CONCURRENCY: '1' });
  const { status, body } = await post('/api/changelog/sample');
  assert.equal(status, 502);
  assert.match(body.error.message, /LLM_API_KEY/);
  assert.equal(llm.requests.length, 1);
  await post('/api/changelog/sample');
  assert.equal(llm.requests.length, 2, 'the failure was not cached');
});

test('GitHub runs paginate commits and attribute files across renames', async (t) => {
  const sha = (n) => n.toString(16).padStart(40, '0');
  const commits = Array.from({ length: 150 }, (_, i) => ({ sha: sha(i + 1), commit: { message: `c${i + 1}` } }));
  const seen = [];
  const github = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    seen.push(decodeURIComponent(url.pathname + url.search));
    res.setHeader('content-type', 'application/json');
    if (url.pathname.includes('/missing/')) {
      res.statusCode = 404;
      return res.end('{"message":"Not Found"}');
    }
    if (url.pathname.includes('/compare/')) {
      const page = Number(url.searchParams.get('page'));
      return res.end(JSON.stringify({
        total_commits: 150, commits: commits.slice((page - 1) * 100, page * 100),
        files: page === 1
          ? [{ filename: 'src/new.js', previous_filename: 'src/old.js', status: 'renamed', additions: 1, deletions: 1, patch: '@@ -1 +1 @@\n-a\n+b' }]
          : [],
      }));
    }
    const touched = url.searchParams.get('path') === 'src/old.js' ? [sha(2), 'f'.repeat(40)] : [sha(120)];
    res.end(JSON.stringify(touched.map((s) => ({ sha: s }))));
  });
  await new Promise((r) => github.listen(0, '127.0.0.1', r));
  t.after(() => { github.closeAllConnections(); github.close(); });

  const llm = await startFakeLlm(t, (body) => (isMapCall(body) ? fileSummary() : emptyDraft({
    bug_fixes: [bullet('Fix', { commit_sha: sha(2), file_path: 'src/new.js' }, { commit_sha: sha(3), file_path: 'src/new.js' })],
  })));
  const post = await startApp(t, { LLM_BASE_URL: llm.url, GITHUB_API_URL: `http://127.0.0.1:${github.address().port}` });

  const { status, body } = await post('/api/changelog', { repo: 'https://github.com/o/r.git', base: 'v1', head: 'feat/x' });
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(body.source.repo, 'o/r');
  assert.equal(seen.filter((u) => u.includes('/compare/v1...feat/x')).length, 2);
  assert.deepEqual(body.changelog.bug_fixes[0].citations, [{ commit_sha: sha(2), file_path: 'src/new.js' }]);
  assert.equal(body.grounding.dropped_citations[0].reason, 'commit_did_not_touch_file');

  const missing = await post('/api/changelog', { repo: 'o/missing', base: 'v1', head: 'v2' });
  assert.equal(missing.status, 404);
});

test('bad input is rejected before any work happens', async (t) => {
  const post = await startApp(t, { LLM_BASE_URL: 'http://127.0.0.1:9' });
  const cases = [
    {}, 'not json', { repo: 'nope', base: 'a', head: 'b' }, { repo: 'o/r', base: 'a..b', head: 'c' },
    { repo: 'o/r', base: 'a' }, { repo: 'o/r', pullNumber: -1 }, { repo: '../../x', base: 'a', head: 'b' },
  ];
  for (const body of cases) {
    const res = await post('/api/changelog', body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.ok(res.body.error.message.length > 0);
  }
  const { body } = await post('/api/changelog', { repo: 'bad repo', base: 'a', head: 'b..c' });
  assert.equal(body.error.message, 'Repository must look like "owner/repo". Head ref is not a valid git ref.');
});

test('without an API key the app runs and says what to do', async (t) => {
  const post = await startApp(t, { LLM_API_KEY: '' });
  for (const [path, body] of [['/api/changelog/sample'], ['/api/changelog', { repo: 'o/r', base: 'a', head: 'b' }]]) {
    const res = await post(path, body);
    assert.equal(res.status, 503);
    assert.match(res.body.error.message, /LLM_API_KEY= in server\/\.env/);
  }
});

test('the rate limit applies', async (t) => {
  const post = await startApp(t, { LLM_BASE_URL: 'http://127.0.0.1:9', RATE_LIMIT_PER_15_MIN: '1' });
  await post('/api/changelog', {});
  assert.equal((await post('/api/changelog', {})).status, 429);
});
