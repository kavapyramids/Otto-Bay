/** What people see for any error that isn't one of the deliberate ones. The detail stays out of the screen. */
export const SOMETHING_WENT_WRONG = 'Something went wrong. Try again.'

/** Shown when the request never got an answer (offline, timed out), so the person knows to check their connection. */
export const COULDNT_REACH = "Couldn't reach Groomers Bay. Check your connection and try again."

type Failure = { name?: string; message?: string; code?: string; status?: number }

/** By type: fetch's TypeError, supabase-js's FunctionsFetchError, or a storage error with no HTTP status. */
const isNetworkError = ({ name, status }: Failure, e: unknown): boolean => e instanceof TypeError || name === 'FunctionsFetchError' || (name === 'StorageUnknownError' && !status)

/** A database or storage error object (not an Error) whose text is a fetch failure and which has no SQLSTATE code. */
const FETCH_FAILURE = /failed to fetch|fetch failed|load failed|networkerror|network request failed|timed? ?out|aborted/i

/**
 * The words to show for a database error. Our functions raise deliberate refusals with a written message under
 * SQLSTATE P0001 (plain `raise exception`), 22023 or 42501 ("You are not allowed to do that."). A request that got no
 * answer says to check the connection. Anything else (a constraint, a missing table, "permission denied for function x",
 * a storage error) is not shown.
 */
export function dbErrorWords(error: { code?: string; message: string; name?: string; status?: number }): string {
  const { code, message } = error
  if (code === 'P0001' || code === '22023') return message
  if (code === '42501' && !message.startsWith('permission denied')) return message
  return isNetworkError(error, error) || (!code && FETCH_FAILURE.test(message)) ? COULDNT_REACH : SOMETHING_WENT_WRONG
}

/** The words of whatever was thrown, for showing to people. Errors we make ourselves carry their own words. */
export const words = (e: unknown): string => (!(e instanceof Error) ? SOMETHING_WENT_WRONG : isNetworkError(e, e) ? COULDNT_REACH : e.message)
