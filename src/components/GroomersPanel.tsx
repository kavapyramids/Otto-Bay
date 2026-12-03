import { useRef, useState } from 'react'
import { canManageStaff, staffChangeProblem } from '../domain/permissions.ts'
import type { Staff } from '../domain/types.ts'
import { boardRows } from '../lib/status.ts'
import { AddPerson, CodeCard, type ShownCode } from '../pages/Staff.tsx'
import { useApp, useMe } from '../state.tsx'
import { BTN, BTN_MAIN } from './TaskCard.tsx'

/** Tracy and RJ's groomers panel on the office board (Phase 8): who is on, what they're doing, add and hide. */
export default function GroomersPanel() {
  const { state } = useApp()
  const me = useMe()
  const [shown, setShown] = useState<ShownCode | null>(null)
  if (!canManageStaff(me)) return null

  const rows = new Map(boardRows(state.staff, state.tasks).map((r) => [r.id, r.text]))
  const groomers = state.staff.filter((s) => s.role === 'groomer' && s.active)

  return (
    <section aria-label="Groomers" className="space-y-3">
      {shown && <CodeCard key={shown.code} shown={shown} onDone={() => setShown(null)} />}
      <ul className="divide-y divide-line rounded-md border border-line bg-surface">
        {groomers.map((g) => (
          <GroomerRow key={g.id} groomer={g} status={rows.get(g.id) ?? `${g.name}: off`} />
        ))}
        {groomers.length === 0 && <li className="p-3 text-ink-muted">No groomers on the board.</li>}
      </ul>
      <AddPerson onCode={setShown} codeShown={shown !== null} role="groomer" />
    </section>
  )
}

function GroomerRow({ groomer, status }: { groomer: Staff; status: string }) {
  const { state, act, busy } = useApp()
  const me = useMe()
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  function askHide() {
    const rule = staffChangeProblem(me, groomer, { role: groomer.role, active: false }, state)
    setProblem(rule)
    setAsking(rule === null)
  }

  // The question replaced the Hide button, so on Keep focus goes to the groomer's line rather than to the page body.
  const statusRef = useRef<HTMLParagraphElement>(null)
  const keep = () => {
    setAsking(false)
    statusRef.current?.focus()
  }

  async function hide() {
    if (await act((store) => store.setStaffActive(me.id, groomer.id, false))) setAsking(false)
  }

  return (
    <li className="space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p ref={statusRef} tabIndex={-1}>
          {status}
        </p>
        {!asking && (
          <button type="button" className={BTN} onClick={askHide} aria-label={`Hide ${groomer.name}`}>
            Hide
          </button>
        )}
      </div>
      {asking && (
        <div className="space-y-2 rounded-sm bg-overdue-tint p-3">
          <p className="font-semibold">
            Hide {groomer.name}? They can't sign in until they're turned back on from the Staff page. Their history stays, and their queued jobs move to
            Any groomer.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_MAIN} onClick={() => void hide()} disabled={busy} autoFocus>
              {busy ? 'Saving…' : 'Hide'}
            </button>
            <button type="button" className={BTN} onClick={keep}>
              Keep on the board
            </button>
          </div>
        </div>
      )}
      {problem && (
        <p role="alert" className="font-semibold text-alert">
          {problem}
        </p>
      )}
    </li>
  )
}
