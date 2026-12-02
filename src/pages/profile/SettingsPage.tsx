import { RotateCcw } from 'lucide-react'
import { useRef, useState } from 'react'
import { AlertsSetup } from '../../components/Alerts.tsx'
import { BTN } from '../../components/TaskCard.tsx'
import { isAdmin } from '../../domain/permissions.ts'
import { readAppearance, saveAppearance, type Appearance } from '../../lib/appearance.ts'
import { replayTour } from '../../lib/tours.ts'
import { words } from '../../lib/words.ts'
import { useApp } from '../../state.tsx'
import Section from './Section.tsx'
import { useMyProfile } from './useMyProfile.ts'

const CHOICES: [Appearance, string][] = [
  ['system', 'Match my device'],
  ['light', 'Light'],
  ['dark', 'Dark'],
]

/** Settings: alerts (this device and car-ready email), appearance, and the tour. */
export default function SettingsPage() {
  const { me, store } = useApp()
  const { profile, setProfile, loadError, retry } = useMyProfile()
  const [appearance, setAppearance] = useState(readAppearance)
  const [problem, setProblem] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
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
    <div className="space-y-4">
      <Section id="alerts" title="Alerts">
        <p className="text-sm text-ink-muted">Phone alerts are set for each device you use.</p>
        <AlertsSetup />
        {loadError && !isAdmin(me) && (
          <div className="space-y-1">
            <p role="alert" className="font-semibold text-alert">
              {loadError}
            </p>
            <button type="button" className={`${BTN} min-h-11`} onClick={retry}>
              Try again
            </button>
          </div>
        )}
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
      {!isAdmin(me) && (
        <Section id="tour" title="Tutorial">
          <p className="text-sm text-ink-muted">A quick look at the buttons you will use.</p>
          <button type="button" onClick={replayTour} className={`${BTN} inline-flex min-h-11 items-center gap-2`}>
            <RotateCcw className="size-4" aria-hidden />
            Show me around again
          </button>
        </Section>
      )}
    </div>
  )
}
