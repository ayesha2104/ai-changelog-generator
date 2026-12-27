import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import Evidence from './Evidence.jsx';
import InlineCode from './InlineCode.jsx';

const VISIBLE_CITATIONS = 3;

export default function ChangeItem({ item, evidence, repoUrl }) {
  const panelId = useId();
  const [openIndex, setOpenIndex] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? item.citations : item.citations.slice(0, VISIBLE_CITATIONS);
  const hiddenCount = item.citations.length - visible.length;

  return (
    <li className="grid gap-x-8 gap-y-3 py-5 md:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="max-w-[68ch]">
        <h3 className="font-semibold">
          <InlineCode>{item.title}</InlineCode>
        </h3>
        <p className="mt-1 leading-relaxed text-muted">
          <InlineCode>{item.description}</InlineCode>
        </p>
      </div>

      <ul className="space-y-1.5" aria-label="Evidence">
        {visible.map((citation, index) => {
          const open = openIndex === index;
          return (
            <li key={`${citation.commit_sha}:${citation.file_path}`}>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                title={`${citation.file_path} in ${citation.commit_sha}`}
                onClick={() => setOpenIndex(open ? null : index)}
                className="group flex min-h-8 w-full items-center gap-2 rounded-md text-left text-sm"
              >
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-mono text-[0.8125rem] transition-colors ${
                    open ? 'bg-accent text-on-accent' : 'bg-accent-soft text-accent-strong group-hover:bg-accent group-hover:text-on-accent'
                  }`}
                >
                  {citation.commit_sha.slice(0, 7)}
                  <ChevronDown size={13} aria-hidden className={`transition-transform ${open ? 'rotate-180' : ''}`} />
                </span>
                {/* Truncate from the left: the end of a path identifies the file. */}
                <span className="truncate text-muted [direction:rtl] group-hover:text-ink">
                  <bdi>{citation.file_path}</bdi>
                </span>
              </button>
            </li>
          );
        })}
        {hiddenCount > 0 && (
          <li>
            <button type="button" onClick={() => setShowAll(true)} className="min-h-8 text-sm font-medium text-accent hover:text-accent-strong">
              Show {hiddenCount} more
            </button>
          </li>
        )}
      </ul>

      {openIndex !== null && (
        <Evidence
          key={openIndex}
          id={panelId}
          citation={item.citations[openIndex]}
          evidence={evidence}
          repoUrl={repoUrl}
        />
      )}
    </li>
  );
}
