import { ExternalLink } from 'lucide-react';

function lineStyle(line) {
  if (line.startsWith('@@') || line.startsWith('[')) return 'bg-accent-soft text-accent-strong';
  if (line.startsWith('+')) return 'bg-ok-soft text-ok';
  if (line.startsWith('-')) return 'bg-danger-soft text-danger';
  return '';
}

/** The commit and diff behind one citation. */
export default function Evidence({ id, citation, evidence, repoUrl }) {
  const { commit_sha: sha, file_path: path } = citation;
  // The first two lines are the file header, which the caption already covers.
  const lines = (evidence.diffs[path] ?? '').split('\n').slice(2);

  return (
    <figure id={id} className="unfold mt-4 overflow-hidden rounded-lg border border-line md:col-span-2">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line bg-sunken px-4 py-3 text-sm">
        <div className="min-w-0">
          <p className="font-medium [overflow-wrap:anywhere]">{evidence.commits[sha]}</p>
          <p className="mt-0.5 text-muted [overflow-wrap:anywhere]">
            Full change to {path} in this range
          </p>
        </div>
        {repoUrl ? (
          <a
            href={`${repoUrl}/commit/${sha}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-accent underline decoration-1 underline-offset-4 hover:text-accent-strong"
          >
            Open commit on GitHub
            <ExternalLink size={14} aria-hidden />
          </a>
        ) : (
          <span className="text-muted">Sample data, not on GitHub</span>
        )}
      </figcaption>
      <div className="max-h-96 overflow-auto" tabIndex={0} role="region" aria-label={`Diff of ${path}`}>
        <pre className="w-max min-w-full py-2 font-mono text-[0.8125rem] leading-6">
          {lines.map((line, i) => (
            <div key={i} className={`px-4 ${lineStyle(line)}`}>
              {line || ' '}
            </div>
          ))}
        </pre>
      </div>
    </figure>
  );
}
