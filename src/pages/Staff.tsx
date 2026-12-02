import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router'
import PageHead from '../components/PageHead.tsx'
import type { AppState } from '../data/store.ts'
import { SavedNotRefreshed } from '../data/supabaseStore.ts'
import { BTN, BTN_MAIN } from '../components/TaskCard.tsx'
import { canActOn, canManageStaff, isAdmin, pinResetProblem, rolesToGive, staffChangeProblem, staffNameProblem, workEmailProblem, ownWorkEmailProblem } from '../domain/permissions.ts'
import type { Role, Staff as Person } from '../domain/types.ts'
import { ROLE_NAME } from '../lib/status.ts'
import { words } from '../lib/words.ts'
import { useApp, useMe } from '../state.tsx'

/** A new or reset PIN, shown once. Null `pin` in the demo, which has no PINs. */
export interface ShownPin {
  name: string
  pin: string | null
  added: boolean
}

const ROW_BTN = 'min-h-11 rounded-sm border border-line bg-surface px-3 py-1.5 text-sm font-semibold text-ink hover:border-ink disabled:opacity-50'

/** Active people first (most senior first), then turned-off logins. */
const order = (a: Person, b: Person) => Number(b.active) - Number(a.active) || b.rank - a.rank || a.name.localeCompare(b.name)

/** Tracy and RJ's staff page (Phase 7): add people, rename them, change roles, turn logins off or on, reset PINs. */
export default function Staff() {
  const { state, store } = useApp()
  const me = useMe()
  const [shown, setShown] = useState<ShownPin | null>(null)
  // Work emails aren't in the app state (only Tracy, RJ and the person themselves may read them), so they are read
  // here, again after every change to the state.
  const [emails, setEmails] = useState<Record<string, string> | null>(null)
  const [emailsProblem, setEmailsProblem] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    store.workEmails(me.id).then(
      (found) => {
        if (!live) return
        setEmails(found)
        setEmailsProblem(null)
      },
      (e: unknown) => {
        if (live) setEmailsProblem(`Couldn't load work emails. ${words(e)}`)
      },
    )
    return () => {
      live = false
    }
  }, [store, me.id, state])
  if (!canManageStaff(me)) return <Navigate to="/office" replace />

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHead title="Staff" note="Add people, change roles and reset PINs." />
      {shown && <PinCard key={`${shown.name}-${shown.added}`} shown={shown} onDone={() => setShown(null)} />}
      <AddPerson onPin={setShown} />
      <section className="space-y-2">
        <h2 className="label">Everyone</h2>
        {emailsProblem && (
          <p role="alert" className="font-semibold text-alert">
            {emailsProblem}
          </p>
        )}
        <ul className="divide-y divide-line rounded-md border border-line bg-surface">
          {state.staff.filter((s) => !isAdmin(s)).sort(order).map((person) => (
            <StaffRow key={person.id} person={person} email={emails?.[person.id] ?? null} emailsReady={emails !== null && !emailsProblem} pinShown={shown !== null} onPin={setShown} />
          ))}
        </ul>
      </section>
    </div>
  )
}

/** "Give Rosie this PIN": hidden until tapped, gone from memory on Done. Never stored anywhere. */
export function PinCard({ shown, onDone }: { shown: ShownPin; onDone: () => void }) {
  const { authKind } = useApp()
  const [visible, setVisible] = useState(false)
  const done = (
    <button type="button" onClick={onDone} className={BTN_MAIN}>
      Done
    </button>
  )
  if (authKind === 'pick' || !shown.pin) {
    return (
      <div role="status" className="space-y-3 rounded-md border border-line bg-surface p-4">
        <p className="font-semibold">
          {shown.added ? `${shown.name} is added.` : 'Nothing to reset.'} The demo has no PINs: people sign in by tapping their name. With real logins,
          you'd see {shown.name}'s new PIN here once.
        </p>
        {done}
      </div>
    )
  }
  return (
    <div role="status" className="space-y-3 rounded-md border-2 border-alert bg-surface p-4">
      <p className="font-display text-xl font-semibold">Give {shown.name} this PIN:</p>
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? `PIN ${shown.pin.split('').join(' ')}. Tap to hide it.` : 'PIN hidden. Tap to show it.'}
        className="rounded-sm border border-line bg-surface-alt px-4 py-2 font-mono text-3xl tracking-[0.3em]"
      >
        {visible ? shown.pin : '••••••'}
      </button>
      <p className="text-sm text-ink-muted">It shows only now. {shown.name} can change it from Change PIN once signed in.</p>
      {done}
    </div>
  )
}

/**
 * Shows the one-time PIN the server made, then hands back the new state. If only the reload after it failed, the PIN is
 * shown all the same (the old one is already dead, and nothing else will ever show the new one).
 */
async function showPin(write: Promise<{ state: AppState; pin: string | null }>, onPin: (shown: ShownPin) => void, name: string, added: boolean): Promise<AppState> {
  try {
    const { state, pin } = await write
    onPin({ name, pin, added })
    return state
  } catch (e) {
    if (e instanceof SavedNotRefreshed && e.saved.pin !== undefined) onPin({ name, pin: e.saved.pin, added })
    throw e
  }
}

/** The add form. With `role` set (the Groomers panel passes 'groomer') the role picker goes and the role is fixed. */
export function AddPerson({ onPin, role: fixedRole }: { onPin: (shown: ShownPin) => void; role?: Role }) {
  const { state, act, busy } = useApp()
  const me = useMe()
  const [problem, setProblem] = useState<string | null>(null)

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const draft = { name: String(data.get('name') ?? '').trim(), role: fixedRole ?? (String(data.get('role')) as Role) }
    const rule = staffNameProblem(draft.name) ?? staffChangeProblem(me, null, { role: draft.role, active: true }, state)
    setProblem(rule)
    if (rule) return
    const next = await act((store) => showPin(store.addStaff(me.id, draft), onPin, draft.name, true))
    if (next) form.reset()
  }

  return (
    <form onSubmit={add} className="space-y-3 rounded-md border border-line bg-surface p-4">
      <h2 className="font-display text-xl font-semibold">{fixedRole ? `Add a ${ROLE_NAME[fixedRole].toLowerCase()}` : 'Add someone'}</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid flex-1 basis-40 gap-1">
          <span className="label">First name</span>
          <input name="name" required maxLength={30} autoComplete="off" onChange={() => setProblem(null)} />
        </label>
        {!fixedRole && (
          <label className="grid basis-40 gap-1">
            <span className="label">Role</span>
            <select name="role" defaultValue="sales" onChange={() => setProblem(null)}>
              {rolesToGive(me).map((r) => (
                <option key={r} value={r}>
                  {ROLE_NAME[r]}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="submit" className={BTN_MAIN} disabled={busy}>
          {busy ? 'Saving…' : 'Add'}
        </button>
      </div>
      {problem && (
        <p role="alert" className="font-semibold text-alert">
          {problem}
        </p>
      )}
    </form>
  )
}

type Mode = 'view' | 'edit' | 'confirm-off' | 'confirm-reset'

function StaffRow({ person, email, emailsReady, pinShown, onPin }: { person: Person; email: string | null; emailsReady: boolean; pinShown: boolean; onPin: (shown: ShownPin) => void }) {
  const { state, act, busy, authKind } = useApp()
  const me = useMe()
  const [mode, setMode] = useState<Mode>('view')
  const [problem, setProblem] = useState<string | null>(null)
  const isMe = person.id === me.id
  // A manager can't set their own work email (RJ does); a general manager can, and Forgot PIN then waits 24 hours.
  const ownEmailRule = ownWorkEmailProblem(me, person.id)
  // A groomer is "hidden" (the Groomers panel says Hide too); anyone else is "turned off". Both do the same thing.
  const off = person.role === 'groomer' ? 'Hide' : 'Turn off'

  const go = (next: Mode) => {
    setMode(next)
    setProblem(null)
  }

  // The question replaced the row's buttons, so on Keep focus goes to the person's name rather than to the page body.
  const nameRef = useRef<HTMLParagraphElement>(null)
  const keep = () => {
    go('view')
    nameRef.current?.focus()
  }

  /** Shows the rule's words instead of asking the store, when the rules can tell already. */
  const blocked = (role: Role, active: boolean) => {
    const rule = staffChangeProblem(me, person, { role, active }, state)
    setProblem(rule)
    return rule !== null
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const draft = { name: String(data.get('name') ?? '').trim(), role: String(data.get('role')) as Role }
    // The email box is off until the emails have loaded, and an off box sends nothing: then the email is left alone.
    const nextEmail = String(data.get('email') ?? '').trim().toLowerCase() || null
    const rule = staffNameProblem(draft.name) ?? (emailsReady && !ownEmailRule ? workEmailProblem(nextEmail ?? '') : null)
    if (rule) return setProblem(rule)
    if (blocked(draft.role, person.active)) return
    const renamed = draft.name !== person.name || draft.role !== person.role
    const emailChanged = emailsReady && !ownEmailRule && nextEmail !== email
    if (!renamed && !emailChanged) return go('view')
    // One write, or the rename then the email: the first refusal stops it and its words show in the banner.
    const saved = await act(async (store) => {
      const after = renamed ? await store.updateStaff(me.id, person.id, draft) : null
      return emailChanged || !after ? store.setWorkEmail(me.id, person.id, nextEmail) : after
    })
    if (saved) go('view')
  }

  async function setActive(active: boolean) {
    if (blocked(person.role, active)) return
    if (await act((store) => store.setStaffActive(me.id, person.id, active))) go('view')
  }

  function askReset() {
    const rule = pinResetProblem(me, person)
    setProblem(rule)
    if (!rule) setMode('confirm-reset')
  }

  async function resetPin() {
    setMode('view')
    await act((store) => showPin(store.resetPin(me.id, person.id), onPin, person.name, false))
  }

  function askOff() {
    if (!blocked(person.role, false)) setMode('confirm-off')
  }

  return (
    <li className={`space-y-3 p-4 ${person.active ? '' : 'bg-surface-alt'}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p ref={nameRef} tabIndex={-1} className={`font-display text-xl font-semibold ${person.active ? '' : 'text-ink-muted'}`}>
            {person.name}
            {isMe && <span className="ml-2 text-sm font-normal text-ink-muted">(you)</span>}
          </p>
          <p className="text-sm text-ink-muted">
            {ROLE_NAME[person.role]}
            {!person.active && (person.role === 'groomer' ? ' · Hidden' : ' · Turned off')}
          </p>
          {email && <p className="text-sm break-all text-ink-muted">{email}</p>}
        </div>
        {mode === 'view' && canActOn(me, person) && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ROW_BTN} onClick={() => go('edit')} aria-label={`Change ${person.name}`}>
              Change
            </button>
            {person.active ? (
              <>
                {isMe ? (
                  // Change PIN exists only for real (PIN) sign-ins; the demo's pick-a-person has none.
                  authKind === 'pin' && (
                    <Link to="/profile#change-pin" className={ROW_BTN}>
                      Change PIN
                    </Link>
                  )
                ) : (
                  <button type="button" className={ROW_BTN} disabled={pinShown} onClick={askReset} aria-label={`Reset ${person.name}'s PIN`}>
                    Reset PIN
                  </button>
                )}
                <button type="button" className={ROW_BTN} onClick={askOff} aria-label={`${off} ${person.name}`}>
                  {off}
                </button>
              </>
            ) : (
              <button type="button" className={ROW_BTN} onClick={() => void setActive(true)} aria-label={`Turn ${person.name} back on`}>
                Turn back on
              </button>
            )}
          </div>
        )}
      </div>

      {mode === 'edit' && (
        <form onSubmit={save} className="flex flex-wrap items-end gap-3">
          <label className="grid flex-1 basis-40 gap-1">
            <span className="label">First name</span>
            <input name="name" required maxLength={30} defaultValue={person.name} autoComplete="off" />
          </label>
          <label className="grid flex-1 basis-60 gap-1">
            <span className="label">Work email</span>
            <input
              key={email ?? ''}
              name="email"
              type="email"
              inputMode="email"
              maxLength={254}
              defaultValue={email ?? ''}
              disabled={!emailsReady || !!ownEmailRule}
              autoComplete="off"
              placeholder={emailsReady ? 'Leave blank for none' : "Work emails aren't loaded"}
            />
            {ownEmailRule && <span className="text-sm text-ink-muted">{ownEmailRule}</span>}
            {isMe && !ownEmailRule && <span className="text-sm text-ink-muted">Forgot PIN won't use a newly changed email for 24 hours.</span>}
          </label>
          <label className="grid basis-40 gap-1">
            <span className="label">Role</span>
            <select name="role" defaultValue={person.role}>
              {rolesToGive(me, person.role).map((r) => (
                <option key={r} value={r}>
                  {ROLE_NAME[r]}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <button type="submit" className={BTN_MAIN} disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className={BTN} onClick={() => go('view')}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {mode === 'confirm-off' && (
        <div className="space-y-2 rounded-sm bg-overdue-tint p-3">
          <p className="font-semibold">
            {off} {person.name}?{' '}
            {person.role === 'groomer'
              ? "They can't sign in until they're turned back on. Their history stays, and their queued jobs move to Any groomer."
              : "They can't sign in until they're turned back on. Their history stays."}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_MAIN} onClick={() => void setActive(false)} disabled={busy} autoFocus>
              {busy ? 'Saving…' : off}
            </button>
            <button type="button" className={BTN} onClick={keep}>
              {person.role === 'groomer' ? 'Keep on the board' : 'Keep it on'}
            </button>
          </div>
        </div>
      )}

      {mode === 'confirm-reset' && (
        <div className="space-y-2 rounded-sm bg-overdue-tint p-3">
          <p className="font-semibold">Reset {person.name}'s PIN? Their old PIN stops working straight away, and you'll see the new one once.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_MAIN} onClick={() => void resetPin()} disabled={busy} autoFocus>
              {busy ? 'Saving…' : 'Reset PIN'}
            </button>
            <button type="button" className={BTN} onClick={keep}>
              Keep their PIN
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
