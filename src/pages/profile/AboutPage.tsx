import { useApp } from '../../state.tsx'
import Section from './Section.tsx'

/** About: the logo, what the app is, its version and who made it. */
export default function AboutPage() {
  const { me } = useApp()
  // Groomers and sales ask Tracy or RJ; managers, general managers and the admin are who they ask.
  const asksForHelp = me?.role === 'groomer' || me?.role === 'sales'
  return (
    <Section id="about" title="About">
      <img src="/brand/ottobay-logo.svg" alt="Ottobay" width={140} height={42} className="logo-light" />
      <img src="/brand/ottobay-logo-reversed.svg" alt="Ottobay" width={140} height={42} className="logo-dark" />
      <p>Ottobay is a job board and storage-yard map for car dealership groomers.</p>
      <p className="font-semibold">Version {__APP_VERSION__}</p>
      <p>Made by KP Enterprise</p>
      {asksForHelp && <p className="text-ink-muted">Need help? Ask Tracy or RJ.</p>}
    </Section>
  )
}
