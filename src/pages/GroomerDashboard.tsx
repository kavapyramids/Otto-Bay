import { Clock } from 'lucide-react'

export default function GroomerDashboard() {
  return (
    <section className="space-y-2">
      <h1 className="flex items-center gap-2 text-xl font-bold">
        <Clock className="size-5" aria-hidden />
        Groomer dashboard
      </h1>
      <p className="text-slate-600">Now, Up next and Done today come in build step 4.</p>
    </section>
  )
}
