import { ClipboardList } from 'lucide-react'

export default function OfficeDashboard() {
  return (
    <section className="space-y-2">
      <h1 className="flex items-center gap-2 text-xl font-bold">
        <ClipboardList className="size-5" aria-hidden />
        Office dashboard
      </h1>
      <p className="text-slate-600">Groomer status, new task form and task board come in build step 5.</p>
    </section>
  )
}
