import { useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { AlertsSetup } from '../components/Alerts.tsx'
import PageHead from '../components/PageHead.tsx'
import { BTN } from '../components/TaskCard.tsx'
import { readAppearance, saveAppearance, type Appearance } from '../lib/appearance.ts'
import { useApp } from '../state.tsx'
import ChangePin from './ChangePin.tsx'

/** The signed-in person's work email. The lead wires this to the real field; null shows the "ask Tracy or RJ" line. */
const WORK_EMAIL: string | null = null

const ROLE_LABEL: Record<string, string> = { groomer: 'Groomer', sales: 'Sales', manager: 'Manager', gm: 'General manager' }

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
  const { me, authKind, signOut } = useApp()
  const { hash } = useLocation()
  const [appearance, setAppearance] = useState(readAppearance)
  // /pin sends people here as /profile#change-pin.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash])
  if (!me) return null

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PageHead title="Profile" />
      <Section id="about" title="You">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="label self-center">Name</dt>
          <dd className="font-semibold">{me.name}</dd>
          <dt className="label self-center">Role</dt>
          <dd>{ROLE_LABEL[me.role] ?? me.role}</dd>
          <dt className="label self-center">Work email</dt>
          <dd>{WORK_EMAIL ?? <span className="text-ink-muted">No work email yet. Ask Tracy or RJ.</span>}</dd>
        </dl>
      </Section>
      {authKind === 'pin' && (
        <Section id="change-pin" title="Change PIN">
          <p className="text-sm text-ink-muted">
            Six digits. You use it each time you sign in.
          </p>
          <ChangePin />
        </Section>
      )}
      <Section id="alerts" title="Alerts">
        <p className="text-sm text-ink-muted">Phone alerts are set for each device you use.</p>
        <AlertsSetup />
        {/* Wire the "car is ready" email switch here, next to the phone alerts switch. */}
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
                className="size-5 accent-red"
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
