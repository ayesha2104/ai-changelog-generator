/**
 * USD per 1M tokens, from https://api-docs.deepseek.com/quick_start/pricing
 * (checked 2026-12-27). Rates are off-peak; peak hours cost twice as much.
 * To price another provider's model, add it here. Models that are not listed
 * report a cost of null, because a wrong number is worse than a missing one.
 */
const PRICES = {
  'deepseek-flash': { cachedInput: 0.003, input: 0.15, output: 0.6, deepseekPeak: true },
  'deepseek-v4-pro': { cachedInput: 0.022, input: 0.66, output: 1.98, deepseekPeak: true },
};

/**
 * Peak is 01:00-04:00 and 06:00-10:00 UTC, Monday to Friday. Chinese public
 * holidays are billed off-peak but not modeled, so cost is overestimated then.
 */
export function isDeepseekPeak(date) {
  const day = date.getUTCDay();
  const hour = date.getUTCHours();
  return day >= 1 && day <= 5 && ((hour >= 1 && hour < 4) || (hour >= 6 && hour < 10));
}

/** Cost of one call in USD, or null if the model has no known price. */
export function estimateCost(model, { inputTokens, cachedInputTokens, outputTokens }, date) {
  const price = PRICES[model];
  if (!price) return null;
  const multiplier = price.deepseekPeak && isDeepseekPeak(date) ? 2 : 1;
  const perMillion =
    (inputTokens - cachedInputTokens) * price.input +
    cachedInputTokens * price.cachedInput +
    outputTokens * price.output;
  return (perMillion * multiplier) / 1_000_000;
}
