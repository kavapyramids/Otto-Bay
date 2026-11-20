import { useNavigate } from 'react-router'
import type { Role, Staff } from '../domain/types.ts'
import { useApp } from '../state.tsx'

/** Demo sign-in: pick a person. Phase 3 swaps this one page for real logins. */
const GROUPS: { title: string; roles: Role[] }[] = [
  { title: 'Groomer', roles: ['groomer'] },
  { title: 'Office', roles: ['sales'] },
  { title: 'Managers', roles: ['gm', 'manager'] },
]

const ROLE_NAME: Record<Role, string> = { groomer: 'Groomer', sales: 'Sales', manager: 'Branch manager', gm: 'General manager' }

export default function Home() {
  const { state, setMe } = useApp()
  const navigate = useNavigate()

  function pick(person: Staff) {
    setMe(person.id)
    navigate(person.role === 'groomer' ? '/groomer' : '/office')
  }

  return (
    <section className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="font-display text-[28px] leading-8 font-bold">Who's using Groomers Bay?</h1>
        <p className="mt-1 text-ink-muted">Pick yourself. You can switch person from the header at any time.</p>
      </div>
      {GROUPS.map((group) => (
        <div key={group.title} className="space-y-2">
          <h2 className="label">{group.title}</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {state.staff
              .filter((s) => group.roles.includes(s.role))
              .map((person) => (
                <li key={person.id}>
                  <button
                    type="button"
                    onClick={() => pick(person)}
                    className="w-full rounded-md border border-line bg-surface p-4 text-left hover:border-ink focus-visible:outline-2 focus-visible:outline-red"
                  >
                    <span className="block font-display text-xl font-semibold">{person.name}</span>
                    <span className="text-sm text-ink-muted">{ROLE_NAME[person.role]}</span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
