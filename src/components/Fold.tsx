import { ChevronDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'

/** Open or closed for every folding section, per person per device: one localStorage entry, a map of "person/id" to a boolean. */
const STORE_KEY = 'gb-folds'

function readFolds(): Record<string, boolean> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {}
  } catch {
    return {}
  }
}

function saveFold(key: string, open: boolean): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ ...readFolds(), [key]: open }))
  } catch {
    // Private browsing or a full disk: the section still works, it just forgets next time.
  }
}

interface FoldProps {
  /** Stable name for this section, e.g. "office-done". */
  id: string
  /** Who is looking, so two people on one device keep their own choices. */
  person?: string
  title: string
  count?: number
  /** One line shown beside the title while the section is closed. */
  summary?: ReactNode
  /** Used until the person chooses. */
  defaultOpen?: boolean
  /** The title's heading level: h2, or h3 when the fold sits under another section. */
  level?: 'h2' | 'h3'
  /** Corners: 'lg' (12px) for a page-level card on a page already in the Phase 32 look (Office), 'md' elsewhere until its page is done. */
  rounded?: 'md' | 'lg'
  /** A function gets whether the section is open, for content that should load only once it has been opened. */
  children: ReactNode | ((open: boolean) => ReactNode)
}

export default function Fold({ id, person = '', title, count, summary, defaultOpen = false, level: Heading = 'h2', rounded = 'md', children }: FoldProps) {
  const key = `${person}/${id}`
  const [open, setOpen] = useState(() => readFolds()[key] ?? defaultOpen)

  return (
    <details
      open={open}
      onToggle={(e) => {
        const now = e.currentTarget.open
        if (now === open) return
        setOpen(now)
        saveFold(key, now)
      }}
      className={`${rounded === 'lg' ? 'rounded-lg' : 'rounded-md'} border border-line bg-surface`}
    >
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-2.5 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <Heading className="font-display text-xl font-semibold">{title}</Heading>
        {count !== undefined && <span className="rounded-full border border-line px-2 font-mono text-sm">{count}</span>}
        {summary && !open && <span className="min-w-0 flex-1 truncate text-sm text-ink-muted">{summary}</span>}
        <ChevronDown aria-hidden className={`ml-auto size-5 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
      </summary>
      <div className="space-y-3 px-4 pb-4">{typeof children === 'function' ? children(open) : children}</div>
    </details>
  )
}
