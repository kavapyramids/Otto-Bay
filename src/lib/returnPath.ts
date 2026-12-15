/**
 * Where to go after signing in: the address the person first asked for, but only if it is a path inside this app.
 * It must start with one `/` (not `//` or `/\`, which a browser reads as another host), hold no spaces or control
 * characters (raw or percent-encoded), have no `.` or `..` segments, and not be the start page or an old Forgot PIN link
 * (compared after decoding, ignoring case and trailing slashes, so `/%72eset-pin` and `/Reset-Pin` are no way round it).
 * Anything else gives null, and the normal home is used.
 */
export function safeReturnPath(from: unknown): string | null {
  if (typeof from !== 'string' || !from.startsWith('/') || from.startsWith('//') || from.startsWith('/\\')) return null
  let decoded: string
  try {
    decoded = decodeURIComponent(from)
  } catch {
    return null
  }
  // Spaces and control characters (a newline, a tab) have no place in an address.
  if (/[\s\p{Cc}]/u.test(from) || /[\s\p{Cc}]/u.test(decoded)) return null
  const rawPath = from.split(/[?#]/)[0]
  if (rawPath.split('/').some((part) => part === '.' || part === '..' || /^%2e(%2e)?$/i.test(part))) return null
  const path = decoded.split(/[?#]/)[0].toLowerCase().replace(/\/+$/, '') || '/'
  return path === '/' || path === '/reset-pin' || path === '/setup' ? null : from
}
