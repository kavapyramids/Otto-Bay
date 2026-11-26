// The pure parts of create-admin.mjs: `node --test scripts/create-admin.test.mjs`. Touches no database.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { argsProblem, nameFor, pinProblem, projectFor } from './create-admin.mjs'

const pepper = 'p'.repeat(40)
const digest = createHash('sha256').update(pepper).digest('hex')
const env = { VITE_SUPABASE_URL: 'https://abcdefgh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k', PIN_PEPPER: pepper }
const argv = (...more) => ['node', 'create-admin.mjs', '--project', 'abcdefgh', '--login', 'karlos', '--pepper-sha256', digest, ...more]

test('names the project from the URL, local for the local stack', () => {
  assert.equal(projectFor('https://abcdefgh.supabase.co'), 'abcdefgh')
  assert.equal(projectFor('http://127.0.0.1:54321'), 'local')
  assert.equal(projectFor('http://localhost:54321'), 'local')
})

test('takes good arguments', () => {
  assert.equal(argsProblem(argv(), env), null)
  assert.equal(argsProblem(argv().map((a) => (a === digest ? digest.toUpperCase() : a)), env), null)
})

test('refuses the wrong project, a missing or wrong pepper, a bad digest and a bad login', () => {
  assert.match(argsProblem(argv(), { ...env, SUPABASE_SERVICE_ROLE_KEY: undefined }), /Missing/)
  assert.match(argsProblem(['node', 'x', '--project', 'local', '--login', 'karlos', '--pepper-sha256', digest], env), /--project abcdefgh/)
  assert.match(argsProblem(argv(), { ...env, PIN_PEPPER: undefined }), /PIN_PEPPER/)
  assert.match(argsProblem(argv(), { ...env, PIN_PEPPER: 'q'.repeat(40) }), /doesn't match/)
  assert.match(argsProblem(['node', 'x', '--project', 'abcdefgh', '--login', 'karlos', '--pepper-sha256', 'abc'], env), /--pepper-sha256/)
  for (const login of [undefined, 'Karlos', '9karlos', 'a'.repeat(25), 'kar los']) {
    const args = ['node', 'x', '--project', 'abcdefgh', '--pepper-sha256', digest, ...(login === undefined ? [] : ['--login', login])]
    assert.match(argsProblem(args, env), /--login/)
  }
})

test('a PIN is exactly 8 numbers, typed the same twice, and the words never repeat it', () => {
  assert.equal(pinProblem('12345678', '12345678'), null)
  for (const bad of ['1234567', '123456789', '1234567a', '', ' 12345678']) assert.equal(pinProblem(bad, bad), 'A PIN is 8 numbers.')
  const words = pinProblem('12345678', '12345679')
  assert.match(words, /didn't match/)
  assert.ok(!words.includes('1234567'))
})

test('names the login with a capital', () => {
  assert.equal(nameFor('karlos'), 'Karlos')
})
