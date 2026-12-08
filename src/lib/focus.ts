import { useCallback, useEffect, useState } from 'react'

/** The id a job's card carries (TaskCard), so keyboard focus can be put back on it. */
export const jobCardId = (taskId: string) => `job-${taskId}`

/**
 * After an action moves or removes the card a person was on, keyboard focus would fall to the page body. Put it on that
 * job's card if it is still on screen, else on `fallback` (a selector; the page's heading by default). The result is announced through the status line.
 */
export function focusJob(taskId: string | null, fallback = 'h1'): void {
  const card = taskId ? document.getElementById(jobCardId(taskId)) : null
  // A card inside a closed fold is hidden, and can't take focus.
  const target = card?.checkVisibility() ? card : document.querySelector<HTMLElement>(fallback)
  target?.focus()
}

/**
 * Returns a function to call once an action has succeeded. Focus moves after React has drawn the new page, so the card
 * is where it will stay.
 */
export function useFocusJob(): (taskId: string | null, fallback?: string) => void {
  const [request, setRequest] = useState<{ taskId: string | null; fallback?: string } | null>(null)
  useEffect(() => {
    if (request) focusJob(request.taskId, request.fallback)
  }, [request])
  return useCallback((taskId, fallback) => setRequest({ taskId, fallback }), [])
}
