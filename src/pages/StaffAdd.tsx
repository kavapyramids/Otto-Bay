import { useState, type FormEvent } from 'react'
import { BTN, BTN_MAIN } from '../components/buttons.ts'
import { rolesToGive, staffChangeProblem, staffNameProblem, teamProblem, workEmailProblem } from '../domain/permissions.ts'
import type { Role, Team } from '../domain/types.ts'
import { TEAM_TITLE } from '../lib/staffGroups.ts'
import { ROLE_NAME } from '../lib/status.ts'
import { useApp, useMe } from '../state.tsx'

/** The teams a role can be put in, as the database allows: a team manager leads new or used cars; sales people may also have none yet. */
export const teamChoices = (role: Role): Team[] => (role === 'team_manager' ? ['new_cars', 'used_cars'] : ['new_cars', 'used_cars', 'service'])

/** The Team picker's options; `none` adds "No team yet" (sales people only). */
export function TeamOptions({ role }: { role: Role }) {
  return (
    <>
      {role === 'sales' && <option value="">No team yet</option>}
      {teamChoices(role).map((t) => (
        <option key={t} value={t}>
          {TEAM_TITLE[t]}
        </option>
      ))}
    </>
  )
}

/**
 * The add form: a first name, a role (and a team for sales people and team managers) and a work email (everyone but the
 * admin has one). The new person is Not set up until they use a temporary password, so the form says where to make one.
 */
export default function AddPerson({ onCancel, onAdded }: { onCancel: () => void; onAdded: (notice: string) => void }) {
  const { state, act, busy, error } = useApp()
  const me = useMe()
  const [problem, setProblem] = useState<string | null>(null)
  const [role, setRole] = useState<Role>('sales')
  const hasTeam = role === 'sales' || role === 'team_manager'

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const team = hasTeam ? ((String(data.get('team') ?? '') || null) as Team | null) : null
    const draft = { name: String(data.get('name') ?? '').trim(), role, email: String(data.get('email') ?? '').trim().toLowerCase(), team }
    const rule = staffNameProblem(draft.name) ?? workEmailProblem(draft.email) ?? staffChangeProblem(me, null, { role: draft.role, active: true }, state) ?? teamProblem(draft.role, team)
    setProblem(rule)
    if (rule) return
    let notice: string | null = null
    const next = await act(async (store) => {
      const result = await store.addStaff(me.id, draft)
      notice = result.notice
      return result.state
    })
    if (!next) return
    form.reset()
    const message = notice ?? `${draft.name} is added. Make them a temporary password on their row below so they can sign in.`
    onAdded(message)
  }

  const clear = () => setProblem(null)

  return (
    <form onSubmit={add} className="space-y-3">
      <div className="grid gap-3">
        <label className="grid flex-1 basis-40 gap-1">
          <span className="label">First name</span>
          <input name="name" required maxLength={30} autoComplete="off" onChange={clear} />
        </label>
        <label className="grid flex-1 basis-60 gap-1">
          <span className="label">Work email</span>
          <input name="email" type="email" inputMode="email" required maxLength={254} autoComplete="off" onChange={clear} />
        </label>
        <label className="grid basis-40 gap-1">
          <span className="label">Role</span>
          <select
            name="role"
            value={role}
            onChange={(e) => {
              setRole(e.target.value as Role)
              clear()
            }}
          >
            {rolesToGive(me).map((r) => (
              <option key={r} value={r}>
                {ROLE_NAME[r]}
              </option>
            ))}
          </select>
        </label>
        {hasTeam && (
          <label className="grid basis-40 gap-1">
            <span className="label">Team</span>
            {/* key: a team manager's list has no "No team yet", so the choice starts again when the role changes. */}
            <select key={role} name="team" defaultValue={role === 'team_manager' ? 'used_cars' : ''} onChange={clear}>
              <TeamOptions role={role} />
            </select>
          </label>
        )}
      </div>
      <p className="text-sm text-ink-muted">Once they're added, make them a temporary password from Manage so they can sign in.</p>
      <div className="flex gap-2">
        <button type="submit" className={BTN_MAIN} disabled={busy}>
          {busy ? 'Saving…' : 'Add'}
        </button>
        <button type="button" className={BTN} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {/* The page banner is hidden behind the dialog, so a database refusal shows here. */}
      {(problem ?? error) && (
        <p role="alert" className="font-semibold text-alert">
          {problem ?? error}
        </p>
      )}
    </form>
  )
}
