import type { LogEntry } from '../data/store.ts'
import { staffName } from './permissions.ts'
import type { Staff } from './types.ts'

/**
 * Sign-in changes for the History page (review fix C3): temporary passwords, own passwords chosen, PIN resets and
 * removals, and sign-ins unlocked, in plain words with who and when. General managers and the admin only (canSeeSignInChanges, and the
 * database's rule on task_log). Never on the board's activity feed (domain/activity.ts leaves these actions out). Nothing secret is ever
 * in a log entry: only who, whose login and when.
 */
export interface CredentialLine {
  id: string
  at: string
  text: string
}

const ACTIONS: LogEntry['action'][] = ['temp_password', 'password_set', 'pin_reset', 'sign_in_unlocked', 'password_reset', 'email_changed']

/** "Jo's", but "someone's" for a login that is gone. */
const whose = (name: string) => `${name}'s`

/** `viewer`: the person looking, for names (staffName: the admin is Office to staff). */
export function credentialLines(log: LogEntry[], staff: Staff[], viewer?: Staff | null): CredentialLine[] {
  const name = (id: string | null | undefined) => staffName(staff, id ?? null, 'someone', viewer)
  const Name = (id: string | null | undefined) => staffName(staff, id ?? null, 'Someone', viewer)
  const text = (e: LogEntry): string => {
    const own = e.staffId === e.targetId
    if (e.action === 'sign_in_unlocked') return `${Name(e.staffId)} unlocked ${whose(name(e.targetId))} sign-in`
    // Phase 34: a password reset is by a manager (Reset password) or their own (Forgot password, by emailed code).
    if (e.action === 'password_reset') return own ? `${Name(e.staffId)} reset their own password with an emailed code` : `${Name(e.staffId)} reset ${whose(name(e.targetId))} password`
    if (e.action === 'email_changed') return `${Name(e.staffId)} changed their own work email`
    if (e.action === 'password_set') return `${Name(e.targetId ?? e.staffId)} chose their own password`
    if (e.action === 'temp_password') {
      // The person's own row is from scripts/issue-passwords.mjs, not a manager.
      if (own) return `A temporary password was made for ${name(e.targetId)}`
      return e.note === 'Password reset' ? `${Name(e.staffId)} reset ${whose(name(e.targetId))} password` : `${Name(e.staffId)} made a temporary password for ${name(e.targetId)}`
    }
    if (own) return e.note === 'PIN removed' ? `${Name(e.staffId)} removed their own PIN` : `${Name(e.staffId)} reset their own PIN with an emailed link`
    return `${Name(e.staffId)} reset ${whose(name(e.targetId))} PIN`
  }
  return log
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => ACTIONS.includes(e.action))
    .sort((a, b) => Date.parse(b.e.at) - Date.parse(a.e.at) || b.i - a.i)
    .map(({ e, i }) => ({ id: `${e.at}-${i}`, at: e.at, text: text(e) }))
}
