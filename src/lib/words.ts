/** What people see for any error that isn't one of the deliberate ones below. The detail stays out of the screen. */
export const SOMETHING_WENT_WRONG = 'Something went wrong. Try again.'

/**
 * The refusals the database functions and Edge Functions raise on purpose (their `raise exception` texts), which are
 * written for people. Anything else from the server (a constraint name, a table, a network error) is not shown.
 * "." stands in for an apostrophe. Add a line here when a migration adds a new deliberate refusal.
 */
const KNOWN_SERVER_WORDS: RegExp[] = [
  /has a job in progress\. Try again once it/,
  /is busy: choose "Add to queue"/,
  /^The groomer is busy: /,
  /^A name needs 1 to 30 characters\.$/,
  /^A note can be up to \d+ characters\.$/,
  /^A parked car needs both a yard and a slot\.$/,
  /^Give the yard a name\.$/,
  /^Groomers Bay has been updated\. Refresh the page and try again\.$/,
  /^Move .+ out of bay .+ first\.$/,
  /^No slot .+ in yard .+\.$/,
  /^Only (a general manager|a job in progress|a queued task|an active login|the task in progress|your job in progress)\b/,
  /^Photos go on a finished job\.$/,
  /^Pick a groomer who/,
  /^Rego already exists$/,
  /^Slot .+ (is taken by|was just taken)/,
  /^Someone (else already has that email|just changed this job)/,
  /^That (doesn.t look like|job isn.t in your queue|job is for|job just changed|layout is not valid|login is taken|login isn.t ready|photo is not valid)/,
  /^There (can only be one active groomer|must always be at least one)/,
  /^This (login is turned off|task is already over)/,
  /^Two (bays have the same code|sections use the same letter)/,
  /^Unknown (car|choice|staff member|task|yard)\b/,
  /^Up to 3 photos a job\.$/,
  /^You (already have a job in progress|are not allowed to do that|are not signed in as a staff member|can.t turn off your own login)/,
  /^Someone else took it/,
  /.s already on it\.$/,
  /^Still saving the last change\.$/,
  /^Saved, but the screen didn.t refresh\./,
]

/** A message from the server, or the plain fallback when it isn't one of the deliberate refusals. */
export const serverWords = (message: string): string => (KNOWN_SERVER_WORDS.some((r) => r.test(message)) ? message : SOMETHING_WENT_WRONG)

/** The words of whatever was thrown, for showing to people. Errors we make ourselves carry their own words. */
export const words = (e: unknown): string => (e instanceof Error && !(e instanceof TypeError) ? e.message : SOMETHING_WENT_WRONG)
