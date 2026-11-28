import { Link } from 'react-router'

/** The small teal dot for "you have a reply you haven't seen" (teal is the brand; red is for problems only). */
export function NewReplyDot({ className = '' }: { className?: string }) {
  return (
    <>
      <span aria-hidden className={`size-2.5 rounded-full bg-brand ring-2 ring-surface ${className}`} />
      <span className="sr-only">new reply to your feedback</span>
    </>
  )
}

/** The name menu's feedback links: Send feedback for everyone, Feedback inbox for the people who read it. */
export function FeedbackMenuLinks({ canRead, close, className }: { canRead: boolean; close: () => void; className: string }) {
  return (
    <>
      <Link to="/feedback" onClick={close} className={className}>
        Send feedback
      </Link>
      {canRead && (
        <Link to="/feedback/inbox" onClick={close} className={className}>
          Feedback inbox
        </Link>
      )}
    </>
  )
}
