/**
 * Renders the grounded changelog as Markdown.
 *
 * Bullet text is model output shaped by untrusted input, so markup is escaped
 * and URLs become inert code. The only live links are commit links built here.
 */
const HEADINGS = {
  breaking_changes: 'Breaking Changes',
  new_features: 'New Features',
  bug_fixes: 'Bug Fixes',
  performance_and_refactors: 'Performance & Refactors',
};

const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s`<>)\]]+/gi;

export function escapeMarkdown(text) {
  return text
    .replace(/\s+/g, ' ')
    .split(/(`[^`]+`)/) // Leave inline code alone: it is already inert.
    .map((part, i) => (i % 2 === 1
      ? part
      : part
          .split(new RegExp(`(${URL_PATTERN.source})`, 'gi'))
          .map((piece, j) => (j % 2 === 1 ? `\`${piece}\`` : piece.replace(/[\\`*_[\]<>#|~]/g, '\\$&')))
          .join('')))
    .join('');
}

export function renderMarkdown(changelog, source) {
  const lines = [`# Release notes: ${escapeMarkdown(source.label)}`, ''];

  const renderCommits = (citations) => [...new Set(citations.map((c) => c.commit_sha))]
    .map((sha) => {
      const short = `\`${sha.slice(0, 7)}\``;
      return source.repo_url ? `[${short}](${source.repo_url}/commit/${sha})` : short;
    })
    .join(', ');

  for (const [category, heading] of Object.entries(HEADINGS)) {
    if (changelog[category].length === 0) continue;
    lines.push(`## ${heading}`, '');
    for (const item of changelog[category]) {
      lines.push(`- **${escapeMarkdown(item.title)}**: ${escapeMarkdown(item.description)} (${renderCommits(item.citations)})`);
    }
    lines.push('');
  }

  if (lines.length === 2) lines.push('No user-facing changes found.', '');
  return lines.join('\n');
}
