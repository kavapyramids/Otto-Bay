import { useApp } from '../../state.tsx'
import Logo from '../../components/Logo.tsx'
import Section from './Section.tsx'

/** About: the logo, what the app is, its version and who made it. */
export default function AboutPage() {
  const { me } = useApp()
  // Groomers, mechanics and sales ask Tracy or RJ; managers, general managers and the admin are who they ask.
  const asksForHelp = me?.role === 'groomer' || me?.role === 'mechanic' || me?.role === 'sales'
  return (
    <Section id="about" title="About">
      <Logo width={140} />
      <p>Ottobay is a job board and storage-yard map for car dealership groomers.</p>
      <p className="font-semibold">Version {__APP_VERSION__}</p>
      <p>Made by KP Enterprise</p>
      {asksForHelp && <p className="text-ink-muted">Need help? Ask Tracy or RJ.</p>}
    </Section>
  )
}
