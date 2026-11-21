import { useCallback, useEffect, useState } from 'react'

/** The id a job's card carries (TaskCard), so keyboard focus can be put back on it. */
export const jobCardId = (taskId: string) => `job-${taskId}`

/**
 * After an action moves or removes the card a person was on, keyboard focus would fall to the page body. Put it on that
 * job's card if it is still on screen, else on the page's heading. The result is announced through the status line.
 */
export function focusJob(taskId: string | null): void {
  const card = taskId ? document.getElementById(jobCardId(taskId)) : null
  // A card inside a closed fold is hidden, and can't take focus.
  const target = card?.checkVisibility() ? card : document.querySelector<HTMLElement>('h1')
  target?.focus()
}

/**
 * Returns a function to call once an action has succeeded. Focus moves after React has drawn the new page, so the card
 * is where it will stay.
 */
export function useFocusJob(): (taskId: string | null) => void {
  const [request, setRequest] = useState<{ taskId: string | null } | null>(null)
  useEffect(() => {
    if (request) focusJob(request.taskId)
  }, [request])
  return useCallback((taskId) => setRequest({ taskId }), [])
}
