import { describe, expect, it } from 'vitest'
import { NEW_PIN_SHAPE, PIN_TAKEN, WEAK_PIN } from '../_shared/guard.ts'
import { ADDED_NO_CODE, ADMIN_LOCKED, canManageStaff, firstCode, freeLogin, newPin, PIN_LIMIT, readRequest, refusalWords, targetRefusal, uniquePin, WRONG_OLD_PIN } from './logic.ts'

describe('the admin login (Phase 13)', () => {
  it('is never a role anyone can give', () => {
    expect(readRequest({ action: 'add', name: 'Karlos', role: 'admin' })).toBe('Pick a role.')
  })

  it('lets Tracy, RJ and an admin manage staff, and nobody else', () => {
    for (const role of ['manager', 'gm', 'admin']) expect(canManageStaff(role)).toBe(true)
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
    expect(readRequest({ action: 'add', name: ' Ana ', role: 'sales' })).toEqual({ action: 'add', name: 'Ana', role: 'sales' })
    const id = '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f'
    expect(readRequest({ action: 'setup_code', staffId: id })).toEqual({ action: 'setup_code', staffId: id })
    expect(readRequest({ action: 'set_active', staffId: id, active: false })).toEqual({ action: 'set_active', staffId: id, active: false })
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
    expect(readRequest({ action: 'setup_code', staffId: 'rosie' })).toBe('Unknown staff member.')
    // The old action, which handed a manager a PIN the server made, is gone.
    expect(readRequest({ action: 'reset_pin', staffId: '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f' })).toBe("That request didn't make sense.")
    expect(readRequest({ action: 'set_active', staffId: '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f', active: 'no' })).toBe("That request didn't make sense.")
  })
})

describe('firstCode (add, then the first setup code)', () => {
  it('hands back the code when it comes through', async () => {
    const logged: string[] = []
    expect(await firstCode(async () => ({ code: 'ABCD-EFGH' }), (why) => logged.push(why))).toEqual({ code: 'ABCD-EFGH' })
    expect(logged).toEqual([])
  })

  it('says the person was added when the code fails, and logs why without the code', async () => {
    const logged: string[] = []
    const out = await firstCode(async () => { throw new Error('issue_setup_code (57014)') }, (why) => logged.push(why))
    expect(out).toEqual({ added: true })
    expect(logged).toEqual(['issue_setup_code (57014)'])
    expect(ADDED_NO_CODE).toMatch(/added/)
    expect(ADDED_NO_CODE).toMatch(/Setup code/)
  })
})
