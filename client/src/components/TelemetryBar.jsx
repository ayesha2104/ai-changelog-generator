import { formatCost, formatDuration, formatNumber } from '../format.js';

const PHASES = [
  { key: 'ingest', label: 'Fetch', shade: 'bg-phase-fetch' },
  { key: 'map', label: 'Map', shade: 'bg-phase-map' },
  { key: 'reduce', label: 'Reduce', shade: 'bg-phase-reduce' },
];

function Reading({ label, value, children, className = '' }) {
  return (
    <div className={`min-w-0 bg-surface px-5 py-3 lg:py-4 ${className}`}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd>
        <span className="text-lg font-semibold tabular-nums">{value}</span>
        <div className="mt-1 text-sm tabular-nums text-muted">{children}</div>
      </dd>
    </div>
  );
}

export default function TelemetryBar({ telemetry, files, cached }) {
  const { total, map, reduce } = telemetry;
  const models = [...new Set([...map.models, ...reduce.models])];

  return (
    <section aria-label="Run telemetry" className="overflow-hidden rounded-xl border border-line bg-surface">
      {/* The 1px gaps show the line color, so dividers follow any column count. */}
      <dl className="grid grid-cols-2 gap-px bg-line lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <Reading className="col-span-2 lg:col-span-1" label="Total latency" value={formatDuration(total.latency_ms)}>
          <div className="mb-1.5 mt-2 flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
            {PHASES.map(({ key, shade }) => (
              <div key={key} className={shade} style={{ flexGrow: Math.max(telemetry[key].latency_ms, 1) }} />
            ))}
          </div>
          <ul className="flex flex-wrap gap-x-4">
            {PHASES.map(({ key, label, shade }) => (
              <li key={key} className="flex items-center gap-1.5">
                <span className={`size-2 rounded-full ${shade}`} aria-hidden />
                {label} {formatDuration(telemetry[key].latency_ms)}
              </li>
            ))}
          </ul>
        </Reading>
        <Reading label="Files analyzed" value={`${files.analyzed} of ${files.total}`}>
          {files.filtered.length} filtered out
        </Reading>
        <Reading label="Tokens used" value={formatNumber(total.total_tokens)}>
          {formatNumber(total.input_tokens)} in, {formatNumber(total.output_tokens)} out
        </Reading>
        <Reading className="col-span-2 lg:col-span-1" label="Estimated cost" value={formatCost(total.estimated_cost_usd)}>
          {total.estimated_cost_usd === null
            ? 'No price listed for this model'
            : `Map ${formatCost(map.estimated_cost_usd)}, Reduce ${formatCost(reduce.estimated_cost_usd)}`}
        </Reading>
      </dl>
      {(models.length > 0 || cached) && (
        <p className="border-t border-line px-5 py-2.5 text-sm text-muted">
          {models.length > 0 && `${total.calls} model calls to ${models.join(' and ')}.`}
          {cached && ' This sample was generated earlier, so these are the numbers from that run.'}
        </p>
      )}
    </section>
  );
}
