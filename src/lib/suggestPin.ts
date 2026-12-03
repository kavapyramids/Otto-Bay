import { isWeakPin } from '../../supabase/functions/_shared/guard.ts'
import { newPin } from '../../supabase/functions/manage-staff/logic.ts'

/** A random PIN from the browser's secure random numbers that the weak-PIN rule takes (about 1 in 100 is redrawn). */
export function suggestPin(make: () => string = () => newPin()): string {
  for (;;) {
    const pin = make()
    if (!isWeakPin(pin)) return pin
  }
}
