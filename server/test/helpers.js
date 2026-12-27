import { createServer } from 'node:http';
import { createApp } from '../src/app.js';
import { parseConfig } from '../src/config.js';
import { createGithubClient } from '../src/github/githubClient.js';
import { createLlmClient } from '../src/llm/client.js';

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

/**
 * A stand-in for an OpenAI-compatible API. `reply(body, index)` returns a
 * string or object to use as content, or `{ status }` / `{ choice }` to
 * control the response directly.
 */
export async function startFakeLlm(t, reply) {
  const requests = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    requests.push(body);
    const result = await reply(body, requests.length - 1);
    res.setHeader('content-type', 'application/json');
    if (result?.status) {
      res.statusCode = result.status;
      return res.end(JSON.stringify({ error: { message: 'fake error' } }));
    }
    const content = typeof result === 'string' ? result : JSON.stringify(result);
    res.end(JSON.stringify({
      id: 'x', object: 'chat.completion', model: body.model,
      choices: [result?.choice ?? { index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
      usage: {
        prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100,
        prompt_cache_hit_tokens: 400, prompt_cache_miss_tokens: 600,
        completion_tokens_details: { reasoning_tokens: 10 },
      },
    }));
  });
  const url = await listen(server);
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { url, requests };
}

export const testConfig = (env = {}) => parseConfig({ LLM_API_KEY: 'test-key', ...env });

export async function startApp(t, env) {
  const config = testConfig(env);
  const server = createServer(createApp({
    config, llm: createLlmClient(config), github: createGithubClient(config), log: { error() {} },
  }));
  const url = await listen(server);
  t.after(() => { server.closeAllConnections(); server.close(); });
  return async (path, body) => {
    const res = await fetch(url + path, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body ?? {}),
    });
    return { status: res.status, body: await res.json() };
  };
}

export const isMapCall = (body) => body.model === 'deepseek-flash';
export const fileSummary = (overrides = {}) => ({
  technical_change: 'Changed it.', intent: 'Improve it.', change_type: 'refactor',
  alters_public_api: false, alters_schema: false, is_breaking: false, breaking_reason: null, ...overrides,
});
export const emptyDraft = (overrides = {}) => ({
  breaking_changes: [], new_features: [], bug_fixes: [], performance_and_refactors: [], ...overrides,
});
