import { History } from 'lucide-react'
import { Link } from 'react-router'
import { activityWhen, type ActivityLine } from '../domain/activity.ts'
import { BTN, PLATE } from './TaskCard.tsx'

/** The recent-activity panel on the office page: plain lines from domain/activity.ts, newest first, then a link to all history. */
export default function ActivityFeed({ lines, now, bare = false }: { lines: ActivityLine[]; /** Today at the yard: earlier entries show their day. */ now: Date; /** Inside a Fold that already has the title and the box. */ bare?: boolean }) {
  // Inside a Fold the box already pads the lines.
  const pad = bare ? 'px-0' : 'px-4'
  return (
    <section aria-labelledby={bare ? undefined : 'activity-heading'} aria-label={bare ? 'Recent activity' : undefined} className={bare ? '' : 'rounded-md border border-line bg-surface'}>
      {!bare && (
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <History aria-hidden className="size-5" />
          <h2 id="activity-heading" className="font-display text-xl font-semibold">
            Recent activity
          </h2>
        </div>
      )}
      {lines.length === 0 ? (
        <p className={`${pad} py-3 text-sm text-ink-muted`}>Jobs sent, started and finished show up here.</p>
      ) : (
        <ul>
          {lines.map((l) => (
            <li key={l.id} className={`grid grid-cols-[3.5rem_minmax(0,1fr)] gap-2 border-b border-line ${pad} py-2.5 text-sm last:border-b-0`}>
              <time dateTime={l.at} className="pt-px font-mono text-xs text-ink-muted">
                {activityWhen(l.at, now)}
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
      <div className={bare ? 'pt-3' : 'p-3'}>
        <Link to="/history" className={`${BTN} inline-flex min-h-11 w-full items-center justify-center gap-2`}>
          All history
        </Link>
      </div>
    </section>
  )
}
