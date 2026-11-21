import { useCallback, useEffect, useRef, useState } from 'react'

/** The text for a page's status line (role="status"). Saying it clears first and sets a moment later, so the same words twice are announced twice. */
export function useStatus(): readonly [string | null, (message: string | null) => void] {
  const [text, setText] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const say = useCallback((message: string | null) => {
    clearTimeout(timer.current)
    setText(null)
    if (message) timer.current = setTimeout(() => setText(message), 60)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  return [text, say]
}
