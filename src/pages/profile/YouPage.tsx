import { useEffect, useState } from 'react'
import { BTN } from '../../components/TaskCard.tsx'
import { DEMO_PASSWORD } from '../../data/seed.ts'
import type { SignInWays } from '../../data/store.ts'
import { isAdmin } from '../../domain/permissions.ts'
import { ROLE_NAME } from '../../lib/status.ts'
import { words } from '../../lib/words.ts'
import { useApp } from '../../state.tsx'
import ChangePassword, { PinWithPassword, RemoveMyPin } from '../ChangePassword.tsx'
import ChangePin from '../ChangePin.tsx'
import Section from './Section.tsx'
import YourEmail from './YourEmail.tsx'
import { useMyProfile } from './useMyProfile.ts'

/** A load failure with a way to try again, as the work email line shows it. */
function LoadProblem({ text, retry }: { text: string; retry: () => void }) {
  return (
    <div className="space-y-1">
      <span role="alert" className="block font-semibold text-alert">
        {text}
      </span>
      <button type="button" className={`${BTN} min-h-11`} onClick={retry}>
        Try again
      </button>
    </div>
  )
}

/** Which ways in the signed-in person has (password, PIN), for the cards below; reloaded after a PIN is set. */
function useSignInWays() {
  const { me, store } = useApp()
  const [ways, setWays] = useState<SignInWays | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [loadTry, setLoadTry] = useState(0)
  const meId = me?.id
  useEffect(() => {
    if (!meId) return
    let live = true
    store.mySignInWays(meId).then(
      (w) => {
        if (!live) return
        setWays(w)
        setProblem(null)
      },
      (e: unknown) => live && setProblem(`Couldn't tell how you sign in. ${words(e)}`),
    )
    return () => {
      live = false
    }
  }, [store, meId, loadTry])
  return { ways, problem, reload: () => setLoadTry((n) => n + 1) }
}

/**
 * Profile: who you are, then (Phase 27) Change password and Set a PIN / Change PIN, both proved with the password.
 * The admin has no password, so it keeps the old-PIN Change PIN form (real logins only).
 */
export default function YouPage() {
  const { me, authKind } = useApp()
  const { profile, setProfile, loadError, retry } = useMyProfile()
  const admin = !!me && isAdmin(me)
  if (!me) return null
  const workEmail = profile?.workEmail ?? null

  return (
    <div className="space-y-4">
      <Section id="you" title="You">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="label self-center">Name</dt>
          <dd className="font-semibold">{me.name}</dd>
          <dt className="label self-center">Role</dt>
          <dd>{ROLE_NAME[me.role]}</dd>
          {admin ? (
            // The demo has no PINs, so it shows no Change PIN form to point at.
            <dd className="col-span-2 text-ink-muted">This login is managed by KP Enterprise.{authKind === 'pin' && ' Change your PIN below.'}</dd>
          ) : (
            <>
              <dt className="label self-center">Work email</dt>
              <dd className="break-all">
                {loadError ? (
                  <LoadProblem text={loadError} retry={retry} />
                ) : !profile ? (
                  <span className="text-ink-muted">…</span>
                ) : (
                  (workEmail ?? <span className="text-ink-muted">No work email yet. {me.role === 'manager' ? 'Ask RJ.' : 'Ask Tracy or RJ.'}</span>)
                )}
              </dd>
            </>
          )}
        </dl>
      </Section>
      {admin ? (
        authKind === 'pin' && (
          <Section id="change-pin" title="Change PIN">
            <ChangePin />
          </Section>
        )
      ) : (
        <PasswordAndPin email={profile ? workEmail : undefined} onEmail={(next) => setProfile(profile && { ...profile, workEmail: next })} />
      )}
    </div>
  )
}

const NO_PASSWORD = 'You have no password of your own yet. Ask Tracy or RJ for a first-time password.'

function PasswordAndPin({ email, onEmail }: { email: string | null | undefined; onEmail: (email: string) => void }) {
  const { ways, problem, reload } = useSignInWays()
  const { authKind } = useApp()
  // Kept here, not in Remove my PIN's form, which goes once the PIN has: a live region that stays mounted, so it is read out.
  const [pinNote, setPinNote] = useState<string | null>(null)
  const waiting = problem ? <LoadProblem text={problem} retry={reload} /> : <p className="text-ink-muted">…</p>
  const noPassword = <p className="text-ink-muted">{NO_PASSWORD}</p>
  return (
    <>
      <YourEmail email={email} hasPassword={ways?.hasPassword} onSaved={onEmail} />
      <Section id="change-password" title="Change password">
        {!ways ? waiting : ways.hasPassword ? <ChangePassword email={email ?? null} /> : noPassword}
        {authKind === 'pick' && (
          <p className="text-sm text-ink-muted">
            Demo: the sample people's password is <span translate="no" className="font-mono">{DEMO_PASSWORD}</span>.
          </p>
        )}
      </Section>
      {/* The id stays change-pin, so /pin and the Staff page's Change PIN link land here. */}
      <Section id="change-pin" title={ways?.hasPin ? 'Change PIN' : ways ? 'Set a PIN' : 'PIN'}>
        <p role="status" className="font-semibold text-free empty:hidden">
          {pinNote}
        </p>
        {!ways ? (
          waiting
        ) : ways.hasPassword ? (
          <>
            <PinWithPassword
              hasPin={ways.hasPin}
              onDone={() => {
                setPinNote(null)
                reload()
              }}
            />
            {ways.hasPin && (
              <RemoveMyPin
                onDone={(note) => {
                  setPinNote(note)
                  reload()
                }}
              />
            )}
          </>
        ) : (
          noPassword
        )}
      </Section>
    </>
  )
}
