import { useApp } from '../state.tsx'

const BTN = 'min-h-11 rounded-sm border border-line bg-surface px-4 py-2 font-semibold text-ink hover:border-ink'

/** The root error screen: used instead of React Router's default page when a page breaks. */
export default function ErrorScreen() {
  const { signOut } = useApp()
  return (
    <main id="main" role="alert" className="mx-auto max-w-sm space-y-3 p-4">
      <h1 className="font-display text-[28px] leading-8 font-bold">That page broke</h1>
      <p>Groomers Bay hit a problem showing it. Try again. If it keeps happening, sign out and back in.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => window.location.reload()} className={BTN}>
          Try again
        </button>
        <button type="button" onClick={() => void signOut()} className={BTN}>
          Sign out
        </button>
      </div>
    </main>
  )
}
