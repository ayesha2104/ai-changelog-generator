const EXAMPLES = [
  { repo: 'expressjs/cors', base: 'v2.8.4', head: 'v2.8.5' },
  { repo: 'sindresorhus/ky', base: 'v1.7.0', head: 'v1.7.1' },
];

export default function EmptyState({ onPick }) {
  return (
    <section className="rounded-xl border border-line bg-surface px-5 py-10 sm:px-10 sm:py-14">
      <h2 className="text-2xl font-semibold">Turn a git diff into release notes you can check</h2>
      <p className="mt-3 max-w-[62ch] leading-relaxed text-muted">
        Pick a repository and two refs. Each line of the changelog cites the commits and files behind it, and any line
        without real evidence is thrown out.
      </p>
      <p className="mt-3 max-w-[62ch] leading-relaxed text-muted">
        First time here? Load sample diff runs a small built-in release and needs no GitHub token.
      </p>
      <h3 className="mt-8 text-sm font-medium text-muted">Fill in a public repository</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {EXAMPLES.map((example) => (
          <li key={example.repo}>
            <button type="button" onClick={() => onPick(example)} className="btn btn-quiet h-auto whitespace-normal py-2 text-left">
              {example.repo}
              <span className="font-normal text-muted">
                {example.base} to {example.head}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
