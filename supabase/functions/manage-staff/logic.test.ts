import { describe, expect, it } from 'vitest'
import { NEW_PIN_SHAPE, PIN_TAKEN, TOO_MANY_TRIES, WEAK_PIN } from '../_shared/guard.ts'
import { PASSWORD_WORDS } from '../_shared/password.ts'
import {
  ADD_NEEDS_EMAIL,
  addedNoEmail,
  addRefusal,
  ADMIN_LOCKED,
  canManageStaff,
  freeLogin,
  newPin,
  NOT_ALLOWED,
  NOT_AN_EMAIL,
  MECHANIC_IN_SERVICE,
  OWN_DEPARTMENT_ONLY,
  SERVICE_IS_MECHANICS,
  passwordReplyWords,
  PIN_LIMIT,
  readRequest,
  refusalWords,
  RESET_CHANGED,
  targetRefusal,
  tokenSessionId,
  uniquePin,
  WRONG_OLD_PIN,
  WRONG_PASSWORD,
} from './logic.ts'

describe('the admin login (Phase 13)', () => {
  it('is never a role anyone can give', () => {
    expect(readRequest({ action: 'add', name: 'Karlos', role: 'admin' })).toBe('Pick a role.')
  })

  it('lets Tracy, RJ, an admin and a department manager use Add, and nobody else', () => {
    for (const role of ['manager', 'gm', 'admin', 'team_manager']) expect(canManageStaff(role)).toBe(true)
    for (const role of ['groomer', 'sales', undefined]) expect(canManageStaff(role)).toBe(false)
  })

  it('refuses any change whose target is an admin, whoever asks', () => {
    expect(targetRefusal('admin')).toBe(ADMIN_LOCKED)
    expect(ADMIN_LOCKED).toBe('This login is managed by KP Enterprise.')
    for (const role of ['groomer', 'sales', 'manager', 'gm', undefined]) expect(targetRefusal(role)).toBeNull()
  })
})

describe('refusalWords', () => {
  it("passes on the database's own refusals: a plain raise (P0001) and its three deliberate 42501s", () => {
    for (const message of ['Only a general manager can change or appoint managers.', "You can't turn off your own login.", 'Unknown staff member.'])
      expect(refusalWords({ code: 'P0001', message })).toBe(message)
    for (const message of ['You are not signed in as a staff member.', 'You are not allowed to do that.', 'This login is turned off. Ask Tracy or RJ.'])
      expect(refusalWords({ code: '42501', message })).toBe(message)
  })

  it("passes on the database's admin refusal (42501), so the screen says why", () => {
    expect(refusalWords({ code: '42501', message: ADMIN_LOCKED })).toBe(ADMIN_LOCKED)
  })

  it('keeps anything else back: Postgres permission errors, constraints, bugs and missing codes', () => {
    expect(refusalWords({ code: '42501', message: 'permission denied for function add_staff' })).toBeNull()
    expect(refusalWords({ code: '23505', message: 'duplicate key value violates unique constraint "staff_login_key"' })).toBeNull()
    expect(refusalWords({ code: '22023', message: 'pin_change_check needs the address hash.' })).toBeNull()
    expect(refusalWords({ code: 'PGRST202', message: 'Could not find the function' })).toBeNull()
    expect(refusalWords({ message: 'fetch failed' })).toBeNull()
  })
})

describe('freeLogin', () => {
  it('is the first name in lowercase letters and digits', () => {
    expect(freeLogin('Rosie', new Set())).toBe('rosie')
    expect(freeLogin('  Tāne Smith ', new Set())).toBe('tane')
    expect(freeLogin("D'Arcy-Lee", new Set())).toBe('darcylee')
    expect(freeLogin('Zoë', new Set())).toBe('zoe')
  })

  it('adds 2, 3 and so on when the login is taken', () => {
    expect(freeLogin('Rosie', new Set(['rosie']))).toBe('rosie2')
    expect(freeLogin('Rosie', new Set(['rosie', 'rosie2']))).toBe('rosie3')
  })

  it('starts with a letter and keeps to 24 characters, number included', () => {
    expect(freeLogin('7Kiz', new Set())).toBe('kiz')
    const long = 'a'.repeat(30)
    expect(freeLogin(long, new Set())).toBe('a'.repeat(24))
    expect(freeLogin(long, new Set(['a'.repeat(24)]))).toBe(`${'a'.repeat(23)}2`)
  })

  it('falls back to staff and a number when the name has no usable letters', () => {
    expect(freeLogin('李', new Set())).toBe('staff1')
    expect(freeLogin('123', new Set(['staff1']))).toBe('staff2')
  })

  it('always matches the database login format', () => {
    for (const name of ['Rosie', 'Tāne', '李', '9', 'x'.repeat(40)]) expect(freeLogin(name, new Set())).toMatch(/^[a-z][a-z0-9]{0,23}$/)
  })
})

describe('newPin', () => {
  it('is 8 digits, padded with zeros', () => {
    expect(newPin((b) => b.fill(42))).toBe('00000042')
    expect(newPin()).toMatch(/^\d{8}$/)
  })

  it('throws away values past the last whole hundred million, so every PIN is equally likely', () => {
    expect(PIN_LIMIT).toBe(4_200_000_000)
    const values = [PIN_LIMIT, 2 ** 32 - 1, 1_234_567_890]
    expect(newPin((b) => b.fill(values.shift()!))).toBe('34567890')
    expect(values).toEqual([])
  })
})

describe('uniquePin', () => {
  it('keeps making PINs until one is nobody else\'s', async () => {
    const made = ['11111111', '22222222', '33333333']
    const asked: string[] = []
    const pin = await uniquePin(
      async (p) => {
        asked.push(p)
        return p !== '33333333'
      },
      () => made.shift()!,
    )
    expect(pin).toBe('33333333')
    expect(asked).toEqual(['11111111', '22222222', '33333333'])
  })

  it('gives up rather than hand out a PIN someone already has', async () => {
    let tries = 0
    await expect(uniquePin(async () => (tries++, true))).rejects.toThrow('Could not find a free PIN.')
    expect(tries).toBe(10)
  })
})

describe('readRequest', () => {
  it('reads the actions', () => {
    expect(readRequest({ action: 'add', name: ' Ana ', role: 'sales', email: 'ana@example.com' })).toEqual({
      action: 'add',
      name: 'Ana',
      role: 'sales',
      email: 'ana@example.com',
      team: null,
    })
    const id = '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f'
    expect(readRequest({ action: 'set_active', staffId: id, active: false })).toEqual({ action: 'set_active', staffId: id, active: false })
    expect(readRequest({ action: 'clear_pin', staffId: id })).toEqual({ action: 'clear_pin', staffId: id })
    expect(readRequest({ action: 'unlock_sign_in', staffId: id })).toEqual({ action: 'unlock_sign_in', staffId: id })
    expect(readRequest({ action: 'make_temp_password', staffId: id })).toEqual({ action: 'make_temp_password', staffId: id, kind: 'new' })
  })

  it('reads Make temporary password: new or replace (over a live one), said outright, never guessed', () => {
    const id = '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f'
    for (const kind of ['new', 'replace'] as const)
      expect(readRequest({ action: 'make_temp_password', staffId: id, kind })).toEqual({ action: 'make_temp_password', staffId: id, kind })
    // An app from before Phase 34 asking for the old Reset password is told to reload.
    expect(readRequest({ action: 'make_temp_password', staffId: id, kind: 'reset' })).toBe(RESET_CHANGED)
    expect(readRequest({ action: 'make_temp_password', staffId: id, reset: true })).toBe(RESET_CHANGED)
    expect(readRequest({ action: 'make_temp_password', staffId: id, reset: false })).toEqual({ action: 'make_temp_password', staffId: id, kind: 'new' })
    for (const bad of [{ kind: 'Reset' }, { kind: 'again' }, { kind: 1 }, { reset: 'yes' }, { reset: 1 }])
      expect(readRequest({ action: 'make_temp_password', staffId: id, ...bad })).toBe("That request didn't make sense.")
  })

  it('reads Reset password (Phase 34): only the person, never a password', () => {
    const id = '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f'
    expect(readRequest({ action: 'remove_password', staffId: id, password: 'x' })).toEqual({ action: 'remove_password', staffId: id })
    expect(readRequest({ action: 'remove_password', staffId: 'nope' })).toBe('Unknown staff member.')
  })

  it('reads own work email change (Phase 34): the new address clean, the password as typed, the code its 8 numbers', () => {
    expect(readRequest({ action: 'email_change_send', newEmail: ' Rosie@Yard.Test ', password: 'harbour lights 7', captchaToken: 't', staffId: 'x' })).toEqual({
      action: 'email_change_send',
      newEmail: 'rosie@yard.test',
      password: 'harbour lights 7',
      captchaToken: 't',
    })
    expect(readRequest({ action: 'email_change_send', newEmail: 'rosie', password: 'p' })).toBe(NOT_AN_EMAIL)
    expect(readRequest({ action: 'email_change_send', newEmail: 'r@yard.test', password: '' })).toBe(WRONG_PASSWORD)
    expect(readRequest({ action: 'email_change_confirm', code: '01234567', staffId: 'x' })).toEqual({ action: 'email_change_confirm', code: '01234567' })
    for (const bad of ['1234567', '123456789', '1234567a', 12345678, undefined])
      expect(readRequest({ action: 'email_change_confirm', code: bad })).toBe("That code didn't work. Check it, or ask for a new one.")
  })

  it('reads Remove my PIN: the password exactly as typed; whose PIN comes from the token, never the body', () => {
    const id = '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f'
    expect(readRequest({ action: 'remove_my_pin', password: 'harbour lights 7', captchaToken: 't', staffId: id })).toEqual({
      action: 'remove_my_pin',
      password: 'harbour lights 7',
      captchaToken: 't',
    })
    expect(readRequest({ action: 'remove_my_pin', password: 'harbour lights 7' })).toMatchObject({ captchaToken: null })
    for (const bad of ['', 42, undefined, 'x'.repeat(65)]) expect(readRequest({ action: 'remove_my_pin', password: bad })).toBe(WRONG_PASSWORD)
  })

  it('reads a Change PIN: both PINs are 8 numbers, and the new one is not weak', () => {
    expect(readRequest({ action: 'change_pin', oldPin: '58203917', newPin: '48213906', captchaToken: 't' })).toEqual({
      action: 'change_pin',
      oldPin: '58203917',
      newPin: '48213906',
      captchaToken: 't',
    })
    expect(readRequest({ action: 'change_pin', oldPin: '58203917', newPin: '48213906' })).toMatchObject({ captchaToken: null })
    expect(readRequest({ action: 'change_pin', oldPin: '123456', newPin: '48213906' })).toBe(WRONG_OLD_PIN)
    expect(readRequest({ action: 'change_pin', oldPin: '12345', newPin: '48213906' })).toBe(WRONG_OLD_PIN)
    for (const weak of ['12345678', '25121999', '77777777']) expect(readRequest({ action: 'change_pin', oldPin: '58203917', newPin: weak })).toBe(WEAK_PIN)
    expect(readRequest({ action: 'change_pin', oldPin: '12345678', newPin: '123456' })).toBe(NEW_PIN_SHAPE)
    expect(NEW_PIN_SHAPE).toBe('A PIN is 8 numbers.')
    expect(PIN_TAKEN).toBe('Choose a different PIN.')
  })

  it('refuses anything else in plain words', () => {
    expect(readRequest(null)).toBe("That request didn't make sense.")
    expect(readRequest({ action: 'delete' })).toBe("That request didn't make sense.")
    expect(readRequest({ action: 'add', name: '', role: 'sales' })).toBe('A name needs 1 to 30 characters.')
    expect(readRequest({ action: 'add', name: 'Ana', role: 'boss' })).toBe('Pick a role.')
    expect(readRequest({ action: 'clear_pin', staffId: 'rosie' })).toBe('Unknown staff member.')
    expect(readRequest({ action: 'unlock_sign_in', staffId: 'rosie' })).toBe('Unknown staff member.')
    expect(readRequest({ action: 'make_temp_password' })).toBe('Unknown staff member.')
    // The old action, which handed a manager a PIN the server made, is gone.
    expect(readRequest({ action: 'reset_pin', staffId: '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f' })).toBe("That request didn't make sense.")
    expect(readRequest({ action: 'set_active', staffId: '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f', active: 'no' })).toBe("That request didn't make sense.")
  })
})

describe('readRequest (Phase 27: passwords)', () => {
  const id = '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f'

  it('add takes an optional team and the team manager role (Phase 34)', () => {
    const add = { action: 'add', name: 'Mia', email: 'mia@example.com' }
    expect(readRequest({ ...add, role: 'team_manager', team: 'used_cars' })).toEqual({ ...add, role: 'team_manager', team: 'used_cars' })
    for (const team of ['new_cars', 'used_cars', 'service']) expect(readRequest({ ...add, role: 'sales', team })).toMatchObject({ team })
    for (const none of [undefined, null]) expect(readRequest({ ...add, role: 'sales', team: none })).toMatchObject({ team: null })
    // Groomers' team is filled in by the database, and nothing else is a team.
    for (const bad of ['groomers', 'boss', 7, '']) expect(readRequest({ ...add, role: 'sales', team: bad })).toBe('Pick a team.')
  })

  it('add needs a work email, stored trimmed and in lower case (as readWorkEmail)', () => {
    expect(readRequest({ action: 'add', name: 'Ana', role: 'sales', email: ' Ana.K@Example.COM ' })).toMatchObject({ email: 'ana.k@example.com' })
    for (const missing of [undefined, null, '', '   ']) expect(readRequest({ action: 'add', name: 'Ana', role: 'sales', email: missing })).toBe(ADD_NEEDS_EMAIL)
    for (const bad of ['ana', 'ana@', 42]) expect(readRequest({ action: 'add', name: 'Ana', role: 'sales', email: bad })).toBe(NOT_AN_EMAIL)
    expect(NOT_AN_EMAIL).toBe("That doesn't look like an email address.")
  })

  it('setup codes are gone (Phase 34 removed them from the database too): the old action makes no sense', () => {
    expect(readRequest({ action: 'setup_code', staffId: id })).toBe("That request didn't make sense.")
  })

  it('reads Change password: the current one exactly as typed, the new one by the password rules', () => {
    expect(readRequest({ action: 'change_password', oldPassword: ' old one ', newPassword: 'harbour lights 7', captchaToken: 't' })).toEqual({
      action: 'change_password',
      oldPassword: ' old one ',
      newPassword: 'harbour lights 7',
      captchaToken: 't',
    })
    for (const bad of ['', 42, undefined, 'x'.repeat(65)]) expect(readRequest({ action: 'change_password', oldPassword: bad, newPassword: 'harbour lights 7' })).toBe(WRONG_PASSWORD)
    expect(readRequest({ action: 'change_password', oldPassword: 'x', newPassword: 'short' })).toBe(PASSWORD_WORDS.short)
    expect(readRequest({ action: 'change_password', oldPassword: 'x', newPassword: 'feijoa1234' })).toBe(PASSWORD_WORDS.temp)
    expect(readRequest({ action: 'change_password', oldPassword: 'x', newPassword: '1234567890' })).toBe(PASSWORD_WORDS.digits)
  })

  it('never takes whose password or which session from the body: those come from the caller\'s own token', () => {
    const out = readRequest({ action: 'change_password', oldPassword: 'x', newPassword: 'harbour lights 7', staffId: id, session: id, p_staff: id })
    expect(out).toEqual({ action: 'change_password', oldPassword: 'x', newPassword: 'harbour lights 7', captchaToken: null })
    const pin = readRequest({ action: 'change_pin', password: 'x', newPin: '48213906', staffId: id, p_session: id })
    expect(pin).toEqual({ action: 'change_pin', password: 'x', newPin: '48213906', captchaToken: null })
  })

  it('reads Set or change PIN with the password; the admin keeps the old-PIN form', () => {
    expect(readRequest({ action: 'change_pin', password: 'harbour lights 7', newPin: '48213906', captchaToken: 't' })).toEqual({
      action: 'change_pin',
      password: 'harbour lights 7',
      newPin: '48213906',
      captchaToken: 't',
    })
    expect(readRequest({ action: 'change_pin', password: '', newPin: '48213906' })).toBe(WRONG_PASSWORD)
    expect(readRequest({ action: 'change_pin', password: 'x', newPin: '12345678' })).toBe(WEAK_PIN)
    expect(readRequest({ action: 'change_pin', password: 'x', newPin: '123' })).toBe(NEW_PIN_SHAPE)
    expect(readRequest({ action: 'change_pin', oldPin: '58203917', newPin: '48213906' })).toMatchObject({ oldPin: '58203917' })
  })
})

describe('passwordReplyWords (password_change and password_pin_check)', () => {
  it('has words for each outcome; anything unexpected reads as wrong', () => {
    expect(passwordReplyWords('wrong')).toBe(WRONG_PASSWORD)
    expect(passwordReplyWords('taken')).toBe(PIN_TAKEN)
    expect(passwordReplyWords('too_many')).toBe(TOO_MANY_TRIES)
    expect(passwordReplyWords('???')).toBe(WRONG_PASSWORD)
    expect(WRONG_PASSWORD).toBe("Your password now didn't match. Try again.")
  })
})

describe('tokenSessionId (the session of the caller\'s own token)', () => {
  const jwt = (payload: unknown) => `h.${btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.s`
  const sid = '0b6f2c1d-3e4a-4b5c-8d6e-7f8091a2b3c4'

  it('reads session_id from the token Supabase Auth issued (getUser has checked it)', () => {
    expect(tokenSessionId(jwt({ sub: 'x', session_id: sid }))).toBe(sid)
  })

  it('is null when there is none or it is not a uuid, so every session ends rather than the wrong one staying', () => {
    expect(tokenSessionId(jwt({ sub: 'x' }))).toBeNull()
    expect(tokenSessionId(jwt({ session_id: 'nope' }))).toBeNull()
    expect(tokenSessionId('not-a-token')).toBeNull()
    expect(tokenSessionId('a.%%%.b')).toBeNull()
  })
})

describe('addedNoEmail', () => {
  it('says the person is added and how to add the email, with the database\'s words', () => {
    expect(addedNoEmail('Someone else already has that email.')).toBe(
      "They're added, but their work email wasn't saved: Someone else already has that email. Add it on their row.",
    )
  })
})

describe('Add by a department manager (Phase 36): refused here before any Auth login is made', () => {
  const tia = { role: 'team_manager', active: true, team: 'service' }
  const mia = { role: 'team_manager', active: true, team: 'used_cars' }

  it('adds the roles their department holds: a mechanic into Service, a groomer or sales person into Used cars (owner, 16 Dec 2026)', () => {
    expect(addRefusal(tia, 'mechanic', 'service')).toBeNull()
    expect(addRefusal(tia, 'mechanic', null)).toBeNull()
    expect(addRefusal(mia, 'groomer', 'used_cars')).toBeNull()
    expect(addRefusal(mia, 'sales', 'used_cars')).toBeNull()
  })

  it('never a groomer or sales person into Service, nor a mechanic anywhere else, with the database\'s words', () => {
    expect(addRefusal(tia, 'groomer', 'service')).toBe(SERVICE_IS_MECHANICS)
    expect(addRefusal(tia, 'sales', 'service')).toBe(SERVICE_IS_MECHANICS)
    expect(addRefusal(mia, 'mechanic', null)).toBe(OWN_DEPARTMENT_ONLY)
    expect(addRefusal(mia, 'mechanic', 'used_cars')).toBe(MECHANIC_IN_SERVICE)
    expect(addRefusal({ role: 'gm', active: true, team: null }, 'groomer', 'service')).toBe(SERVICE_IS_MECHANICS)
    expect(addRefusal({ role: 'gm', active: true, team: null }, 'mechanic', 'new_cars')).toBe(MECHANIC_IN_SERVICE)
    expect(SERVICE_IS_MECHANICS).toBe('The Service department is for mechanics and its department manager.')
    expect(MECHANIC_IN_SERVICE).toBe('A mechanic is always in the Service department.')
  })

  it('never into another department or none, with the database\'s words', () => {
    expect(addRefusal(mia, 'groomer', 'new_cars')).toBe(OWN_DEPARTMENT_ONLY)
    expect(addRefusal(mia, 'sales', null)).toBe(OWN_DEPARTMENT_ONLY)
    expect(OWN_DEPARTMENT_ONLY).toBe('You can only add people to your own department.')
  })

  it('never a manager of any kind', () => {
    for (const role of ['team_manager', 'manager', 'gm'] as const) expect(addRefusal(tia, role, 'service')).toBe(NOT_ALLOWED)
  })

  it('refuses a turned-off caller, an unknown one and anyone below a manager', () => {
    expect(addRefusal({ ...tia, active: false }, 'groomer', 'service')).toBe(NOT_ALLOWED)
    expect(addRefusal(undefined, 'mechanic', 'service')).toBe(NOT_ALLOWED)
    for (const role of ['groomer', 'sales', 'mechanic']) expect(addRefusal({ role, active: true, team: 'service' }, 'mechanic', 'service')).toBe(NOT_ALLOWED)
  })

  it('leaves Tracy, RJ and the admin to the database, as before (any role, any department)', () => {
    for (const role of ['manager', 'gm', 'admin']) expect(addRefusal({ role, active: true, team: null }, 'team_manager', 'used_cars')).toBeNull()
  })
})
