/**
 * Runs `worker` over `items` with at most `limit` in flight, preserving order.
 *
 * This is a pool rather than fixed-size chunks: a slow file only occupies its
 * own slot instead of holding up the rest of its chunk. If a worker throws,
 * the returned promise rejects and no further items are started.
 */
export async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  let stopped = false;

  async function runSlot() {
    while (!stopped && next < items.length) {
      const index = next++;
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        stopped = true;
        throw error;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runSlot));
  return results;
}
