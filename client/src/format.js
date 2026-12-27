export const formatNumber = (value) => value.toLocaleString('en-US');

export const formatDuration = (ms) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

/** Runs often cost well under a cent, so keep two significant digits. */
export function formatCost(usd) {
  if (usd === null) return 'Unknown';
  if (usd === 0) return '$0';
  if (usd >= 1) return `$${usd.toFixed(2)}`;
  return `$${usd.toFixed(Math.min(6, Math.max(3, 1 - Math.floor(Math.log10(usd)))))}`;
}

export const plural = (count, noun) => `${formatNumber(count)} ${noun}${count === 1 ? '' : 's'}`;

/**
 * Understands pasted GitHub links, so nobody has to split a URL by hand:
 * /compare/v1...v2 fills all three fields, /pull/12 selects that pull request.
 */
export function parseGithubUrl(value) {
  const match = value.trim().match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+\/[^/\s?#]+)(?:\/([^?#]*))?/i);
  if (!match) return null;
  const repo = match[1].replace(/\.git$/, '');
  const rest = decodeURIComponent(match[2] ?? '');
  const compare = rest.match(/^compare\/(.+?)\.{2,3}(.+?)\/?$/);
  if (compare) return { repo, base: compare[1], head: compare[2] };
  const pull = rest.match(/^pull\/(\d+)/);
  if (pull) return { repo, pullNumber: Number(pull[1]) };
  return { repo };
}
