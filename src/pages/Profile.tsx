import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { AlertsSetup } from '../components/Alerts.tsx'
import MyFeedback from '../components/MyFeedback.tsx'
import PageHead from '../components/PageHead.tsx'
import { BTN } from '../components/TaskCard.tsx'
import type { MyProfile } from '../data/store.ts'
import { isAdmin } from '../domain/permissions.ts'
import { replayTour } from '../lib/tours.ts'
import { readAppearance, saveAppearance, type Appearance } from '../lib/appearance.ts'
import { words } from '../lib/words.ts'
import { ROLE_NAME } from '../lib/status.ts'
import { useApp } from '../state.tsx'
import ChangePin from './ChangePin.tsx'


const CHOICES: [Appearance, string][] = [
  ['system', 'Match my device'],
  ['light', 'Light'],
  ['dark', 'Dark'],
]

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="space-y-3 rounded-md border border-line bg-surface p-4">
      <h2 id={`${id}-title`} className="font-display text-xl leading-6 font-bold">
        {title}
      </h2>
      {children}
    </section>
  )
}

/** Your own details and settings: who you are, your PIN, alerts on this device, appearance, sign out. */
export default function Profile() {
  const { me, authKind, signOut, store } = useApp()
  const { hash } = useLocation()
  const [appearance, setAppearance] = useState(readAppearance)
  // Your work email and email switch aren't in the app state (only you, Tracy and RJ may read them), so they load here.
  const [profile, setProfile] = useState<MyProfile | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loadTry, setLoadTry] = useState(0)
  const meId = me?.id
  // /pin sends people here as /profile#change-pin.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash])
  useEffect(() => {
    if (!meId) return
    let live = true
    store.myProfile(meId).then(
      (p) => live && setProfile(p),
      (e: unknown) => live && setLoadError(`Couldn't load your work email. ${words(e)}`),
    )
    return () => {
      live = false
    }
  }, [store, meId, loadTry])
  if (!me) return null

  async function switchEmails(on: boolean) {
    if (!me || !profile || saving.current) return
    saving.current = true
    const before = profile
    // The box follows the tap straight away, and goes back if saving fails.
    setProfile({ ...before, emailReadyAlerts: on })
    setBusy(true)
    setProblem(null)
    setSaved(null)
    try {
      const next = await store.setEmailReadyAlerts(me.id, on)
      setProfile(next)
      setSaved(next.emailReadyAlerts ? 'Car-ready emails are on.' : 'Car-ready emails are off.')
    } catch (e) {
      setProfile(before)
      setProblem(words(e))
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  const workEmail = profile?.workEmail ?? null

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PageHead title="Profile" />
      <Section id="about" title="You">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="label self-center">Name</dt>
          <dd className="font-semibold">{me.name}</dd>
          <dt className="label self-center">Role</dt>
          <dd>{ROLE_NAME[me.role]}</dd>
          {isAdmin(me) ? (
            <dd className="col-span-2 text-ink-muted">This login is managed by KP Enterprise. Change your PIN below.</dd>
          ) : (
            <>
              <dt className="label self-center">Work email</dt>
              <dd className="break-all">
                {loadError ? (
                  <div className="space-y-1">
                    <span role="alert" className="block font-semibold text-alert">
                      {loadError}
                    </span>
                    <button type="button" className={`${BTN} min-h-11`} onClick={() => {
                        setLoadError(null)
                        setLoadTry((n) => n + 1)
                      }}>
                      Try again
                    </button>
                  </div>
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
      {authKind === 'pin' && (
        <Section id="change-pin" title="Change PIN">
          <ChangePin />
        </Section>
      )}
      <Section id="my-feedback" title="My feedback">
        <MyFeedback />
      </Section>
      <Section id="alerts" title="Alerts">
        <p className="text-sm text-ink-muted">Phone alerts are set for each device you use.</p>
        <AlertsSetup />
        {profile && !isAdmin(me) && (
          <div className="space-y-1">
            <label className="flex min-h-11 items-center gap-3 font-semibold">
              <input
                type="checkbox"
                checked={profile.emailReadyAlerts}
                disabled={!workEmail}
                aria-busy={busy}
                aria-describedby={workEmail ? undefined : 'email-alerts-note'}
                onChange={(e) => void switchEmails(e.target.checked)}
                className="size-5 accent-brand"
              />
              Email me when a car I asked for is ready
            </label>
            {!workEmail && (
              <p id="email-alerts-note" className="text-sm text-ink-muted">
                This needs a work email. {me.role === 'manager' ? 'Ask RJ to add yours.' : 'Ask Tracy or RJ to add yours.'}
              </p>
            )}
          </div>
        )}
        {problem && (
          <p role="alert" className="font-semibold text-alert">
            {problem}
          </p>
        )}
        <p role="status" className="text-sm text-ink-muted empty:hidden">
          {saved}
        </p>
      </Section>
      {!isAdmin(me) && (
        <Section id="tour" title="Tour">
          <p className="text-sm text-ink-muted">A quick look at the buttons you will use.</p>
          <button type="button" onClick={replayTour} className={`${BTN} min-h-11`}>
            Show me around
          </button>
        </Section>
      )}
      <Section id="appearance" title="Appearance">
        <fieldset className="space-y-1">
          <legend className="sr-only">Appearance</legend>
          {CHOICES.map(([value, label]) => (
            <label key={value} className="flex min-h-11 items-center gap-3 font-semibold">
              <input
                type="radio"
                name="appearance"
                value={value}
                checked={appearance === value}
                onChange={() => {
                  saveAppearance(value)
                  setAppearance(value)
                }}
                className="size-5 accent-brand"
              />
              {label}
            </label>
          ))}
        </fieldset>
      </Section>
      <button type="button" onClick={() => void signOut()} className={`${BTN} min-h-11 w-full sm:w-auto`}>
        {authKind === 'pin' ? 'Sign out' : 'Switch person'}
      </button>
    </div>
  )
}
