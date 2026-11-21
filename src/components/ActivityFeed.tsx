import { format } from 'date-fns'
import { TZDate } from '@date-fns/tz'
import { History } from 'lucide-react'
import { Link } from 'react-router'
import { type ActivityLine } from '../domain/activity.ts'
import { YARD_TZ } from '../lib/time.ts'
import { BTN, PLATE } from './TaskCard.tsx'

/** The recent-activity panel on the office page: plain lines from domain/activity.ts, newest first, then a link to all history. */
export default function ActivityFeed({ lines, bare = false }: { lines: ActivityLine[]; bare?: boolean }) {
  return (
    <section aria-labelledby={bare ? undefined : 'activity-heading'} aria-label={bare ? 'Recent activity' : undefined} className={bare ? '-mx-4' : 'rounded-md border border-line bg-surface'}>
      {/* bare: inside a Fold, which already has the heading and the border. */}
      {!bare && (
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <History aria-hidden className="size-5" />
          <h3 id="activity-heading" className="font-display text-xl font-semibold">
            Recent activity
          </h3>
        </div>
      )}
      {lines.length === 0 ? (
        <p className="px-4 py-3 text-sm text-ink-muted">Jobs sent, started and finished show up here.</p>
      ) : (
        <ul>
          {lines.map((l) => (
            <li key={l.id} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-2 border-b border-line px-4 py-2.5 text-sm last:border-b-0">
              <time dateTime={l.at} className="pt-px font-mono text-xs text-ink-muted">
                {format(new TZDate(l.at, YARD_TZ), 'h:mm')}
              </time>
              <span>
                {l.before}
                {l.rego && <span className={`${PLATE} !text-sm`}>{l.rego}</span>}
                {l.after}
                {l.late && <span className="text-red-text">, {l.late}</span>}
                {l.note && <q className="block text-ink-muted">{l.note}</q>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="p-3">
        <Link to="/history" className={`${BTN} inline-flex min-h-11 w-full items-center justify-center gap-2`}>
          All history
        </Link>
      </div>
    </section>
  )
}
