/**
 * Environment configuration, validated once at startup so a bad value fails
 * with a readable message instead of surfacing halfway through a paid run.
 */
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { z } from 'zod';

const ReasoningEffort = z.enum(['none', 'low', 'high', 'max']);

const EnvSchema = z.object({
  // Optional so the app can start and explain what is missing. See llm/client.js.
  LLM_API_KEY: z.string().trim().optional(),
  LLM_BASE_URL: z.url().default('https://api.deepseek.com'),
  MAP_MODEL: z.string().default('deepseek-flash'),
  REDUCE_MODEL: z.string().default('deepseek-v4-pro'),
  MAP_REASONING_EFFORT: ReasoningEffort.default('none'),
  REDUCE_REASONING_EFFORT: ReasoningEffort.default('low'),

  GITHUB_TOKEN: z.string().optional(),
  GITHUB_API_URL: z.url().default('https://api.github.com'),

  PORT: z.coerce.number().int().min(0).max(65535).default(8787),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  RATE_LIMIT_PER_15_MIN: z.coerce.number().int().positive().default(20),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),

  MAP_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
  MAX_FILES: z.coerce.number().int().min(1).max(300).default(120),
  MAX_DIFF_CHARS_PER_FILE: z.coerce.number().int().min(2000).default(24_000),
});

/** `GITHUB_TOKEN=` in a .env file yields '', which should mean "not set". */
const withoutBlanks = (env) => Object.fromEntries(
  Object.entries(env).filter(([, value]) => value !== undefined && String(value).trim() !== ''),
);

export function parseConfig(env) {
  const result = EnvSchema.safeParse(withoutBlanks(env));
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}

/** Loads server/.env if it exists. Real environment variables take precedence. */
export function loadConfig() {
  let file = {};
  try {
    file = parseEnv(readFileSync(new URL('../.env', import.meta.url), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return parseConfig({ ...file, ...withoutBlanks(process.env) });
}
