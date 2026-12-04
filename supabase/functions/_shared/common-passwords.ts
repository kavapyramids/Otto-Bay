/**
 * Passwords too common to choose (lower case; passwordProblem compares the lower-cased password). Only entries of
 * PASSWORD_MIN (10) or more characters matter: shorter ones are refused by the length rule already.
 *
 * Starter list, not yet the full public one (review fix B1). The plan is the 10,000-entry "10k-most-common" list from
 * SecLists (Daniel Miessler and contributors, MIT licence, Passwords/Common-Credentials), cut to its entries of 10 or
 * more characters and added here with this note kept. Fetching it needs Karlos's OK (docs/handoffs/phase-27.md section
 * 23), so until then this holds well-known common passwords of that length plus the app's own names and the demo
 * password.
 */
export const COMMON_PASSWORDS: readonly string[] = [
  // Well-known common passwords of 10 or more characters.
  'password12', 'password123', 'password1234', 'password12345', 'password!1', 'passw0rd123', 'p@ssw0rd123', 'p@ssword123',
  'qwertyuiop', 'qwertyuiop1', 'qwerty1234', 'qwerty12345', 'qwerty123456', 'asdfghjkl1', 'zxcvbnm123', 'qazwsxedc123',
  '1q2w3e4r5t', '1qaz2wsx3edc', 'abc1234567', 'abcd123456', 'abcdefg123', 'abcdefghij', 'administrator',
  'administrator1', 'admin12345', 'iloveyou12', 'iloveyou123', 'iloveyou1234', 'welcome123', 'welcome1234', 'letmein123',
  'letmein1234', 'changeme123', 'trustno123', 'whatever123', 'football123', 'baseball123', 'basketball', 'superman123',
  'starwars123', 'princess123', 'sunshine123', 'monkey1234', 'dragon1234', 'master1234', 'shadow1234', 'michael123',
  'jennifer123', 'liverpool1', 'manchester', 'chelsea123', 'arsenal123',
  // Season or word and year, a common pattern.
  'password2025', 'password2026', 'password2027', 'welcome2025', 'welcome2026', 'welcome2027', 'summer2025',
  'summer2026', 'summer2027', 'winter2025', 'winter2026', 'winter2027', 'spring2025', 'spring2026', 'autumn2025',
  'autumn2026', 'newzealand', 'newzealand1',
  // The app's own names and the demo password (src/data/seed.ts DEMO_PASSWORD).
  'ottobay123', 'ottobay1234', 'ottobay2026', 'ottobay2027', 'groomer123', 'groomersbay', 'groomersbay1', 'carwash123',
  'demo-password', 'demopassword',
]
