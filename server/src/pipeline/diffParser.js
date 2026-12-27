/**
 * Turns raw changed files into compact, meaningful diffs for the Map step.
 *
 * Pure functions with no I/O: fetching lives in github/githubClient.js, so the
 * same parser runs on live repos, the bundled sample and the eval fixtures.
 */

const NOISE_FILENAMES = new Set([
  'package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb',
  'composer.lock', 'cargo.lock', 'poetry.lock', 'uv.lock', 'pipfile.lock', 'gemfile.lock', 'go.sum',
]);

const NOISE_PATTERNS = [
  ['asset', /\.(svg|png|jpe?g|gif|webp|avif|ico|bmp|pdf|woff2?|ttf|otf|eot|mp[34]|mov|webm|zip|gz|jar|wasm)$/i],
  ['minified', /(\.|-)min\.(js|mjs|cjs|css)$/i],
  ['generated', /(\.map|\.snap|\.pb\.go|_pb2(_grpc)?\.py|\.generated\.[a-z]+)$/i],
  ['generated', /(^|\/)(node_modules|vendor|dist|__snapshots__)\//],
];

// Indentation carries meaning in these files, so a re-indent is a real change.
const INDENT_SENSITIVE = /(\.(py|pyi|ya?ml|sass|haml|pug|coffee|nim|fsx?|hs|mk)|(^|\/)makefile)$/i;
const PROSE = /\.(mdx?|txt|rst|adoc)$/i;
const LOW_PRIORITY = /(^|\/)(tests?|__tests__|specs?|docs?|examples?|fixtures)\/|\.(test|spec)\.[a-z]+$|\.(mdx?|txt|rst)$/i;

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/;
const MAX_LINE_CHARS = 400;
const MINIFIED_AVG_LINE_CHARS = 500;

// Changed lines that define a public surface. They survive truncation.
const SIGNATURE = new RegExp(
  '^[+-]\\s*(?:' +
    [
      'export\\b',
      'module\\.exports\\b|exports\\.',
      '(?:(?:public|private|protected|internal|static|async|abstract|final|override|pub(?:\\([^)]*\\))?)\\s+)*' +
        '(?:function|class|interface|type|enum|struct|trait|impl|def|func|fn|module|namespace|record)\\b',
      '(?:public|protected)\\s+.*\\(',
      '(?:app|router|server)\\.(?:get|post|put|patch|delete|use)\\(',
      '(?:CREATE|ALTER|DROP)\\s+(?:TABLE|INDEX|TYPE|COLUMN|VIEW)\\b',
    ].join('|') +
    ')',
  'i',
);

/** Returns the noise category for a path, or null if the file is worth reading. */
export function classifyNoise(path) {
  const filename = path.split('/').pop().toLowerCase();
  if (NOISE_FILENAMES.has(filename)) return 'lockfile';
  return NOISE_PATTERNS.find(([, pattern]) => pattern.test(path))?.[0] ?? null;
}

/** Splits a GitHub `patch` string into hunks. */
export function parseHunks(patch) {
  const hunks = [];
  for (const rawLine of patch.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (HUNK_HEADER.test(line)) hunks.push({ header: line, lines: [] });
    else if (hunks.length > 0) hunks.at(-1).lines.push(line);
  }
  return hunks;
}

/**
 * True when every edit in the hunk only touches whitespace.
 *
 * Removed and added lines are compared within each contiguous block, not
 * across the hunk: a line moved past unchanged code has identical removed and
 * added text, yet reordering statements is a real change.
 */
export function isWhitespaceOnlyHunk(hunk, path) {
  const normalize = INDENT_SENSITIVE.test(path)
    ? (text) => text.trimEnd()
    : (text) => text.trim().replace(/\s+/g, ' ');

  let removed = [];
  let added = [];
  const blockIsNoise = () => {
    const same = removed.length === added.length && removed.every((text, i) => text === added[i]);
    removed = [];
    added = [];
    return same;
  };

  for (const line of hunk.lines) {
    const marker = line[0];
    if (marker === '+' || marker === '-') {
      const text = normalize(line.slice(1));
      if (text !== '') (marker === '+' ? added : removed).push(text);
    } else if (marker !== '\\' && !blockIsNoise()) {
      return false;
    }
  }
  return blockIsNoise();
}

function looksMinified(hunks, path) {
  if (PROSE.test(path)) return false;
  const changed = hunks.flatMap((h) => h.lines).filter((l) => /^[+-]\s*\S/.test(l));
  if (changed.length === 0) return false;
  const total = changed.reduce((sum, line) => sum + line.length, 0);
  return total / changed.length > MINIFIED_AVG_LINE_CHARS;
}

const clipLine = (line) =>
  line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS)} [line clipped]` : line;

const renderHunk = (hunk) => [hunk.header, ...hunk.lines].join('\n');

/** Keeps the first `keep` lines, then only the changed signatures from the rest. */
function condenseHunk(hunk, keep = 0) {
  const rest = hunk.lines.slice(keep);
  const signatures = rest.filter((line) => SIGNATURE.test(line));
  const omitted = rest.length - signatures.length;
  return [
    hunk.header,
    ...hunk.lines.slice(0, keep),
    ...signatures,
    ...(omitted > 0 ? [`[... ${omitted} lines omitted ...]`] : []),
  ].join('\n');
}

/**
 * Fits a file's hunks into `maxChars`.
 *
 * Every hunk starts condensed to its header (git puts the enclosing function
 * there) plus changed signatures. The remaining budget then restores hunks to
 * full text in order. A signature changed at the bottom of a huge file is
 * therefore kept, where a plain slice would lose it.
 */
export function fitToBudget(fileHeader, hunks, maxChars) {
  const clipped = hunks.map((h) => ({ header: clipLine(h.header), lines: h.lines.map(clipLine) }));
  const full = clipped.map(renderHunk);
  const wholeFile = [fileHeader, ...full].join('\n');
  if (wholeFile.length <= maxChars) return { text: wholeFile, truncated: false };

  const parts = clipped.map((hunk) => condenseHunk(hunk));
  let room = maxChars - fileHeader.length - parts.reduce((sum, part) => sum + part.length + 1, 0);

  for (let i = 0; i < parts.length && room > 0; i++) {
    const extra = full[i].length - parts[i].length;
    if (extra <= room) {
      parts[i] = full[i];
      room -= extra;
      continue;
    }
    let keep = 0;
    let cost = 0;
    while (keep < clipped[i].lines.length && cost + clipped[i].lines[keep].length + 1 <= room) {
      cost += clipped[i].lines[keep].length + 1;
      keep++;
    }
    if (keep > 0) {
      parts[i] = condenseHunk(clipped[i], keep);
      room -= cost;
    }
  }

  // Thousands of tiny hunks can overflow even when condensed.
  let used = fileHeader.length;
  let kept = 0;
  while (kept < parts.length && used + parts[kept].length + 1 <= maxChars) {
    used += parts[kept].length + 1;
    kept++;
  }
  const dropped = parts.length - kept;
  const tail = dropped > 0 ? [`[... ${dropped} further hunks omitted ...]`] : [];
  return { text: [fileHeader, ...parts.slice(0, kept), ...tail].join('\n'), truncated: true };
}

function buildFileHeader(file) {
  return [
    `diff --git a/${file.previousPath ?? file.path} b/${file.path}`,
    `status: ${file.status} (+${file.additions} -${file.deletions})`,
  ].join('\n');
}

/** Returns `{ reason }` for noise, or `{ diff, truncated }` for a file to analyze. */
function processFile(file, maxChars) {
  const noise = classifyNoise(file.path);
  if (noise) return { reason: noise };

  const header = buildFileHeader(file);
  if (!file.patch) {
    // A bare rename can still break importers, so the model should see it.
    if (file.status === 'renamed') {
      return { diff: `${header}\n[renamed, no content changes]`, truncated: false };
    }
    // GitHub omits `patch` when a text diff is too large to serve.
    return { reason: file.additions + file.deletions > 0 ? 'patch_unavailable' : 'no_text_changes' };
  }

  const hunks = parseHunks(file.patch);
  if (looksMinified(hunks, file.path)) return { reason: 'minified' };

  const meaningful = hunks.filter((hunk) => !isWhitespaceOnlyHunk(hunk, file.path));
  if (meaningful.length === 0 && file.status !== 'renamed') return { reason: 'whitespace_only' };

  const { text, truncated } = fitToBudget(header, meaningful, maxChars);
  return { diff: text, truncated };
}

/**
 * @param {Array<{path, previousPath, status, additions, deletions, patch}>} files
 * @returns {{ analyzed: object[], filtered: Array<{path: string, reason: string}> }}
 */
export function parseDiff(files, { maxFiles, maxCharsPerFile }) {
  const candidates = [];
  const filtered = [];

  for (const file of files) {
    const { reason, ...parsed } = processFile(file, maxCharsPerFile);
    if (reason) {
      filtered.push({ path: file.path, reason });
    } else {
      const { patch, ...metadata } = file;
      candidates.push({ ...metadata, ...parsed });
    }
  }

  // Over the cap, keep source files before tests and docs, larger changes first.
  const rank = (f) => (LOW_PRIORITY.test(f.path) ? 0 : 1e9) + f.additions + f.deletions;
  const kept = new Set([...candidates].sort((a, b) => rank(b) - rank(a)).slice(0, maxFiles));
  for (const file of candidates) {
    if (!kept.has(file)) filtered.push({ path: file.path, reason: 'over_file_limit' });
  }

  return { analyzed: candidates.filter((file) => kept.has(file)), filtered };
}
