/**
 * The app's PIN lengths. The rule itself lives with the Edge Functions (_shared/guard.ts), so the sign-in screen,
 * Change PIN, newPinProblem and the server can never disagree.
 */
export { PIN_LENGTH, SIGN_IN_PIN_MIN } from '../../supabase/functions/_shared/guard.ts'
