import { CircleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { fetchHealth, generateChangelog, generateSample } from './api.js';
import ChangelogDocument from './components/ChangelogDocument.jsx';
import EmptyState from './components/EmptyState.jsx';
import RangeForm from './components/RangeForm.jsx';
import RunChecks from './components/RunChecks.jsx';
import RunProgress from './components/RunProgress.jsx';
import TelemetryBar from './components/TelemetryBar.jsx';

const EMPTY_RANGE = { repo: '', base: '', head: '', pullNumber: null };

function noticeFor(health) {
  if (!health.llm_key) return 'One step left: add your API key after LLM_API_KEY= in server/.env and save the file.';
  if (health.models.map.startsWith('mock')) {
    return 'Mock mode: replies are canned and no model is called. Only the sample shows a changelog.';
  }
  return null;
}

export default function App() {
  const [range, setRange] = useState(EMPTY_RANGE);
  const [run, setRun] = useState({ id: 0, busy: false, result: null, error: null });
  const [notice, setNotice] = useState(null);
  const controller = useRef(null);

  useEffect(() => {
    // Checked again on focus, so the notice clears once the key has been saved.
    const check = () => fetchHealth().then((health) => setNotice(noticeFor(health)), () => {});
    check();
    window.addEventListener('focus', check);
    return () => {
      window.removeEventListener('focus', check);
      controller.current?.abort();
    };
  }, []);

  const start = async (generate) => {
    const current = new AbortController();
    controller.current = current;
    setRun((previous) => ({ ...previous, busy: true, error: null }));
    try {
      const result = await generate(current.signal);
      setRun((previous) => ({ id: previous.id + 1, busy: false, result, error: null }));
    } catch (error) {
      // Cancelling or failing brings back the previous changelog, if any.
      const cancelled = error.name === 'AbortError';
      setRun((previous) => ({ ...previous, busy: false, error: cancelled ? null : error.message }));
    }
  };

  const submit = () => {
    const { repo, base, head, pullNumber } = range;
    start((signal) => generateChangelog(pullNumber ? { repo, pullNumber } : { repo, base, head }, signal));
  };
  const loadSample = () => start(generateSample);
  const { busy, result, error } = run;

  return (
    <div className="mx-auto max-w-[86rem] px-4 pb-16 sm:px-6">
      <header className="py-5">
        <h1 className="mb-4 text-lg font-semibold">Changelog Generator</h1>
        <RangeForm range={range} onChange={setRange} onSubmit={submit} onSample={loadSample} busy={busy} />
      </header>

      <main className="space-y-4">
        {notice && <p className="rounded-lg bg-warn-soft px-4 py-3 text-sm text-warn">{notice}</p>}
        {error && (
          <p role="alert" className="flex gap-2 rounded-lg bg-danger-soft px-4 py-3 text-danger">
            <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden />
            {error}
          </p>
        )}
        {busy && <RunProgress onCancel={() => controller.current?.abort()} />}
        {!busy && !result && <EmptyState onPick={(example) => setRange({ ...EMPTY_RANGE, ...example })} />}
        {!busy && result && (
          <>
            <TelemetryBar telemetry={result.telemetry} files={result.files} cached={result.cached} />
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
              {/* A new key resets open evidence and the selected view per run. */}
              <ChangelogDocument key={run.id} result={result} />
              <RunChecks key={`checks-${run.id}`} result={result} />
            </div>
          </>
        )}
      </main>
    </div>
  );
}
