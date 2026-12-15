import { describe, expect, it } from 'vitest'
import type { LogEntry } from '../data/store.ts'
import { ADMIN } from './fixtures.ts'
import { credentialLines } from './credentialLog.ts'
import type { Staff } from './types.ts'

const person = (id: string, name: string, role: Staff['role'] = 'sales'): Staff => ({ id, name, role, rank: 1, shiftStatus: 'on_shift', active: true })
const STAFF = [person('rj', 'RJ', 'gm'), person('tracy', 'Tracy', 'manager'), person('jo', 'Jo'), ADMIN]
const entry = (action: LogEntry['action'], staffId: string, targetId: string | null, at: string, note: string | null = null): LogEntry => ({
  at,
  staffId,
  action,
  taskId: null,
  rego: null,
  note,
  targetId,
})

describe('credentialLines (sign-in changes on the History page, for managers)', () => {
  it('says who did what for whom, in plain words, newest first, and never anything secret', () => {
    const log = [
      entry('temp_password', 'rj', 'jo', '2026-12-04T01:00:00Z'),
      entry('password_set', 'jo', 'jo', '2026-12-04T02:00:00Z'),
      entry('pin_reset', 'tracy', 'jo', '2026-12-04T03:00:00Z'),
      entry('temp_password', 'rj', 'jo', '2026-12-04T04:00:00Z', 'Password reset'),
      entry('pin_reset', 'jo', 'jo', '2026-12-04T05:00:00Z', 'PIN removed'),
      entry('sign_in_unlocked', 'tracy', 'jo', '2026-12-04T06:00:00Z'),
    ]
    expect(credentialLines(log, STAFF).map((l) => l.text)).toEqual([
      "Tracy unlocked Jo's sign-in",
      'Jo removed their own PIN',
      "RJ reset Jo's password",
      "Tracy reset Jo's PIN",
      'Jo chose their own password',
      'RJ made a temporary password for Jo',
    ])
    expect(credentialLines(log, STAFF)[0].at).toBe('2026-12-04T06:00:00Z')
  })

  it("tells a Forgot PIN link's reset and the script's temporary password apart from a manager's", () => {
    const log = [entry('pin_reset', 'jo', 'jo', '2026-12-04T01:00:00Z'), entry('temp_password', 'jo', 'jo', '2026-12-04T02:00:00Z')]
    expect(credentialLines(log, STAFF).map((l) => l.text)).toEqual(['A temporary password was made for Jo', 'Jo reset their own PIN with an emailed link'])
  })

  it('Phase 34: a password reset by a manager or by emailed code, and an own work email change', () => {
    const log = [
      entry('password_reset', 'rj', 'jo', '2026-12-04T01:00:00Z'),
      entry('password_reset', 'jo', 'jo', '2026-12-04T02:00:00Z'),
      entry('email_changed', 'jo', 'jo', '2026-12-04T03:00:00Z'),
    ]
    expect(credentialLines(log, STAFF).map((l) => l.text)).toEqual([
      'Jo changed their own work email',
      'Jo reset their own password with an emailed code',
      "RJ reset Jo's password",
    ])
  })

  it('leaves out every other kind of entry, and keeps ids apart for two entries at the same time', () => {
    const log = [
      entry('finished', 'jo', null, '2026-12-04T01:00:00Z'),
      entry('staff_changed', 'rj', 'jo', '2026-12-04T01:00:00Z'),
      entry('pin_reset', 'rj', 'jo', '2026-12-04T01:00:00Z'),
      entry('pin_reset', 'rj', 'tracy', '2026-12-04T01:00:00Z'),
    ]
    const lines = credentialLines(log, STAFF)
    expect(lines).toHaveLength(2)
    expect(new Set(lines.map((l) => l.id)).size).toBe(2)
  })

  it('names the admin as Karlos (KP) to the admin and Office to everyone else, and someone unknown as someone', () => {
    const log = [entry('pin_reset', ADMIN.id, 'gone', '2026-12-04T01:00:00Z')]
    expect(credentialLines(log, STAFF, ADMIN)[0].text).toBe("Karlos (KP) reset someone's PIN")
    expect(credentialLines(log, STAFF, STAFF[0])[0].text).toBe("Office reset someone's PIN")
    expect(credentialLines(log, STAFF)[0].text).toBe("Office reset someone's PIN")
  })
})
