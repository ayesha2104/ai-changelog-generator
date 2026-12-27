/** Tracks tokens, cost and latency for each phase of one pipeline run. */
import { estimateCost } from '../llm/pricing.js';

const emptyPhase = () => ({
  models: new Set(), calls: 0, inputTokens: 0, cachedInputTokens: 0,
  outputTokens: 0, reasoningTokens: 0, costUsd: 0, latencyMs: 0,
});

const roundCost = (usd) => (usd === null ? null : Number(usd.toFixed(6)));
const addCost = (a, b) => (a === null || b === null ? null : a + b);

const format = (p) => ({
  models: [...p.models],
  calls: p.calls,
  input_tokens: p.inputTokens,
  cached_input_tokens: p.cachedInputTokens,
  output_tokens: p.outputTokens,
  reasoning_tokens: p.reasoningTokens, // Already counted in output_tokens.
  total_tokens: p.inputTokens + p.outputTokens,
  estimated_cost_usd: roundCost(p.costUsd),
  latency_ms: Math.round(p.latencyMs),
});

export function createTelemetry() {
  const startedAt = performance.now();
  const phases = { map: emptyPhase(), reduce: emptyPhase() };
  let ingestMs = 0;

  /** Wall-clock time. Map calls overlap, so summing them would overstate it. */
  async function timePhase(name, run) {
    const start = performance.now();
    try {
      return await run();
    } finally {
      const elapsed = performance.now() - start;
      if (name === 'ingest') ingestMs += elapsed;
      else phases[name].latencyMs += elapsed;
    }
  }

  function recordCall(name, { model, usage, startedAt: calledAt }) {
    const phase = phases[name];
    const tokens = {
      inputTokens: usage?.prompt_tokens ?? 0,
      // DeepSeek's own field first, then the OpenAI-style one.
      cachedInputTokens: usage?.prompt_cache_hit_tokens ?? usage?.prompt_tokens_details?.cached_tokens ?? 0,
      outputTokens: usage?.completion_tokens ?? 0,
    };
    phase.models.add(model);
    phase.calls += 1;
    phase.inputTokens += tokens.inputTokens;
    phase.cachedInputTokens += tokens.cachedInputTokens;
    phase.outputTokens += tokens.outputTokens;
    phase.reasoningTokens += usage?.completion_tokens_details?.reasoning_tokens ?? 0;
    // Without usage data the cost is unknown, not zero.
    phase.costUsd = addCost(phase.costUsd, usage ? estimateCost(model, tokens, calledAt) : null);
  }

  function report() {
    const { map, reduce } = phases;
    return {
      total: {
        calls: map.calls + reduce.calls,
        input_tokens: map.inputTokens + reduce.inputTokens,
        output_tokens: map.outputTokens + reduce.outputTokens,
        total_tokens: map.inputTokens + map.outputTokens + reduce.inputTokens + reduce.outputTokens,
        estimated_cost_usd: roundCost(addCost(map.costUsd, reduce.costUsd)),
        latency_ms: Math.round(performance.now() - startedAt),
      },
      ingest: { latency_ms: Math.round(ingestMs) },
      map: format(map),
      reduce: format(reduce),
    };
  }

  return { timePhase, recordCall, report };
}
