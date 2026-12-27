/**
 * Runs the real server against a local stand-in for the LLM, for working on
 * the UI without an API key: `npm run dev:mock`.
 *
 * Only the sample gets a meaningful changelog. Its text is canned, the model
 * is reported as "mock", and cost is reported as unknown.
 */
import { createServer } from 'node:http';
import { createApp } from '../src/app.js';
import { parseConfig } from '../src/config.js';
import { loadSampleComparison } from '../src/fixtures/sample.js';
import { createGithubClient } from '../src/github/githubClient.js';
import { createLlmClient } from '../src/llm/client.js';

const sample = await loadSampleComparison();
const item = (title, description, ...paths) => ({
  title,
  description,
  citations: paths.map((path) => ({
    commit_sha: sample.files.find((f) => f.path === path).commitShas[0].slice(0, 12),
    file_path: path,
  })),
});

const SAMPLE_CHANGELOG = {
  breaking_changes: [item(
    '`createCharge` now takes the amount in cents',
    'It previously took dollars and converted them. Pass `1250` instead of `12.5`, or customers will be charged a hundredth of the intended amount.',
    'src/client.js')],
  new_features: [item('Refund charges with `createRefund`',
    'Refunds a charge in full, or in part when you pass an `amount`. You can also record a `reason`.',
    'src/refunds.js', 'src/index.js')],
  bug_fixes: [item('Webhook signatures are compared in constant time',
    '`verifySignature` no longer leaks timing information, and it returns `false` for malformed signatures.',
    'src/webhooks.js')],
  performance_and_refactors: [item('Faster currency formatting',
    '`formatAmount` reuses one formatter per currency instead of building one on every call.',
    'src/money.js')],
};
const EMPTY = { breaking_changes: [], new_features: [], bug_fixes: [], performance_and_refactors: [] };
const FILE_SUMMARY = {
  technical_change: 'Mock summary.', intent: 'Mock intent.', change_type: 'refactor',
  alters_public_api: false, alters_schema: false, is_breaking: false, breaking_reason: null,
};

const llm = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const { model, messages } = JSON.parse(raw);
  const isReduce = model === 'mock-reduce';
  const isSample = messages[1].content.includes('src/refunds.js');
  const reply = isReduce ? (isSample ? SAMPLE_CHANGELOG : EMPTY) : FILE_SUMMARY;
  await new Promise((resolve) => setTimeout(resolve, isReduce ? 1800 : 700));
  const [input, output] = [raw, JSON.stringify(reply)].map((text) => Math.ceil(text.length / 4));
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({
    id: 'mock', object: 'chat.completion', model,
    choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(reply) } }],
    usage: { prompt_tokens: input, completion_tokens: output, total_tokens: input + output },
  }));
});

llm.listen(0, '127.0.0.1', () => {
  const config = parseConfig({
    PORT: process.env.PORT,
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    LLM_API_KEY: 'mock',
    LLM_BASE_URL: `http://127.0.0.1:${llm.address().port}`,
    MAP_MODEL: 'mock-map',
    REDUCE_MODEL: 'mock-reduce',
  });
  createApp({ config, llm: createLlmClient(config), github: createGithubClient(config) })
    .listen(config.PORT, () => console.log(`Mock API on http://localhost:${config.PORT} (no real model is called)`));
});
