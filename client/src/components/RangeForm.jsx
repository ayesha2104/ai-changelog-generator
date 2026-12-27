import { X } from 'lucide-react';
import { parseGithubUrl } from '../format.js';

function Field({ label, className, ...input }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <span className="text-sm font-medium text-muted">{label}</span>
      <input
        type="text"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        required
        className="h-10 w-full rounded-lg border border-field bg-surface px-3 text-[0.9375rem] placeholder:text-muted focus-visible:outline-offset-0"
        {...input}
      />
    </label>
  );
}

export default function RangeForm({ range, onChange, onSubmit, onSample, busy }) {
  const set = (field) => (event) => onChange({ ...range, [field]: event.target.value });

  const setRepo = (event) => {
    const parsed = parseGithubUrl(event.target.value);
    onChange(parsed ? { ...range, pullNumber: null, ...parsed } : { ...range, repo: event.target.value });
  };

  const submit = (event) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form onSubmit={submit} className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)_auto_auto]">
      <Field
        label="Repository"
        placeholder="owner/repo or a GitHub link"
        className="col-span-2 lg:col-span-1"
        value={range.repo}
        onChange={setRepo}
      />
      {range.pullNumber ? (
        <div className="col-span-2 flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium text-muted">Range</span>
          <div className="flex h-10 items-center justify-between rounded-lg border border-line bg-sunken pl-3">
            <span className="truncate text-[0.9375rem]">Pull request {range.pullNumber}</span>
            <button
              type="button"
              onClick={() => onChange({ ...range, pullNumber: null })}
              className="grid size-10 shrink-0 place-items-center rounded-lg text-muted hover:text-ink"
              aria-label="Use base and head refs instead"
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        </div>
      ) : (
        <>
          <Field label="Base ref" placeholder="v1.0.0" value={range.base} onChange={set('base')} />
          <Field label="Head ref" placeholder="v1.1.0" value={range.head} onChange={set('head')} />
        </>
      )}
      <button type="submit" disabled={busy} className="btn btn-primary">
        Generate changelog
      </button>
      <button type="button" disabled={busy} onClick={onSample} className="btn btn-quiet">
        Load sample diff
      </button>
    </form>
  );
}
