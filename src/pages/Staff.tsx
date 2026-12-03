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

/** A setup code, shown once. `added`: it came with adding the person, not from a Setup code or Reset PIN tap. */
export interface ShownCode {
  name: string
  code: string
  added: boolean
}

/** Setup codes last this long (the database's interval; the words below say it too). */
const CODE_MINUTES = 30

/**
 * One size for every row action: the same height and width in all three columns (see ACTIONS), a 44px touch height, and
 * a label that never wraps, so Change, Setup code, Reset PIN, Turn off, Hide and the Change PIN link all look alike.
 */
const ROW_BTN =
  'flex min-h-11 w-full items-center justify-center rounded-sm border border-line bg-surface px-2 py-1.5 text-sm font-semibold whitespace-nowrap text-ink hover:border-ink disabled:opacity-50'
/** Three equal columns: Change, then Setup code / Reset PIN / Change PIN, then Turn off / Hide. Full width on a phone. */
const ACTIONS = 'grid w-full grid-cols-3 gap-2 sm:w-84'

/** Active people first (most senior first), then turned-off logins. */
const order = (a: Person, b: Person) => Number(b.active) - Number(a.active) || b.rank - a.rank || a.name.localeCompare(b.name)

/** Tracy and RJ's staff page (Phase 7): add people, rename them, change roles, turn logins off or on, reset PINs. */
export default function Staff() {
  const { state, store } = useApp()
  const me = useMe()
  const [shown, setShown] = useState<ShownCode | null>(null)
  // Work emails and who has no PIN yet aren't in the app state (only Tracy, RJ and the person themselves may read the
  // first, only managers the second), so they are read here, again after every change to the state.
  const [emails, setEmails] = useState<Record<string, string> | null>(null)
  const [emailsProblem, setEmailsProblem] = useState<string | null>(null)
  const [notSetUp, setNotSetUp] = useState<string[] | null>(null)
  const [notSetUpProblem, setNotSetUpProblem] = useState<string | null>(null)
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
    store.notSetUp(me.id).then(
      (ids) => {
        if (!live) return
        setNotSetUp(ids)
        setNotSetUpProblem(null)
      },
      (e: unknown) => {
        if (live) setNotSetUpProblem(`Couldn't tell who is not set up. ${words(e)}`)
      },
    )
    return () => {
      live = false
    }
  }, [store, me.id, state])
  if (!canManageStaff(me)) return <Navigate to="/office" replace />

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHead title="Staff" note="Add people, change roles and give setup codes." />
      {shown && <CodeCard key={shown.code} shown={shown} onDone={() => setShown(null)} />}
      <AddPerson onCode={setShown} codeShown={shown !== null} />
      <section className="space-y-2">
        <h2 className="label">Everyone</h2>
        {[emailsProblem, notSetUpProblem].map(
          (line) =>
            line && (
              <p key={line} role="alert" className="font-semibold text-alert">
                {line}
              </p>
            ),
        )}
        <ul className="divide-y divide-line rounded-md border border-line bg-surface">
          {state.staff.filter((s) => !isAdmin(s)).sort(order).map((person) => (
            <StaffRow
              key={person.id}
              person={person}
              email={emails?.[person.id] ?? null}
              emailsReady={emails !== null && !emailsProblem}
              notSetUp={notSetUp?.includes(person.id) ?? false}
              setUpKnown={notSetUp !== null && !notSetUpProblem}
              codeShown={shown !== null}
              onCode={setShown}
            />
          ))}
        </ul>
      </section>
    </div>
  )
}

/**
 * The setup code for one person, large enough to read aloud: shown once, gone from memory on Done, never shown again.
 * The database keeps only a keyed hash of it. Focus moves to the card when it appears, so a screen reader reads it.
 */
export function CodeCard({ shown, onDone }: { shown: ShownCode; onDone: () => void }) {
  const { name, code } = shown
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle')
  const cardRef = useRef<HTMLDivElement>(null)
  useEffect(() => cardRef.current?.focus(), [])
  // No clipboard (an old browser, or an insecure page): no button at all.
  const canCopy = typeof navigator !== 'undefined' && !!navigator.clipboard?.writeText
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code)
      setCopy('done')
    } catch {
      setCopy('failed')
    }
  }
  /** Done: if the code was copied, best-effort clear the clipboard too, so it isn't left there to paste later. */
  // It clears without reading first (reading would ask for permission), and only Done clears it: leaving another way doesn't.
  function done() {
    if (copy === 'done') navigator.clipboard.writeText('').catch(() => {})
    onDone()
  }
  return (
    <div ref={cardRef} tabIndex={-1} role="status" className="space-y-3 rounded-md border-2 border-brand bg-surface p-4 outline-none">
      <p className="font-semibold">{shown.added ? `${name} is added.` : `${name}'s old PIN has stopped working.`}</p>
      <p className="font-display text-xl font-semibold">Give {name} this setup code:</p>
      <p role="img" aria-label={`Setup code ${code.split('-').map((half) => [...half].join(' ')).join(', ')}`} className="font-mono text-4xl font-bold tracking-[0.15em] select-all sm:text-5xl">
        {code}
      </p>
      {canCopy && (
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => void copyCode()} className="flex min-h-11 items-center justify-center rounded-sm border border-line bg-surface px-4 py-1.5 text-sm font-semibold text-ink hover:border-ink">
            Copy
          </button>
          <span aria-live="polite" className={copy === 'failed' ? 'text-sm font-semibold text-alert' : 'text-sm text-ink-muted'}>
            {copy === 'done' ? 'Copied' : copy === 'failed' ? "Copy didn't work. Read the code out instead." : ''}
          </span>
        </div>
      )}
      <p>
        It works once and lasts {CODE_MINUTES} minutes. {name} taps <strong>First time here?</strong> on the sign-in screen, types this code and chooses their own PIN.
      </p>
      <p className="text-sm text-ink-muted">It shows only now. If it runs out or gets lost, give {name} a new one.</p>
      <button type="button" onClick={done} className={BTN_MAIN}>
        Done
      </button>
    </div>
  )
}

/**
 * Shows the one-time setup code the server made, then hands back the new state. If only the reload after it failed, the
 * code is shown all the same (nothing else will ever show it).
 */
async function showCode(write: Promise<{ state: AppState; code: string }>, onCode: (shown: ShownCode) => void, name: string, added: boolean): Promise<AppState> {
  try {
    const { state, code } = await write
    onCode({ name, code, added })
    return state
  } catch (e) {
    if (e instanceof SavedNotRefreshed && e.saved.code) onCode({ name, code: e.saved.code, added })
    throw e
  }
}

/** The add form. With `role` set (the Groomers panel passes 'groomer') the role picker goes and the role is fixed. */
export function AddPerson({ onCode, codeShown = false, role: fixedRole }: { onCode: (shown: ShownCode) => void; codeShown?: boolean; role?: Role }) {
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
    const next = await act((store) => showCode(store.addStaff(me.id, draft), onCode, draft.name, true))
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
        {/* Off while a code is showing, so a second code can't replace it before it is read out. */}
        <button type="submit" className={BTN_MAIN} disabled={busy || codeShown}>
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

type Mode = 'view' | 'edit' | 'confirm-off' | 'confirm-code'

interface RowProps {
  person: Person
  email: string | null
  emailsReady: boolean
  /** No PIN yet: the button says Setup code, and the row says Not set up. Anyone else gets Reset PIN. */
  notSetUp: boolean
  /** Whether notSetUp can be trusted yet: false while it loads or when it couldn't be read. */
  setUpKnown: boolean
  codeShown: boolean
  onCode: (shown: ShownCode) => void
}

function StaffRow({ person, email, emailsReady, notSetUp, setUpKnown, codeShown, onCode }: RowProps) {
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

  function askCode() {
    const rule = pinResetProblem(me, person)
    setProblem(rule)
    if (!rule) setMode('confirm-code')
  }

  async function giveCode() {
    setMode('view')
    await act((store) => showCode(store.setupCode(me.id, person.id), onCode, person.name, false))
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
            {notSetUp && <span className="ml-2 rounded-full border border-ink-muted px-2 py-0.5 text-xs font-semibold text-ink">Not set up</span>}
          </p>
          {email && <p className="text-sm break-all text-ink-muted">{email}</p>}
        </div>
        {mode === 'view' && canActOn(me, person) && (
          <div className={ACTIONS}>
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
                  // Until we know whether they have a PIN, the button can't say which, so it is off and says why.
                  <button
                    type="button"
                    className={ROW_BTN}
                    disabled={codeShown || !setUpKnown}
                    onClick={askCode}
                    aria-label={
                      !setUpKnown ? `${person.name}'s PIN: can't tell yet whether they are set up` : notSetUp ? `Give ${person.name} a setup code` : `Reset ${person.name}'s PIN`
                    }
                  >
                    {!setUpKnown ? 'PIN' : notSetUp ? 'Setup code' : 'Reset PIN'}
                  </button>
                )}
                <button type="button" className={`${ROW_BTN} col-start-3`} onClick={askOff} aria-label={`${off} ${person.name}`}>
                  {off}
                </button>
              </>
            ) : (
              <button type="button" className={`${ROW_BTN} col-start-3`} onClick={() => void setActive(true)} aria-label={`Turn ${person.name} back on`}>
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

      {mode === 'confirm-code' && (
        <div className="space-y-2 rounded-sm bg-overdue-tint p-3">
          <p className="font-semibold">
            {notSetUp
              ? `Give ${person.name} a setup code? You'll see it once, and ${person.name} types it on the sign-in screen to choose their own PIN.`
              : `Reset ${person.name}'s PIN? Their PIN stops working straight away, and they choose a new one with a setup code you'll see once.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_MAIN} onClick={() => void giveCode()} disabled={busy || codeShown} autoFocus>
              {busy ? 'Saving…' : notSetUp ? 'Setup code' : 'Reset PIN'}
            </button>
            <button type="button" className={BTN} onClick={keep}>
              {notSetUp ? 'Not now' : 'Keep their PIN'}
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
