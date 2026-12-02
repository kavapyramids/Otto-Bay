import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { unseenCount } from '../domain/feedback.ts'
import type { Staff } from '../domain/types.ts'
import { useApp } from '../state.tsx'

/** My feedback (Profile > Feedback) sends this once it has marked replies seen, so the name menu dot goes without waiting for the next refresh. */
export const FEEDBACK_SEEN_EVENT = 'ottobay:feedback-seen'

const NONE = { canRead: false, unseen: 0 }

export interface FeedbackSignals {
  /** The person reads all feedback (a fact from the database). */
  canRead: boolean
  /** Replies to their own feedback they have not seen. */
  unseen: number
}

/**
 * The name menu's two feedback facts: whether to show Feedback inbox, and how many replies are unseen (the dot).
 * Loaded on sign-in, on window focus, on each route change and when My feedback marks replies seen. No polling.
 * A failed load leaves the last answer: the dot is a convenience, so it never shows an error.
 */
export function useFeedbackSignals(me: Staff): FeedbackSignals {
  const { store } = useApp()
  const { pathname } = useLocation()
  // Kept with the person they are for, so a new person on the same screen starts with nothing (not the last one's link or dot).
  const [signals, setSignals] = useState<FeedbackSignals & { for: string }>({ for: me.id, ...NONE })
  const [refreshes, setRefreshes] = useState(0)
  const meId = me.id

  useEffect(() => {
    const again = () => setRefreshes((n) => n + 1)
    window.addEventListener('focus', again)
    window.addEventListener(FEEDBACK_SEEN_EVENT, again)
    return () => {
      window.removeEventListener('focus', again)
      window.removeEventListener(FEEDBACK_SEEN_EVENT, again)
    }
  }, [])

  useEffect(() => {
    let live = true
    // Promise.resolve().then so a store without these methods fails quietly instead of throwing here.
    Promise.resolve()
      .then(() => Promise.all([store.canReadFeedback(meId), store.myFeedback(meId)]))
      .then(
        ([canRead, mine]) => live && setSignals({ for: meId, canRead, unseen: unseenCount(mine) }),
        () => {
          // Deliberate: see above.
        },
      )
    return () => {
      live = false
    }
  }, [store, meId, pathname, refreshes])

  return signals.for === meId ? { canRead: signals.canRead, unseen: signals.unseen } : NONE
}
