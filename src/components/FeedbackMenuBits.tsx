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

/** The name menu's Feedback inbox link, for the people who read feedback. (Sending feedback is on Profile.) */
export function FeedbackInboxLink({ canRead, close, className }: { canRead: boolean; close: () => void; className: string }) {
  return canRead ? (
    <Link to="/feedback/inbox" onClick={close} className={className}>
      Feedback inbox
    </Link>
  ) : null
}
