import { useEffect, useState } from 'react';

/** Shows real elapsed time. The API reports no progress, so none is implied. */
export default function RunProgress({ onCancel }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <section className="rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3 sm:px-8">
        <p>
          <span role="status">Reading the diff and writing the changelog.</span>{' '}
          <span className="tabular-nums text-muted">{seconds} s</span>
        </p>
        <button type="button" onClick={onCancel} className="btn btn-quiet">
          Cancel
        </button>
      </div>
      <div className="space-y-10 px-5 py-8 sm:px-8" aria-hidden>
        {[2, 3].map((rows) => (
          <div key={rows}>
            <div className="skeleton h-5 w-40" />
            {Array.from({ length: rows }, (_, i) => (
              <div key={i} className="mt-6 grid gap-3 md:grid-cols-[minmax(0,1fr)_15rem] md:gap-8">
                <div className="space-y-2.5">
                  <div className="skeleton h-4 w-3/5" />
                  <div className="skeleton h-3.5 w-full" />
                  <div className="skeleton h-3.5 w-4/5" />
                </div>
                <div className="skeleton h-6 w-44" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
