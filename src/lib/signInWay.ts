/** How this device last signed in (Phase 27): email and password (the default) or PIN. Never the email itself. */
export type SignInWay = 'password' | 'pin'

export const SIGN_IN_WAY_KEY = 'gb-sign-in-way'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export function readSignInWay(storage: StorageLike): SignInWay {
  try {
    return storage.getItem(SIGN_IN_WAY_KEY) === 'pin' ? 'pin' : 'password'
  } catch {
    // Blocked storage (private mode): start on email and password.
    return 'password'
  }
}

export function saveSignInWay(storage: StorageLike, way: SignInWay): void {
  try {
    storage.setItem(SIGN_IN_WAY_KEY, way)
  } catch {
    // Blocked storage: the choice just isn't remembered.
  }
}
