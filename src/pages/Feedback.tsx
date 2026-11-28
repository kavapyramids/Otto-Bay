import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import PageHead from '../components/PageHead.tsx'
import { BTN_MAIN } from '../components/TaskCard.tsx'
import { ANONYMOUS_NOTICE, FEEDBACK_MAX, KINDS, KIND_WORDS, feedbackProblem, type FeedbackKind } from '../domain/feedback.ts'
import { words } from '../lib/words.ts'
import { useApp } from '../state.tsx'

const NAMED_THANKS = "Thanks. We'll reply under My feedback on your Profile."
const ANONYMOUS_THANKS = "Thanks. We've got it."

/** Send feedback (Phase 15): an optional type, the text, and whether to put your name on it. */
export default function Feedback() {
  const { me, store } = useApp()
  const [kind, setKind] = useState<FeedbackKind | null>(null)
  const [body, setBody] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [thanks, setThanks] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const thanksRef = useRef<HTMLParagraphElement>(null)
  const problemRef = useRef<HTMLParagraphElement>(null)
  // The status line is always on the page so a screen reader hears what lands in it; focus follows the result.
  useEffect(() => {
    if (thanks) thanksRef.current?.focus()
  }, [thanks])
  useEffect(() => {
    if (problem) problemRef.current?.focus()
  }, [problem])
  if (!me) return null

  const count = [...body.trim()].length
  const over = count > FEEDBACK_MAX

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!me || busy) return
    const refused = feedbackProblem(body)
    setThanks(null)
    if (refused) return setProblem(refused)
    setBusy(true)
    setProblem(null)
    try {
      await store.sendFeedback(me.id, { body, anonymous, kind })
      setThanks(anonymous ? ANONYMOUS_THANKS : NAMED_THANKS)
      setBody('')
      setKind(null)
      setAnonymous(false)
    } catch (err) {
      setProblem(words(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PageHead title="Send feedback" note="A bug, an idea, or something you like." />
      <p ref={thanksRef} role="status" tabIndex={-1} className="font-semibold text-free outline-none empty:hidden">
        {thanks}
      </p>
      {thanks && !anonymous && (
        <p>
          <Link to="/profile#my-feedback" className="font-semibold text-brand-text underline">
            See My feedback
          </Link>
        </p>
      )}
      <form onSubmit={submit} aria-label="Send feedback" className="space-y-4 rounded-md border border-line bg-surface p-4">
        <fieldset className="space-y-1">
          <legend className="label">Type (optional)</legend>
          <div className="flex flex-wrap gap-x-5">
            {KINDS.map((k) => (
              <label key={k} className="flex min-h-11 items-center gap-2 font-semibold">
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="size-5 accent-brand" />
                {KIND_WORDS[k]}
              </label>
            ))}
          </div>
          {kind && (
            <button type="button" onClick={() => setKind(null)} className="min-h-11 text-sm font-semibold text-brand-text underline">
              Clear type
            </button>
          )}
        </fieldset>
        <div className="grid gap-1">
          <label htmlFor="feedback-text" className="label">
            Your feedback
          </label>
          <textarea id="feedback-text" rows={6} value={body} onChange={(e) => setBody(e.target.value)} aria-describedby="feedback-hint feedback-count" className="w-full" />
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span id="feedback-hint" className="text-ink-muted">
              No customer names or phone numbers.
            </span>
            <span id="feedback-count" className={over ? 'font-semibold text-alert' : 'text-ink-muted'}>
              {count} / {FEEDBACK_MAX}
            </span>
          </div>
        </div>
        <div className="space-y-1">
          <label className="flex min-h-11 items-center gap-3 font-semibold">
            <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} aria-describedby={anonymous ? 'anonymous-notice' : undefined} className="size-5 accent-brand" />
            Keep it anonymous
          </label>
          {anonymous && (
            <p id="anonymous-notice" className="text-sm text-ink-muted">
              {ANONYMOUS_NOTICE}
            </p>
          )}
        </div>
        <p ref={problemRef} role="alert" tabIndex={-1} className="font-semibold text-alert outline-none empty:hidden">
          {problem}
        </p>
        <button type="submit" disabled={busy} aria-busy={busy} className={`${BTN_MAIN} min-h-11`}>
          {busy ? 'Sending…' : 'Send feedback'}
        </button>
      </form>
    </div>
  )
}
