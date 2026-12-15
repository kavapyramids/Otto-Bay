import { MARKER, markerWord, type Lane } from '../lib/lanes.ts'

/** A person's status: a filled 10px dot and its word, always together, never colour alone. "Any groomer" has none. */
export default function StatusDot({ kind, className = '', children }: { kind: Lane['kind']; className?: string; children?: string }) {
  if (kind === 'any') return null
  const m = MARKER[kind]
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold ${m.text} ${className}`}>
      <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${m.dot}`} />
      {markerWord(kind)}
      {children}
    </span>
  )
}
