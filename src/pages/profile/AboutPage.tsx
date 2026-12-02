import Section from './Section.tsx'

/** About: the logo, what the app is, its version and who made it. */
export default function AboutPage() {
  return (
    <Section id="about" title="About">
      <img src="/brand/ottobay-logo.svg" alt="Ottobay" width={140} height={42} className="logo-light" />
      <img src="/brand/ottobay-logo-reversed.svg" alt="Ottobay" width={140} height={42} className="logo-dark" />
      <p>Ottobay is a job board and storage-yard map for car dealership groomers.</p>
      <p className="font-semibold">Version {__APP_VERSION__}</p>
      <p>Made by KP Enterprise</p>
      <p className="text-ink-muted">Need help? Ask Tracy or RJ.</p>
    </Section>
  )
}
