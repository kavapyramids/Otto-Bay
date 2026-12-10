import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router'
import { RemovePinDialog, ResetPasswordDialog, TempPasswordDialog } from '../components/CredentialDialogs.tsx'
import PageHead from '../components/PageHead.tsx'
import { TempPasswordLive, type TempKind, type TempPassword } from '../data/store.ts'
import { BTN, BTN_DANGER, BTN_DANGER_FINAL, BTN_MAIN } from '../components/buttons.ts'
import { canActOn, canManageStaff, isAdmin, pinResetProblem, rolesToGive, staffChangeProblem, staffNameProblem, tempPasswordProblem, unlockProblem, workEmailProblem, ownWorkEmailProblem } from '../domain/permissions.ts'
import type { Role, Staff as Person } from '../domain/types.ts'
import { ROLE_NAME } from '../lib/status.ts'
import { words } from '../lib/words.ts'
import { useApp, useMe } from '../state.tsx'

/**
 * One size for every row action: the same height and width in all three columns (see ACTIONS), a 44px touch height, and
 * a label that never wraps, so Change, Reset PIN, Turn off, Hide and the Change PIN link all look alike.
 */
const row = (kind: string) => `${kind.replace('px-4 py-2', 'px-2 py-1.5')} flex w-full items-center justify-center text-sm whitespace-nowrap`
const ROW_BTN = row(BTN)
/** Turn off and Hide: the same size, in red. */
const ROW_DANGER = row(BTN_DANGER)
/** Three equal columns: Change, then Reset PIN / Change PIN, then Turn off / Hide; Make temporary password spans all three. Full width on a phone. */
const ACTIONS = 'grid w-full grid-cols-3 gap-2 sm:w-84'

/** Active people first (most senior first), then turned-off logins. */
const order = (a: Person, b: Person) => Number(b.active) - Number(a.active) || b.rank - a.rank || a.name.localeCompare(b.name)

/**
 * Tracy and RJ's staff page (Phase 7): add people, rename them, change roles, turn logins off or on, reset PINs and
 * (Phase 27) make temporary passwords for people who aren't set up.
 */
export default function Staff() {
  const { state, store } = useApp()
  const me = useMe()
  // Work emails and who has no password of their own yet aren't in the app state (only Tracy, RJ and the person themselves may read the
  // first, only managers the second), so they are read here, again after every change to the state.
  const [emails, setEmails] = useState<Record<string, string> | null>(null)
  const [emailsProblem, setEmailsProblem] = useState<string | null>(null)
  const [notSetUp, setNotSetUp] = useState<string[] | null>(null)
  const [notSetUpProblem, setNotSetUpProblem] = useState<string | null>(null)
  // Reset password changes who is Not set up without changing the app state, so it asks for a fresh read.
  const [readAgain, setReadAgain] = useState(0)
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
  }, [store, me.id, state, readAgain])
  if (!canManageStaff(me)) return <Navigate to="/office" replace />

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHead title="Staff" note="Add people, change roles and give first-time passwords." />
      <AddPerson />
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
              onPasswordReset={() => setReadAgain((n) => n + 1)}
            />
          ))}
        </ul>
      </section>
    </div>
  )
}

/**
 * The add form: a first name, a role and a work email (everyone but the admin has one). With `role` set (the Groomers
 * panel passes 'groomer') the role picker goes and the role is fixed. The new person is Not set up until they use a
 * temporary password, so the form says where to make one.
 */
export function AddPerson({ role: fixedRole }: { role?: Role }) {
  const { state, act, busy } = useApp()
  const me = useMe()
  const [problem, setProblem] = useState<string | null>(null)
  const [added, setAdded] = useState<string | null>(null)

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const draft = { name: String(data.get('name') ?? '').trim(), role: fixedRole ?? (String(data.get('role')) as Role), email: String(data.get('email') ?? '').trim().toLowerCase() }
    const rule = staffNameProblem(draft.name) ?? workEmailProblem(draft.email) ?? staffChangeProblem(me, null, { role: draft.role, active: true }, state)
    setProblem(rule)
    setAdded(null)
    if (rule) return
    let notice: string | null = null
    const next = await act(async (store) => {
      const result = await store.addStaff(me.id, draft)
      notice = result.notice
      return result.state
    })
    if (!next) return
    form.reset()
    const where = fixedRole ? 'on the Staff page' : 'on their row below'
    setAdded(notice ?? `${draft.name} is added. Make them a temporary password ${where} so they can sign in.`)
  }

  const clear = () => {
    setProblem(null)
    setAdded(null)
  }

  return (
    <form onSubmit={add} className="space-y-3 rounded-md border border-line bg-surface p-4">
      <h2 className="font-display text-xl font-semibold">{fixedRole ? `Add a ${ROLE_NAME[fixedRole].toLowerCase()}` : 'Add someone'}</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid flex-1 basis-40 gap-1">
          <span className="label">First name</span>
          <input name="name" required maxLength={30} autoComplete="off" onChange={clear} />
        </label>
        <label className="grid flex-1 basis-60 gap-1">
          <span className="label">Work email</span>
          <input name="email" type="email" inputMode="email" required maxLength={254} autoComplete="off" onChange={clear} />
        </label>
        {!fixedRole && (
          <label className="grid basis-40 gap-1">
            <span className="label">Role</span>
            <select name="role" defaultValue="sales" onChange={clear}>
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
      <p role="status" className="font-semibold empty:hidden">
        {added}
      </p>
    </form>
  )
}

type Mode = 'view' | 'edit' | 'confirm-off' | 'confirm-pin' | 'confirm-password' | 'confirm-replace' | 'confirm-unlock'

interface RowProps {
  person: Person
  email: string | null
  emailsReady: boolean
  /**
   * No password of their own yet: the row says Not set up and offers Make temporary password. Anyone else gets Reset PIN
   * (the app can't tell whether they have a PIN; the server says so if they don't).
   */
  notSetUp: boolean
  /** Whether notSetUp can be trusted yet: false while it loads or when it couldn't be read. */
  setUpKnown: boolean
  /** After Reset password: they are Not set up now, so the list is read again. */
  onPasswordReset: () => void
}

function StaffRow({ person, email, emailsReady, notSetUp, setUpKnown, onPasswordReset }: RowProps) {
  const { state, store, act, busy } = useApp()
  const me = useMe()
  const [mode, setMode] = useState<Mode>('view')
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  // The temporary password, held only while its dialog is open.
  const [made, setMade] = useState<TempPassword | null>(null)
  const [making, setMaking] = useState(false)
  const isMe = person.id === me.id
  // A manager can't set their own work email (RJ does); a general manager can, and Forgot PIN then waits 24 hours.
  const ownEmailRule = ownWorkEmailProblem(me, person.id)
  // A groomer is "hidden" (the Groomers panel says Hide too); anyone else is "turned off". Both do the same thing.
  const off = person.role === 'groomer' ? 'Hide' : 'Turn off'

  const go = (next: Mode) => {
    setMode(next)
    setProblem(null)
    setDone(null)
  }

  // The question replaced the row's buttons, so when it goes focus moves to the person's name rather than to the page
  // body. After a pop-up, only once it has gone (the rest of the page can't take focus while it is open): an effect.
  const nameRef = useRef<HTMLParagraphElement>(null)
  const [refocus, setRefocus] = useState(0)
  useEffect(() => {
    if (refocus) nameRef.current?.focus()
  }, [refocus])
  const toName = () => setRefocus((n) => n + 1)
  const keep = () => {
    go('view')
    toName()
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

  function askResetPin() {
    const rule = pinResetProblem(me, person)
    setDone(null)
    setProblem(rule)
    if (!rule) setMode('confirm-pin')
  }

  async function removePin() {
    // A refusal ("They have no PIN to reset.") shows in the page banner once the pop-up closes.
    const next = await act((store) => store.clearPin(me.id, person.id))
    setMode('view')
    toName()
    if (next) setDone(`${person.name}'s PIN is removed.`)
  }

  /** The rule's words for a temporary password here, or null. */
  const tempRule = () =>
    tempPasswordProblem(me, person) ?? (emailsReady && !email ? `${person.name} has no work email yet. Add their work email first.` : null)

  /**
   * Not through act: the password is shown once from this reply, and nothing in the board changes. 'reset': Reset
   * password (after its question), which replaces their own password and PIN. 'new': Make temporary password; when one
   * is still usable the row asks first, and 'replace' makes the new one.
   */
  async function makeTempPassword(kind: TempKind) {
    const rule = tempRule()
    setProblem(rule)
    setDone(null)
    if (rule) return setMode('view')
    setMaking(true)
    let next: Mode = 'view'
    try {
      setMade(await store.makeTempPassword(me.id, person.id, kind))
      if (kind === 'reset') onPasswordReset()
      // The history now has a sign-in change (History shows it to managers): load it, as a write through act would.
      void act((s) => s.load())
    } catch (e) {
      if (e instanceof TempPasswordLive) next = 'confirm-replace'
      setProblem(words(e))
      // A refused Reset password closed its pop-up: focus goes back to the name.
      if (kind === 'reset') toName()
    } finally {
      setMaking(false)
      setMode(next)
    }
  }

  function askResetPassword() {
    const rule = tempRule()
    setDone(null)
    setProblem(rule)
    if (!rule) setMode('confirm-password')
  }

  function askUnlock() {
    const rule = unlockProblem(me, person)
    setDone(null)
    setProblem(rule)
    if (!rule) setMode('confirm-unlock')
  }

  async function unlock() {
    const next = await act((store) => store.unlockSignIn(me.id, person.id))
    setMode('view')
    toName()
    if (next) setDone(`${person.name}'s wrong tries are cleared.`)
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
                  <Link to="/profile#change-pin" className={ROW_BTN}>
                    Change PIN
                  </Link>
                ) : (
                  // Until we know who is set up, the button can't be offered safely, so it is off and says why.
                  !notSetUp && (
                    <button
                      type="button"
                      className={ROW_BTN}
                      disabled={!setUpKnown}
                      onClick={askResetPin}
                      aria-label={setUpKnown ? `Reset ${person.name}'s PIN` : `Reset ${person.name}'s PIN: can't tell yet whether they are set up`}
                    >
                      Reset PIN
                    </button>
                  )
                )}
                <button type="button" className={`${ROW_DANGER} col-start-3`} onClick={askOff} aria-label={`${off} ${person.name}`}>
                  {off}
                </button>
                {notSetUp && !isMe && (
                  <button
                    type="button"
                    className={`${ROW_BTN} col-span-3`}
                    disabled={making}
                    onClick={() => void makeTempPassword('new')}
                    aria-label={`Make a temporary password for ${person.name}`}
                  >
                    {making ? 'Making…' : 'Make temporary password'}
                  </button>
                )}
                {!notSetUp && !isMe && (
                  <button
                    type="button"
                    className={`${ROW_BTN} col-span-3`}
                    disabled={!setUpKnown || making}
                    onClick={askResetPassword}
                    aria-label={
                      setUpKnown ? `Reset ${person.name}'s password` : `Reset ${person.name}'s password: can't tell yet whether they are set up`
                    }
                  >
                    {making ? 'Making…' : 'Reset password'}
                  </button>
                )}
                {!isMe && (
                  <button type="button" className={`${ROW_BTN} col-span-3`} onClick={askUnlock} aria-label={`Unlock ${person.name}'s sign-in`}>
                    Unlock sign-in
                  </button>
                )}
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
            <button type="button" className={BTN_DANGER_FINAL} onClick={() => void setActive(false)} disabled={busy} autoFocus>
              {busy ? 'Saving…' : off}
            </button>
            <button type="button" className={BTN} onClick={keep}>
              {person.role === 'groomer' ? 'Keep on the board' : 'Keep it on'}
            </button>
          </div>
        </div>
      )}

      {mode === 'confirm-replace' && (
        <div className="space-y-2 rounded-sm bg-overdue-tint p-3">
          <p className="font-semibold">Make a new temporary password for {person.name}? The one they have now stops working.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_MAIN} onClick={() => void makeTempPassword('replace')} disabled={making} autoFocus>
              {making ? 'Making…' : 'Make a new temporary password'}
            </button>
            <button type="button" className={BTN} onClick={keep}>
              Keep the one they have
            </button>
          </div>
        </div>
      )}

      {mode === 'confirm-unlock' && (
        <div className="space-y-2 rounded-sm bg-overdue-tint p-3">
          <p className="font-semibold">
            Unlock {person.name}'s sign-in? This clears their wrong tries so they can sign in again. It changes no password or PIN.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_MAIN} onClick={() => void unlock()} disabled={busy} autoFocus>
              {busy ? 'Saving…' : 'Unlock sign-in'}
            </button>
            <button type="button" className={BTN} onClick={keep}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {mode === 'confirm-pin' && <RemovePinDialog name={person.name} busy={busy} onConfirm={() => void removePin()} onClose={keep} />}
      {mode === 'confirm-password' && (
        <ResetPasswordDialog name={person.name} busy={making} onConfirm={() => void makeTempPassword('reset')} onClose={keep} />
      )}
      {made && (
        <TempPasswordDialog
          name={person.name}
          made={made}
          onClose={() => {
            setMade(null)
            toName()
          }}
        />
      )}

      <p role="status" className="font-semibold empty:hidden">
        {done}
      </p>
      {problem && (
        <p role="alert" className="font-semibold text-alert">
          {problem}
        </p>
      )}
    </li>
  )
}
