/** Renders `code` spans. All other text stays plain, so no markup gets through. */
export default function InlineCode({ children }) {
  return children.split(/`([^`]+)`/).map((part, i) =>
    i % 2 === 1 ? (
      <code key={i} className="rounded bg-page px-1 py-px font-mono text-[0.88em] [overflow-wrap:anywhere]">
        {part}
      </code>
    ) : (
      part
    ),
  );
}
