import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classifyNoise, fitToBudget, isWhitespaceOnlyHunk, parseDiff, parseHunks,
} from '../src/pipeline/diffParser.js';

const limits = { maxFiles: 100, maxCharsPerFile: 5000 };
const file = (overrides) => ({
  path: 'src/a.js', previousPath: null, status: 'modified', additions: 1, deletions: 1,
  patch: '@@ -1 +1 @@\n-const a = 1;\n+const a = 2;', ...overrides,
});
const wsOnly = (patch, path = 'src/a.js') => isWhitespaceOnlyHunk(parseHunks(patch)[0], path);
const reasonFor = (overrides) => parseDiff([file(overrides)], limits).filtered[0]?.reason;

test('classifies noise paths without catching similar source files', () => {
  assert.equal(classifyNoise('packages/x/package-lock.json'), 'lockfile');
  assert.equal(classifyNoise('Cargo.lock'), 'lockfile');
  assert.equal(classifyNoise('img/Logo.SVG'), 'asset');
  assert.equal(classifyNoise('js/app.min.js'), 'minified');
  assert.equal(classifyNoise('dist/index.js'), 'generated');
  for (const path of ['src/distance.js', 'package.json', 'src/admin.js', 'src/lock.js']) {
    assert.equal(classifyNoise(path), null, path);
  }
});

test('treats re-indentation as noise in JS but not in Python or YAML', () => {
  const patch = '@@ -1 +1 @@\n-  return x\n+    return x';
  assert.equal(wsOnly(patch), true);
  assert.equal(wsOnly(patch, 'a.py'), false);
  assert.equal(wsOnly(patch, 'ci.yml'), false);
});

test('keeps moved lines, which have identical removed and added text', () => {
  assert.equal(wsOnly('@@ -1,3 +1,3 @@\n-save();\n validate();\n+save();'), false);
});

test('ignores blank lines, CRLF changes and missing-newline markers', () => {
  assert.equal(wsOnly('@@ -1 +1,2 @@\n a\n+\n+   '), true);
  assert.equal(wsOnly('@@ -1 +1 @@\n-a\r\n+a\n\\ No newline at end of file'), true);
});

test('drops only the whitespace hunks from a mixed file', () => {
  const { analyzed } = parseDiff([file({ patch: '@@ -1 +1 @@\n-a\n+  a\n@@ -9 +9 @@\n-b\n+c' })], limits);
  assert.doesNotMatch(analyzed[0].diff, /@@ -1 /);
  assert.match(analyzed[0].diff, /@@ -9 [^]*\+c/);
});

test('explains every file it cannot analyze', () => {
  assert.equal(reasonFor({ patch: null, additions: 9000 }), 'patch_unavailable');
  assert.equal(reasonFor({ patch: null, additions: 0, deletions: 0 }), 'no_text_changes');
  assert.equal(reasonFor({ patch: `@@ -1 +1 @@\n+${'x'.repeat(3000)}` }), 'minified');
  assert.equal(reasonFor({ path: 'README.md', patch: `@@ -1 +1 @@\n+${'word '.repeat(300)}` }), undefined);
  assert.equal(reasonFor({ status: 'renamed', previousPath: 'src/old.js', patch: null, additions: 0, deletions: 0 }), undefined);
});

test('truncation keeps the header and late signatures within budget', () => {
  const body = Array.from({ length: 2000 }, (_, i) => `+  doWork(${i});`);
  const patch = ['@@ -1,1 +1,2002 @@ class Big {', ...body, '-export function save(a, b) {', '+export function save(b, a) {'].join('\n');
  const { text, truncated } = fitToBudget('diff --git a/big.js b/big.js', parseHunks(patch), 3000);
  assert.equal(truncated, true);
  assert.ok(text.length <= 3000, `length ${text.length}`);
  assert.match(text, /^diff --git a\/big\.js/);
  assert.match(text, /class Big/);
  assert.match(text, /\+  doWork\(0\)/);
  assert.match(text, /-export function save\(a, b\)/);
  assert.match(text, /\+export function save\(b, a\)/);
  assert.match(text, /lines omitted/);
});

test('truncation stays bounded with thousands of hunks', () => {
  const patch = Array.from({ length: 3000 }, (_, i) => `@@ -${i} +${i} @@\n-a${i}\n+b${i}`).join('\n');
  const { text } = fitToBudget('h', parseHunks(patch), 4000);
  assert.ok(text.length <= 4100);
  assert.match(text, /further hunks omitted/);
});

test('the file cap keeps source over docs and reports the rest', () => {
  const files = [file({ path: 'docs/a.md', additions: 900 }), file({ path: 'src/b.js' })];
  const { analyzed, filtered } = parseDiff(files, { ...limits, maxFiles: 1 });
  assert.deepEqual(analyzed.map((f) => f.path), ['src/b.js']);
  assert.deepEqual(filtered, [{ path: 'docs/a.md', reason: 'over_file_limit' }]);
});
