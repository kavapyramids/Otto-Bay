import { Link } from 'react-router'

export default function Home() {
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">Groomers Bay v0.2.0 (in progress)</h1>
      <p className="text-slate-600">
        Pick a dashboard. The v0.1.0 demo is kept in <code>legacy/index.html</code>.
      </p>
      <div className="flex gap-3">
        <Link to="/office" className="rounded-lg bg-slate-900 px-4 py-2 text-white">
          Office dashboard
        </Link>
        <Link to="/groomer" className="rounded-lg border border-slate-300 px-4 py-2">
          Groomer dashboard
        </Link>
      </div>
    </section>
  )
}
