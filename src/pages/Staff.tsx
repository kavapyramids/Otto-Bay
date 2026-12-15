import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronRight, Plus } from 'lucide-react'
import { Link, Navigate } from 'react-router'
import { RemovePinDialog, ResetPasswordDialog, TempPasswordDialog } from '../components/CredentialDialogs.tsx'
import Drawer from '../components/Drawer.tsx'
import PageHead from '../components/PageHead.tsx'
import { TempPasswordLive, type TempKind, type TempPassword } from '../data/store.ts'
import { BTN, BTN_DANGER, BTN_DANGER_FINAL, BTN_MAIN } from '../components/buttons.ts'
import { canActOn, canManageStaff, isAdmin, manages, pinResetProblem, rolesToGive, staffChangeProblem, staffNameProblem, teamAfterRoleChange, teamProblem, tempPasswordProblem, passwordResetProblem, unlockProblem, workEmailProblem, ownWorkEmailProblem } from '../domain/permissions.ts'
import type { Role, Staff as Person, Team } from '../domain/types.ts'
import StatusDot from '../components/StatusDot.tsx'
import { staffKind } from '../lib/lanes.ts'
import { roleLabel, staffGroups, TEAM_TITLE } from '../lib/staffGroups.ts'
import { ROLE_NAME } from '../lib/status.ts'
import { words } from '../lib/words.ts'
import { useApp, useMe } from '../state.tsx'
import AddPerson, { TeamOptions } from './StaffAdd.tsx'

/** A full-width action in the Manage sheet: the label over its one line of help, a chevron on the right. */
const ACTION = `${BTN} flex w-full items-center justify-between gap-3 text-left`

function ActionBody({ label, help }: { label: string; help: string }) {
  return (
    <>
      <span>
        <span className="block">{label}</span>
        <span className="block text-sm font-normal text-ink-muted">{help}</span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0" />
    </>
  )
}

/** Active people first (most senior first), then turned-off logins. */
const order = (a: Person, b: Person) => Number(b.active) - Number(a.active) || b.rank - a.rank || a.name.localeCompare(b.name)

/**
 * Tracy and RJ's staff page (Phase 7): add people, rename them, change roles, turn logins off or on, reset PINs and
 * (Phase 27) make temporary passwords for people who aren't set up.
 */
export default function Staff() {
  const { state, store, clearError } = useApp()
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
  const [added, setAdded] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const addRef = useRef<HTMLButtonElement>(null)
  // Cancel and Added unmount the sheet without its close event, so focus goes back once it has gone.
  const [refocusAdd, setRefocusAdd] = useState(0)
  useEffect(() => {
    if (refocusAdd) addRef.current?.focus()
  }, [refocusAdd])
  if (!canManageStaff(me)) return <Navigate to="/office" replace />
  // A team manager sees one heading, "Your team: Used cars", with their own sales people and themselves (the same rule as the database).
  const lead = me.role === 'team_manager'
  const people = state.staff.filter((s) => !isAdmin(s) && (!lead || s.id === me.id || manages(me, s))).sort(order)
  const groups = lead ? [{ key: 'used_cars', title: `Your team${me.team ? `: ${TEAM_TITLE[me.team]}` : ''}`, people }] : staffGroups(people)

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHead quiet title="Staff">
        {!lead && (
          <button
            ref={addRef}
            type="button"
            className={`${BTN_MAIN} flex items-center gap-2`}
            aria-haspopup="dialog"
            onClick={() => {
              setAdded(null)
              clearError()
              setAdding(true)
            }}
          >
            <Plus aria-hidden className="size-5" />
            Add a person
          </button>
        )}
      </PageHead>
      <p role="status" className="font-semibold empty:hidden">
        {added}
      </p>
      {adding && (
        <Drawer
          labelledBy="add-person-title"
          onClose={() => {
            setAdding(false)
            addRef.current?.focus()
          }}
        >
          <h2 id="add-person-title" tabIndex={-1} data-autofocus className="mb-4 font-display text-[28px] leading-8 font-bold outline-none">
            Add a person
          </h2>
          <AddPerson
            onCancel={() => {
              setAdding(false)
              setRefocusAdd((n) => n + 1)
            }}
            onAdded={(notice) => {
              setAdded(notice)
              setAdding(false)
              setRefocusAdd((n) => n + 1)
            }}
          />
        </Drawer>
      )}
      {[emailsProblem, notSetUpProblem].map(
        (line) =>
          line && (
            <p key={line} role="alert" className="font-semibold text-alert">
              {line}
            </p>
          ),
      )}
      {groups.map((g) => (
        <section key={g.key} className="space-y-2">
          <h2 className="label">{g.title}</h2>
          {g.key === 'groomers' && <p className="text-sm text-ink-muted">Status words: Free, Busy, On a break, Off shift</p>}
          <ul className="divide-y divide-line rounded-md border border-line bg-surface">
            {g.people.map((person) => (
              <StaffRow
                key={person.id}
                person={person}
                email={emails?.[person.id] ?? null}
                emailsReady={emails !== null && !emailsProblem}
                notSetUp={notSetUp?.includes(person.id) ?? false}
                setUpKnown={notSetUp !== null && !notSetUpProblem}
                pickTeam={g.key === 'none'}
                onPasswordReset={() => setReadAgain((n) => n + 1)}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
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
  /** Under "No team yet": the row offers Pick a team, which opens the Manage sheet on its details. */
  pickTeam: boolean
  /** After Reset password: they are Not set up now, so the list is read again. */
  onPasswordReset: () => void
}

function StaffRow({ person, email, emailsReady, notSetUp, setUpKnown, pickTeam, onPasswordReset }: RowProps) {
  const { state, store, act, busy, error, clearError } = useApp()
  const me = useMe()
  const [mode, setMode] = useState<Mode>('view')
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  // The temporary password, held only while its dialog is open.
  const [made, setMade] = useState<TempPassword | null>(null)
  const [making, setMaking] = useState(false)
  // The Manage sheet. It holds the action list, the change form and the Turn off question; every other question or result
  // closes it and shows in the row, as it did before the sheet existed.
  const [open, setOpen] = useState(false)
  const isMe = person.id === me.id
  // A team manager looks after their own sales people only: no role, team or Turn off (the database refuses them all).
  const lead = me.role === 'team_manager'
  const [formRole, setFormRole] = useState<Role>(person.role)
  // A manager can't set their own work email (RJ does); a general manager can, and Forgot PIN then waits 24 hours.
  const ownEmailRule = ownWorkEmailProblem(me, person.id)
  // A groomer is "hidden"; anyone else is "turned off". Both do the same thing.
  const off = person.role === 'groomer' ? 'Hide' : 'Turn off'
  const sheetOpen = open && person.active && canActOn(me, person)
  // Turned off from another device while the sheet was open: forget it, or it would pop open when they are turned back on.
  if (open && !sheetOpen) setOpen(false)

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
  // Focus goes back to Manage (or Turn back on) when the sheet closes, and to the sheet's name after Keep it on.
  const manageRef = useRef<HTMLButtonElement>(null)
  const sheetNameRef = useRef<HTMLHeadingElement>(null)
  const [refocusManage, setRefocusManage] = useState(0)
  const [refocusSheet, setRefocusSheet] = useState(0)
  useEffect(() => {
    if (refocusManage) manageRef.current?.focus()
  }, [refocusManage])
  useEffect(() => {
    if (refocusSheet) sheetNameRef.current?.focus()
  }, [refocusSheet])
  const closeSheet = (focusManage = false) => {
    setOpen(false)
    if (focusManage) setRefocusManage((n) => n + 1)
  }
  const keep = () => {
    go('view')
    toName()
  }
  const keepOn = () => {
    go('view')
    setRefocusSheet((n) => n + 1)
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
    const draft = { name: String(data.get('name') ?? '').trim(), role: lead ? person.role : (String(data.get('role')) as Role) }
    // The email box is off until the emails have loaded, and an off box sends nothing: then the email is left alone.
    const nextEmail = String(data.get('email') ?? '').trim().toLowerCase() || null
    // The team picker shows for sales people and team managers; a team manager role needs the team saved first (update_staff keeps it).
    const picker = !lead && (draft.role === 'sales' || draft.role === 'team_manager')
    const nextTeam = picker ? ((String(data.get('team') ?? '') || null) as Team | null) : teamAfterRoleChange(person, draft.role)
    const teamChanged = nextTeam !== teamAfterRoleChange(person, draft.role)
    const rule =
      staffNameProblem(draft.name) ??
      (emailsReady && !ownEmailRule ? workEmailProblem(nextEmail ?? '') : null) ??
      (teamChanged || draft.role !== person.role ? teamProblem(draft.role, nextTeam) : null)
    if (rule) return setProblem(rule)
    if (blocked(draft.role, person.active)) return
    const renamed = draft.name !== person.name || draft.role !== person.role
    const emailChanged = emailsReady && !ownEmailRule && nextEmail !== email
    if (!renamed && !emailChanged && !teamChanged) {
      go('view')
      return closeSheet(true)
    }
    // Up to three writes: the first refusal stops it and its words show in the banner. The team goes first for a new team manager, last otherwise.
    const teamFirst = draft.role === 'team_manager'
    const saved = await act(async (store) => {
      let after: Awaited<ReturnType<typeof store.updateStaff>> | null = null
      if (teamChanged && teamFirst) after = await store.setStaffTeam(me.id, person.id, nextTeam)
      if (renamed) after = await store.updateStaff(me.id, person.id, draft)
      if (teamChanged && !teamFirst) after = await store.setStaffTeam(me.id, person.id, nextTeam)
      return emailChanged || !after ? store.setWorkEmail(me.id, person.id, nextEmail) : after
    })
    if (saved) {
      go('view')
      closeSheet(true)
    }
  }

  async function setActive(active: boolean) {
    if (blocked(person.role, active)) return
    if (await act((store) => store.setStaffActive(me.id, person.id, active))) {
      go('view')
      closeSheet(true)
    }
  }

  function askResetPin() {
    const rule = pinResetProblem(me, person)
    setDone(null)
    setProblem(rule)
    if (rule) return
    closeSheet()
    setMode('confirm-pin')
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
   * Not through act: the password is shown once from this reply, and nothing in the board changes. 'new': Make
   * temporary password; when one is still usable the row asks first, and 'replace' makes the new one.
   */
  async function makeTempPassword(kind: TempKind) {
    const rule = tempRule()
    setProblem(rule)
    setDone(null)
    // A rule refusal shows in the open sheet; only a real attempt closes it.
    if (rule) return setMode('view')
    closeSheet()
    setMaking(true)
    let next: Mode = 'view'
    try {
      setMade(await store.makeTempPassword(me.id, person.id, kind))
      // The history now has a sign-in change (History shows it to managers): load it, as a write through act would.
      void act((s) => s.load())
    } catch (e) {
      if (e instanceof TempPasswordLive) next = 'confirm-replace'
      setProblem(words(e))
      // The sheet (and for Reset password its pop-up) has closed: focus goes back to the name, unless the replace question takes it.
      if (next === 'view') toName()
    } finally {
      setMaking(false)
      setMode(next)
    }
  }

  /**
   * Reset password (Phase 34): their own password goes and they are signed out; the PIN stays. Like
   * makeTempPassword, a refusal shows on the page once the question closes, and the history is loaded again after.
   */
  async function removePassword() {
    setDone(null)
    setMaking(true)
    try {
      await store.removePassword(me.id, person.id)
      onPasswordReset()
      setDone(`${person.name}'s password is removed. They choose a new one with Forgot your password.`)
      void act((s) => s.load())
    } catch (e) {
      setProblem(words(e))
    } finally {
      setMaking(false)
      setMode('view')
      toName()
    }
  }

  function askResetPassword() {
    const rule = passwordResetProblem(me, person) ?? (emailsReady && !email ? `${person.name} has no work email yet. Add their work email first.` : null)
    setDone(null)
    setProblem(rule)
    if (rule) return
    closeSheet()
    setMode('confirm-password')
  }

  function askUnlock() {
    const rule = unlockProblem(me, person)
    setDone(null)
    setProblem(rule)
    if (rule) return
    closeSheet()
    setMode('confirm-unlock')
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

  // The sheet was closed by Escape, Close or a tap on the dimmed page.
  const onSheetClose = () => {
    go('view')
    closeSheet(true)
  }

  const messages = (
    <>
      <p role="status" className="font-semibold empty:hidden">
        {done}
      </p>
      {problem && (
        <p role="alert" className="font-semibold text-alert">
          {problem}
        </p>
      )}
    </>
  )

  const statusChip = !person.active ? (person.role === 'groomer' ? 'Hidden' : 'Turned off') : notSetUp ? 'Not set up' : null
  const chipLook = notSetUp && person.active ? 'bg-soon-tint text-soon' : 'border border-line bg-surface-alt text-ink-muted'
  const tone = sheetOpen ? 'bg-brand-tint' : person.active ? '' : 'bg-surface-alt'

  return (
    <li className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 p-4 sm:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1.4fr)_160px] ${tone}`}>
      <div className="col-start-1 flex min-w-0 flex-wrap items-center gap-2 sm:row-start-1">
        <p ref={nameRef} tabIndex={-1} className={`font-display text-xl leading-[26px] font-semibold ${person.active ? '' : 'text-ink-muted'}`}>
          {person.name}
          {isMe && <span className="ml-2 text-sm font-normal text-ink-muted">(you)</span>}
        </p>
        {statusChip && <span className={`rounded-full px-2.5 py-0.5 text-xs leading-4 font-semibold ${chipLook}`}>{statusChip}</span>}
      </div>
      <p className="col-start-1 flex flex-wrap items-center gap-x-3 text-sm text-ink-muted sm:col-start-2 sm:row-start-1">
        {roleLabel(person)}
        {person.active && person.role === 'groomer' && <StatusDot kind={staffKind(person, state.tasks)} />}
      </p>
      <p className="col-start-1 text-sm break-all text-ink-muted sm:col-start-3 sm:row-start-1">{email ?? (emailsReady ? 'No work email' : '')}</p>
      {canActOn(me, person) && (
        <div className="col-start-2 row-span-3 row-start-1 flex gap-2 justify-self-end sm:col-start-4 sm:row-span-1 sm:w-full sm:justify-self-stretch">
          {pickTeam && person.active && !lead && (
            <button
              type="button"
              className={`${BTN} px-4`}
              aria-label={`Pick a team for ${person.name}`}
              onClick={() => {
                clearError()
                setFormRole(person.role)
                setMode('edit')
                setOpen(true)
              }}
            >
              Pick a team
            </button>
          )}
          {person.active ? (
            <button
              ref={manageRef}
              type="button"
              className={`${BTN} w-full px-4`}
              aria-haspopup="dialog"
              aria-label={`Manage ${person.name}`}
              onClick={() => {
                go('view')
                clearError()
                setOpen(true)
              }}
            >
              Manage
            </button>
          ) : lead ? null : (
            <button ref={manageRef} type="button" className={`${BTN} w-full px-4`} onClick={() => void setActive(true)} aria-label={`Turn ${person.name} back on`}>
              Turn back on
            </button>
          )}
        </div>
      )}

      {sheetOpen && (
        <Drawer labelledBy={`manage-${person.id}`} onClose={onSheetClose}>
          <h2 id={`manage-${person.id}`} ref={sheetNameRef} tabIndex={-1} data-autofocus className="font-display text-[28px] leading-8 font-bold outline-none">
            {person.name}
          </h2>
          <p className="mb-4 text-sm text-ink-muted">
            {roleLabel(person)}
            {person.team && person.role !== 'groomer' && person.role !== 'team_manager' && ` · ${TEAM_TITLE[person.team]}`}
            {emailsReady && ` · ${email ?? 'No work email'}`}
          </p>

          {mode === 'edit' && (
            <form onSubmit={save} className="grid gap-3">
              <label className="grid gap-1">
                <span className="label">First name</span>
                <input name="name" required maxLength={30} defaultValue={person.name} autoComplete="off" />
              </label>
              <label className="grid gap-1">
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
              {!lead && (
                <>
                  <label className="grid gap-1">
                    <span className="label">Role</span>
                    <select name="role" value={formRole} onChange={(e) => setFormRole(e.target.value as Role)}>
                      {/* Team manager only for someone who already has new or used cars (the team is saved first). */}
                      {rolesToGive(me, person.role)
                        .filter((r) => r !== 'team_manager' || person.role === 'team_manager' || person.team === 'new_cars' || person.team === 'used_cars')
                        .map((r) => (
                          <option key={r} value={r}>
                            {ROLE_NAME[r]}
                          </option>
                        ))}
                    </select>
                  </label>
                  {(person.role === 'sales' || person.role === 'team_manager') && !(person.team === 'new_cars' || person.team === 'used_cars') && (
                    <p className="text-sm text-ink-muted">A team manager needs New cars or Used cars. Pick one and save, then make them a team manager.</p>
                  )}
                  {(formRole === 'sales' || formRole === 'team_manager') && (
                    <label className="grid gap-1">
                      <span className="label">Team</span>
                      <select key={formRole} name="team" defaultValue={person.team && person.team !== 'groomers' ? person.team : ''}>
                        <TeamOptions role={formRole} />
                      </select>
                    </label>
                  )}
                </>
              )}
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
            <div className="space-y-2 rounded-md border border-alert p-3">
              <p className="font-semibold">
                {off} {person.name}?
              </p>
              <p>
                {person.role === 'groomer'
                  ? "They can't sign in until they're turned back on. Their history stays, and their queued jobs move to Any groomer."
                  : "They can't sign in until they're turned back on. Their history stays."}
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className={BTN} onClick={keepOn}>
                  {person.role === 'groomer' ? 'Keep on the board' : 'Keep it on'}
                </button>
                <button type="button" className={BTN_DANGER_FINAL} onClick={() => void setActive(false)} disabled={busy} autoFocus>
                  {busy ? 'Saving…' : off}
                </button>
              </div>
            </div>
          )}

          {mode === 'view' && (
            <div className="space-y-2">
              <button type="button" className={ACTION} onClick={() => {
                  setFormRole(person.role)
                  go('edit')
                }}
                aria-label={`Change ${person.name}`}>
                <ActionBody label="Change details" help={lead ? 'Name and work email.' : person.team && person.role !== 'groomer' ? 'Name, work email, role and team.' : 'Name, work email and role.'} />
              </button>
              {isMe ? (
                <Link to="/profile#change-pin" className={ACTION} aria-label="Change PIN">
                  <ActionBody label="Change PIN" help="Needs your old PIN." />
                </Link>
              ) : (
                <>
                  {notSetUp ? (
                    <button
                      type="button"
                      className={ACTION}
                      disabled={making}
                      onClick={() => void makeTempPassword('new')}
                      aria-label={`Make a temporary password for ${person.name}`}
                    >
                      <ActionBody label={making ? 'Making…' : 'Make temporary password'} help="For their first sign-in. Shown once." />
                    </button>
                  ) : (
                    <>
                      {/* Until we know who is set up, these can't be offered safely, so they are off and say why. */}
                      <button
                        type="button"
                        className={ACTION}
                        disabled={!setUpKnown}
                        onClick={askResetPin}
                        aria-label={setUpKnown ? `Reset ${person.name}'s PIN` : `Reset ${person.name}'s PIN: can't tell yet whether they are set up`}
                      >
                        <ActionBody label="Reset PIN" help="Clears their PIN so they can choose a new one." />
                      </button>
                      <button
                        type="button"
                        className={ACTION}
                        disabled={!setUpKnown || making}
                        onClick={askResetPassword}
                        aria-label={
                          setUpKnown ? `Reset ${person.name}'s password` : `Reset ${person.name}'s password: can't tell yet whether they are set up`
                        }
                      >
                        <ActionBody label="Reset password" help="For a forgotten password. Their PIN stays." />
                      </button>
                    </>
                  )}
                  {emailsReady && !email && (
                    <p className="text-sm text-ink-muted">
                      {person.name} has no work email, so Forgot your password? can't reach them. A temporary password is shown once and {person.name} chooses their own on first sign-in.
                    </p>
                  )}
                  <button type="button" className={ACTION} onClick={askUnlock} aria-label={`Unlock ${person.name}'s sign-in`}>
                    <ActionBody label="Unlock sign-in" help="Clears wrong tries. Changes no PIN or password." />
                  </button>
                </>
              )}
              {!isMe && !lead && (
                <div className="mt-4 space-y-2 border-t border-line pt-4">
                  <button type="button" className={`${BTN_DANGER} w-full`} onClick={askOff} aria-label={`${off} ${person.name}`}>
                    {off}
                  </button>
                  <p className="text-sm text-ink-muted">
                    {person.role === 'groomer'
                      ? 'Takes them off the board. Their queued jobs move to Any groomer.'
                      : "They can't sign in until they're turned back on."}
                  </p>
                </div>
              )}
            </div>
          )}
          {messages}
          {error && (
            <p role="alert" className="font-semibold text-alert">
              {error}
            </p>
          )}
        </Drawer>
      )}

      <div className="col-span-full space-y-3 empty:hidden">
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
          <ResetPasswordDialog name={person.name} busy={making} onConfirm={() => void removePassword()} onClose={keep} />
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

        {!sheetOpen && messages}
      </div>
    </li>
  )
}
