import { Check, Copy, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import ChangeItem from './ChangeItem.jsx';

const SECTIONS = [
  ['breaking_changes', 'Breaking changes'],
  ['new_features', 'New features'],
  ['bug_fixes', 'Bug fixes'],
  ['performance_and_refactors', 'Performance and refactors'],
];
const VIEWS = [
  ['preview', 'Preview'],
  ['markdown', 'Markdown'],
];

function CopyButton({ text }) {
  const [state, setState] = useState('idle');
  useEffect(() => {
    if (state === 'idle') return undefined;
    const timer = setTimeout(() => setState('idle'), 2500);
    return () => clearTimeout(timer);
  }, [state]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState('failed');
    }
  };
  const label = { idle: 'Copy Markdown', copied: 'Copied', failed: 'Copy blocked, use the Markdown view' }[state];

  return (
    <button type="button" onClick={copy} className="btn btn-quiet">
      {state === 'copied' ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
      <span aria-live="polite">{label}</span>
    </button>
  );
}

export default function ChangelogDocument({ result }) {
  const [view, setView] = useState('preview');
  const { source, changelog, evidence, markdown } = result;
  const sections = SECTIONS.filter(([key]) => changelog[key].length > 0);

  return (
    <article className="min-w-0 rounded-xl border border-line bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line px-5 py-4 sm:px-8">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">{source.label}</h2>
          <p className="text-sm text-muted">
            {source.compare_url ? (
              <a
                href={source.compare_url}
                target="_blank"
                rel="noreferrer"
                className="underline decoration-line underline-offset-4 hover:text-ink hover:decoration-current"
              >
                {source.repo}
              </a>
            ) : (
              `${source.repo} (fictional sample)`
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="View" className="flex rounded-lg border border-line bg-sunken p-0.5">
            {VIEWS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={view === key}
                onClick={() => setView(key)}
                className={`min-h-[2.125rem] rounded-md px-3 text-[0.9375rem] font-medium transition-colors ${
                  view === key ? 'bg-accent-soft text-accent-strong' : 'text-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <CopyButton text={markdown} />
        </div>
      </header>

      {view === 'markdown' ? (
        <pre className="whitespace-pre-wrap px-5 py-6 font-mono text-sm leading-relaxed [overflow-wrap:anywhere] sm:px-8">{markdown}</pre>
      ) : (
        <div className="px-5 pb-4 pt-2 sm:px-8">
          {sections.length === 0 && (
            <p className="max-w-[62ch] py-8 leading-relaxed text-muted">
              No user-facing changes found in this range. The run details list any files that were skipped and why.
            </p>
          )}
          {sections.map(([key, heading]) => {
            const breaking = key === 'breaking_changes';
            return (
              <section key={key} className="pt-6">
                <h2 className={`flex items-center gap-2 text-lg font-semibold ${breaking ? 'text-danger' : ''}`}>
                  {breaking && <TriangleAlert size={18} aria-hidden />}
                  {heading}
                </h2>
                <ul className="divide-y divide-line">
                  {changelog[key].map((item, i) => (
                    <ChangeItem key={i} item={item} evidence={evidence} repoUrl={source.repo_url} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </article>
  );
}
