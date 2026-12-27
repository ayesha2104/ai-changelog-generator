/**
 * Provider-neutral JSON completions over any OpenAI-compatible API.
 *
 * DeepSeek offers JSON mode but not `json_schema` output, and documents that
 * JSON mode can return blank content. So the schema is enforced here: validate
 * with Zod, and on failure tell the model exactly what was wrong and retry.
 */
import OpenAI from 'openai';
import { z } from 'zod';
import { AppError } from '../lib/errors.js';

const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 180_000;
const NETWORK_RETRIES = 3; // The SDK backs off on 408, 409, 429, 5xx and dropped connections.

const FATAL_STATUS = {
  400: 'The LLM provider rejected the request. Check the model names and reasoning settings.',
  401: 'The LLM provider rejected LLM_API_KEY.',
  402: 'The LLM account has insufficient balance.',
  403: 'The LLM API key is not allowed to use this model.',
  404: 'LLM model or endpoint not found. Check LLM_BASE_URL and the model names.',
  422: 'The LLM provider rejected the request parameters.',
};

function toAppError(error, signal) {
  if (error instanceof AppError) return error;
  if (signal?.aborted) {
    return new AppError(499, 'client_closed_request', 'Request cancelled.', { fatal: true, cause: error });
  }
  const message = FATAL_STATUS[error.status];
  if (message) return new AppError(502, 'llm_request_rejected', message, { fatal: true, cause: error });
  return new AppError(502, 'llm_unavailable', 'The LLM provider did not respond successfully.', { cause: error });
}

/** Returns `{ data }` or `{ problem }`, where `problem` is feedback for the model. */
function parseResponse(choice, schema) {
  const content = choice?.message?.content?.trim() ?? '';
  if (choice?.finish_reason === 'length') {
    return { problem: 'The response was cut off by the length limit. Return the same JSON, more concisely.' };
  }
  if (!content) return { problem: 'The response was empty. Return the JSON object.' };

  let json;
  try {
    // Some compatible providers wrap JSON in a code fence.
    json = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    return { problem: 'The response was not valid JSON. Return exactly one JSON object.' };
  }
  const result = schema.safeParse(json);
  if (result.success) return { data: result.data };
  return { problem: `The JSON did not match the required schema:\n${z.prettifyError(result.error)}` };
}

export function createLlmClient(config) {
  const openai = new OpenAI({
    apiKey: config.LLM_API_KEY ?? 'missing', // assertReady stops any request without a key.
    baseURL: config.LLM_BASE_URL,
    maxRetries: NETWORK_RETRIES,
    timeout: REQUEST_TIMEOUT_MS,
  });

  function assertReady() {
    if (!config.LLM_API_KEY) {
      throw new AppError(503, 'llm_key_missing',
        'No API key yet. Add it after LLM_API_KEY= in server/.env and save the file.', { fatal: true });
    }
  }

  /**
   * @param {object} options
   * @param {(data) => string[]} [options.check] Finds problems a schema cannot
   *   express. They earn one correction round, after which the better answer is
   *   returned and the caller deals with whatever remains.
   * @param {(call) => void} [options.onCall] Called for every billed request,
   *   including the ones whose output was unusable.
   */
  async function completeJson({
    model, reasoningEffort, maxTokens, system, user, schema, check = () => [], onCall, signal,
  }) {
    assertReady();
    let correction = null;
    let best = null;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
      if (correction) {
        if (correction.previous) messages.push({ role: 'assistant', content: correction.previous });
        messages.push({ role: 'user', content: correction.feedback });
      }

      const startedAt = new Date();
      const timer = performance.now();
      let response;
      try {
        response = await openai.chat.completions.create({
          model,
          messages,
          max_tokens: maxTokens,
          response_format: { type: 'json_object' },
          reasoning_effort: reasoningEffort,
          // Thinking mode ignores temperature, so only send it when it counts.
          ...(reasoningEffort === 'none' ? { temperature: 0 } : {}),
        }, { signal });
      } catch (error) {
        if (best && !signal?.aborted) return best.data;
        throw toAppError(error, signal);
      }
      onCall?.({ model, usage: response.usage, latencyMs: performance.now() - timer, startedAt });

      const choice = response.choices?.[0];
      if (choice?.finish_reason === 'content_filter') {
        if (best) return best.data;
        throw new AppError(502, 'llm_content_filtered', 'The LLM provider filtered the response.');
      }

      const { data, problem } = parseResponse(choice, schema);
      let feedback = problem;
      if (data) {
        const issues = check(data);
        if (issues.length === 0) return data;
        if (best) return issues.length <= best.issues.length ? data : best.data;
        best = { data, issues };
        feedback = `The JSON has these problems:\n${issues.map((i) => `- ${i}`).join('\n')}`;
      }
      correction = {
        previous: choice?.finish_reason === 'length' ? null : choice?.message?.content?.trim(),
        feedback: `${feedback}\n\nReturn the complete corrected JSON object and nothing else.`,
      };
    }

    if (best) return best.data;
    throw new AppError(502, 'llm_invalid_output', `The model did not return valid JSON after ${MAX_ATTEMPTS} attempts.`);
  }

  return { completeJson, assertReady };
}
