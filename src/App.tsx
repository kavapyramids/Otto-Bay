import { Car } from 'lucide-react'
import { NavLink, Outlet } from 'react-router'

const tab = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-1.5 text-sm font-medium ${
    isActive ? 'bg-white text-slate-900' : 'text-slate-200 hover:bg-slate-700'
  }`

export default function App() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex items-center justify-between bg-slate-900 px-4 py-3 text-white">
        <NavLink to="/" className="flex items-center gap-2 font-semibold">
          <Car className="size-5" aria-hidden />
          Groomers Bay
        </NavLink>
        <nav className="flex gap-1">
          <NavLink to="/office" className={tab}>
            Office
          </NavLink>
          <NavLink to="/groomer" className={tab}>
            Groomer
          </NavLink>
        </nav>
      </header>
      <main className="mx-auto max-w-3xl p-4">
        <Outlet />
      </main>
      <footer className="py-6 text-center text-sm text-slate-500">© 2026 KP Enterprise</footer>
    </div>
  )
}
