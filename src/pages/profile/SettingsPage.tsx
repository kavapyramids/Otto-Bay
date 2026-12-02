import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { BTN } from '../../components/TaskCard.tsx'
import { isAdmin } from '../../domain/permissions.ts'
import { readAppearance, saveAppearance, type Appearance } from '../../lib/appearance.ts'
import { replayTour } from '../../lib/tours.ts'
import { useApp } from '../../state.tsx'
import AlertCards from './AlertCards.tsx'
import Section from './Section.tsx'

const CHOICES: [Appearance, string][] = [
  ['system', 'Match my device'],
  ['light', 'Light'],
  ['dark', 'Dark'],
]

/** Settings: phone and email notifications, appearance, and the tour. */
export default function SettingsPage() {
  const { me } = useApp()
  const [appearance, setAppearance] = useState(readAppearance)
  if (!me) return null

  return (
    <div className="space-y-4">
      <AlertCards />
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
