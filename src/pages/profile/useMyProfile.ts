import { useEffect, useState } from 'react'
import type { MyProfile } from '../../data/store.ts'
import { words } from '../../lib/words.ts'
import { useApp } from '../../state.tsx'

/** Your work email and alert switches aren't in the app state (only you, Tracy and RJ may read them), so the pages that show them load them here. */
export function useMyProfile() {
  const { me, store } = useApp()
  const [profile, setProfile] = useState<MyProfile | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loadTry, setLoadTry] = useState(0)
  const meId = me?.id
  const role = me?.role ?? ''
  useEffect(() => {
    if (!meId) return
    let live = true
    store.myProfile(meId, role).then(
      (p) => live && setProfile(p),
      (e: unknown) => live && setLoadError(`Couldn't load your details. ${words(e)}`),
    )
    return () => {
      live = false
    }
  }, [store, meId, role, loadTry])
  const retry = () => {
    setLoadError(null)
    setLoadTry((n) => n + 1)
  }
  return { profile, setProfile, loadError, retry }
}
