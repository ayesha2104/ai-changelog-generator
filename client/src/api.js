const UNREACHABLE = 'Could not reach the API server. Check that it is running, then try again.';

async function request(path, options) {
  let response;
  try {
    response = await fetch(path, options);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error(UNREACHABLE);
  }
  const body = await response.json().catch(() => null);
  // A dev proxy with no API behind it answers with a bodyless 5xx.
  if (!body) throw new Error(UNREACHABLE);
  if (!response.ok) throw new Error(body.error?.message ?? 'The run failed. Try again.');
  return body;
}

const post = (path, body, signal) =>
  request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

export const fetchHealth = () => request('/api/health');
export const generateChangelog = (range, signal) => post('/api/changelog', range, signal);
export const generateSample = (signal) => post('/api/changelog/sample', {}, signal);
