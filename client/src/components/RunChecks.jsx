import { CircleCheck, TriangleAlert } from 'lucide-react';
import { plural } from '../format.js';

const FILTER_REASONS = {
  lockfile: 'Lockfile',
  asset: 'Image or binary asset',
  minified: 'Minified',
  generated: 'Generated',
  whitespace_only: 'Whitespace changes only',
  no_text_changes: 'No text changes',
  patch_unavailable: 'Too large for GitHub to show',
  over_file_limit: 'Over the file limit',
};
const REJECTION_REASONS = {
  unknown_commit: 'cites a commit that is not in this range',
  unknown_file: 'cites a file that was not analyzed',
  commit_did_not_touch_file: 'cites a commit that did not touch that file',
};

function rejectionReason(item) {
  const reasons = [...new Set(item.invalid_citations.map((c) => REJECTION_REASONS[c.reason]))];
  return reasons.length > 0 ? `It ${reasons.join(' and ')}.` : 'It has no citation.';
}

function Details({ summary, open = false, children }) {
  return (
    <details open={open} className="border-t border-line py-3">
      <summary className="min-h-7 font-medium marker:text-muted">{summary}</summary>
      <ul className="mt-2 space-y-3 text-sm">{children}</ul>
    </details>
  );
}

const Entry = ({ title, note }) => (
  <li>
    <p className="[overflow-wrap:anywhere]">{title}</p>
    <p className="text-muted [overflow-wrap:anywhere]">{note}</p>
  </li>
);

export default function RunChecks({ result }) {
  const { grounding, security, files, warnings } = result;
  const { suspected_injections: injections } = security;
  const clean = warnings.length === 0 && injections.length === 0;

  return (
    <aside aria-label="Run details" className="rounded-xl border border-line bg-surface px-5 pb-2 pt-4">
      <h2 className="text-lg font-semibold">Run details</h2>

      <div className="py-3">
        {clean ? (
          <p className="flex gap-2 text-ok">
            <CircleCheck size={18} className="mt-0.5 shrink-0" aria-hidden />
            <span>
              {grounding.accepted_items === 0
                ? 'Finished without warnings.'
                : `${plural(grounding.accepted_items, 'item')} checked. All cite real commits.`}
            </span>
          </p>
        ) : (
          <ul className="space-y-2 rounded-lg bg-warn-soft px-3 py-3 text-sm text-warn">
            {injections.length > 0 && (
              <li className="flex gap-2">
                <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
                {plural(injections.length, 'place')} in this diff read like instructions to an AI. They were treated as data.
              </li>
            )}
            {warnings.map((warning) => (
              <li key={warning} className="flex gap-2">
                <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
                {warning}
              </li>
            ))}
          </ul>
        )}
      </div>

      {grounding.unreported_breaks.length > 0 && (
        <Details open summary={`${plural(grounding.unreported_breaks.length, 'possible break')} to review`}>
          {grounding.unreported_breaks.map((b) => (
            <Entry key={b.file_path} title={b.file_path} note={b.reason ?? 'No reason given.'} />
          ))}
        </Details>
      )}
      {grounding.rejected_items.length > 0 && (
        <Details summary={`${plural(grounding.rejected_items.length, 'rejected item')}`}>
          {grounding.rejected_items.map((item, i) => (
            <Entry key={i} title={item.title} note={rejectionReason(item)} />
          ))}
        </Details>
      )}
      {injections.length > 0 && (
        <Details summary="Suspicious text">
          {injections.map((finding) => (
            <Entry
              key={`${finding.source}:${finding.location}`}
              title={`“${finding.excerpt}”`}
              note={finding.source === 'commit_message' ? `Commit ${finding.location.slice(0, 7)}` : finding.location}
            />
          ))}
        </Details>
      )}
      {files.failed.length > 0 && (
        <Details summary={`${plural(files.failed.length, 'file')} failed`}>
          {files.failed.map((f) => <Entry key={f.path} title={f.path} note={f.message} />)}
        </Details>
      )}
      {files.truncated.length > 0 && (
        <Details summary={`${plural(files.truncated.length, 'long diff')} shortened`}>
          {files.truncated.map((path) => <Entry key={path} title={path} note="Signatures were kept" />)}
        </Details>
      )}
      {files.filtered.length > 0 && (
        <Details open={files.filtered.length <= 8} summary={`${plural(files.filtered.length, 'file')} filtered out`}>
          {files.filtered.map((f) => <Entry key={f.path} title={f.path} note={FILTER_REASONS[f.reason] ?? f.reason} />)}
        </Details>
      )}
    </aside>
  );
}
