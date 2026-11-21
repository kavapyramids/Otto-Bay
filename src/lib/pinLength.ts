/**
 * The app's PIN lengths. The rule itself lives with the Edge Functions (pin-sign-in/logic.ts), so the sign-in screen,
 * Change PIN, newPinProblem and the server can never disagree.
 */
export { PIN_LENGTH, SIGN_IN_PIN_MIN } from '../../supabase/functions/pin-sign-in/logic.ts'
