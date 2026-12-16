import { describe, expect, it } from 'vitest'
import { YARDS } from '../data/seed.ts'
import { makeTask } from './fixtures.ts'
import { soldChange, afterFinishStatusBefore, hasOpenJob, renameClashProblem, statusBeforeOnSend, checkJobCar, cleanJobFields, jobKind, moveTargets, statusOnCancel, statusOnFinish, statusOnSend, sendEffect, moveStops, jobLines } from './jobs.ts'
import type { Car, Task } from './types.ts'

const car = (over: Partial<Car> = {}): Car => ({ rego: 'KPZ482', make: 'Toyota Corolla', colour: 'Red', yardId: 'moorhouse', slot: 'M1-2', status: 'ready', ...over })
const open = (over: Partial<Task>) => makeTask({ id: 'o1', rego: 'KPZ482', status: 'queued', ...over })

describe('job kinds (Phase 36)', () => {
  it('calls Groom car "Groom" in words, the rest by their type', () => {
    expect(jobKind('Groom car')).toBe('Groom')
    expect(jobKind('Fill tank')).toBe('Fill tank')
    expect(jobKind('Move car')).toBe('Move car')
  })
})

describe('cleanJobFields: the fields for each type, with the database words', () => {
  const clean = (type: Task['type'], fields: Parameters<typeof cleanJobFields>[2] = {}, rego: string | null = 'KPZ482') => cleanJobFields(type, rego, fields, YARDS)
  const service = (details: string) => clean('Service', { details })

  it('Service jobs are the mechanics\', Groom jobs the groomers\', the rest either side (owner, 16 Dec 2026)', () => {
    expect(clean('Other').team).toBe('groomers')
    expect(clean('Other', { team: 'service' }).team).toBe('service')
    expect(service('Oil').team).toBe('service')
    expect(() => clean('Service', { team: 'groomers', details: 'Oil' })).toThrow('Service jobs are for the mechanics.')
    expect(() => clean('Groom car', { team: 'service' })).toThrow('Groom jobs are for the groomers.')
    expect(() => clean('Other', { team: 'sales' })).toThrow('Pick the groomers or the mechanics.')
  })

  it('needs Half or Full for Fill tank, allows it on Groom, and drops it elsewhere', () => {
    expect(() => clean('Fill tank')).toThrow('Pick Half or Full.')
    expect(() => clean('Groom car', { fuel: 'lots' as 'full' })).toThrow('Pick Half or Full.')
    expect(clean('Fill tank', { fuel: 'half' }).fuel).toBe('half')
    expect(clean('Groom car', { fuel: 'full' }).fuel).toBe('full')
    expect(clean('Groom car').fuel).toBeNull()
    expect(clean('Other', { fuel: 'full' }).fuel).toBeNull()
  })

  it('a Service job needs its Job details, trimmed, up to 200; any job may have them', () => {
    expect(() => service('  ')).toThrow('Say what needs doing in Job details.')
    expect(() => service('x'.repeat(201))).toThrow('Job details can be up to 200 characters.')
    expect(service(' Brake pads ').details).toBe('Brake pads')
    expect(clean('Groom car').details).toBe('')
    expect(clean('Other', { details: ' Ring Rosie ' }).details).toBe('Ring Rosie')
  })

  it('takes text-direction controls out of what people type (review L-C)', () => {
    expect(service('Oil\u202Eliof\u2066').details).toBe('Oilliof')
    expect(clean('Move car', { moveToPlace: 'the \u202Bpanel shop' }).moveToPlace).toBe('the panel shop')
    expect(() => service('\u2067\u2069')).toThrow('Say what needs doing in Job details.')
  })

  it('Move car: a car, then exactly one of a yard or another place', () => {
    expect(() => clean('Move car', { moveToYard: 'moorhouse' }, null)).toThrow('Pick a car on the Cars list.')
    expect(() => clean('Move car')).toThrow('Pick a yard or Another place.')
    expect(() => clean('Move car', { moveToYard: 'nowhere' })).toThrow('Pick a yard or Another place.')
    expect(() => clean('Move car', { moveToYard: 'moorhouse', moveToPlace: 'Panel shop' })).toThrow('Pick a yard or Another place.')
    expect(() => clean('Move car', { moveToPlace: 'x'.repeat(61) })).toThrow('A place can be up to 60 characters.')
    expect(clean('Move car', { moveToPlace: '  the panel shop ' })).toMatchObject({ moveToYard: null, moveToPlace: 'the panel shop', backRego: null })
    expect(clean('Groom car', { moveToYard: 'moorhouse' }).moveToYard).toBeNull()
  })

  it('Move car: a car to bring back is another car and goes somewhere', () => {
    const move = { moveToYard: 'st-david' }
    expect(() => clean('Move car', { ...move, backRego: 'kpz482', backToYard: 'moorhouse' })).toThrow('Pick a different car to bring back.')
    expect(() => clean('Move car', { ...move, backRego: 'GHT219' })).toThrow('Pick a yard or Another place for the car to bring back.')
    expect(() => clean('Move car', { ...move, backRego: 'GH-219', backToYard: 'moorhouse' })).toThrow('Regos are letters and numbers, up to 8.')
    expect(clean('Move car', { ...move, backRego: ' ght219 ', backToYard: 'moorhouse' })).toMatchObject({ backRego: 'GHT219', backToYard: 'moorhouse', backToPlace: null })
    expect(clean('Move car', { ...move, backToYard: 'moorhouse' })).toMatchObject({ backRego: null, backToYard: null })
  })
})

describe('checkJobCar: picked up, Move car needs a listed car, one open job of each kind', () => {
  const cars = [car(), car({ rego: '40217', registered: false, stockNo: '40217' })]
  const gone = [car({ rego: 'GHT190', soldAt: '2026-12-01T00:00:00Z', pickedUpAt: '2026-12-02T00:00:00Z', yardId: null, slot: null })]

  it('refuses a picked-up car for every type', () => {
    for (const type of ['Groom car', 'Fill tank', 'Move car', 'Service', 'Other'] as const)
      expect(() => checkJobCar([], cars, gone, type, 'GHT190', null)).toThrow('GHT190 has been picked up, so it cannot take a job.')
  })

  it('takes a rego that is not on the list for every type but Move car', () => {
    expect(checkJobCar([], cars, gone, 'Groom car', 'ZZZ999', null)).toBeUndefined()
    expect(() => checkJobCar([], cars, gone, 'Move car', 'ZZZ999', null)).toThrow('Move car needs a car that is on the Cars list. ZZZ999 is not on it.')
    expect(checkJobCar([], cars, gone, 'Other', null, null)).toBeUndefined()
  })

  it('refuses the same kind twice, open only, the car to bring back included, and not the job being changed', () => {
    expect(() => checkJobCar([open({})], cars, gone, 'Groom car', 'KPZ482', null)).toThrow('KPZ482 already has a Groom job waiting.')
    expect(() => checkJobCar([open({ status: 'in_progress' })], cars, gone, 'Groom car', 'KPZ482', null)).toThrow('KPZ482 already has a Groom job waiting.')
    expect(checkJobCar([open({ status: 'done' })], cars, gone, 'Groom car', 'KPZ482', null)).toEqual(cars[0])
    expect(checkJobCar([open({ type: 'Service' })], cars, gone, 'Groom car', 'KPZ482', null)).toEqual(cars[0])
    expect(checkJobCar([open({})], cars, gone, 'Groom car', 'KPZ482', 'o1')).toEqual(cars[0])
    const move = open({ type: 'Move car', rego: 'GHT219', backRego: 'KPZ482' })
    expect(() => checkJobCar([move], cars, gone, 'Move car', 'KPZ482', null)).toThrow('KPZ482 already has a Move car job waiting.')
    expect(() => checkJobCar([open({ rego: '40217' })], cars, gone, 'Groom car', '40217', null)).toThrow('Stock 40217 already has a Groom job waiting.')
  })
})

describe('what a job does to its car status (the handoff table)', () => {
  it('on send: Groom makes a Ready car Needs groom; Service makes it Needs service; the rest nothing', () => {
    expect(statusOnSend('Groom car', car())).toBe('needs_groom')
    expect(statusOnSend('Groom car', car({ status: 'needs_groom' }))).toBeNull()
    expect(statusOnSend('Groom car', car({ status: 'needs_service' }))).toBeNull()
    expect(statusOnSend('Service', car())).toBe('needs_service')
    expect(statusOnSend('Service', car({ status: 'needs_service' }))).toBeNull()
    expect(statusOnSend('Fill tank', car())).toBeNull()
    expect(statusOnSend('Move car', car())).toBeNull()
    expect(statusOnSend('Groom car', undefined)).toBeNull()
  })

  it('on finish: Groom makes it Ready unless a Service job is open; Service puts back the status from before it (Phase 38); a flag changes nothing', () => {
    const groom = makeTask({ id: 'g', rego: 'KPZ482', status: 'done', type: 'Groom car' })
    const service = makeTask({ id: 's', rego: 'KPZ482', status: 'done', type: 'Service', details: 'Oil' })
    expect(statusOnFinish(groom, car({ status: 'needs_groom' }), [groom])).toBe('ready')
    expect(statusOnFinish(groom, car({ status: 'needs_service' }), [groom, open({ type: 'Service' })])).toBeNull()
    expect(statusOnFinish({ ...groom, flagged: true }, car({ status: 'needs_groom' }), [])).toBeNull()
    expect(statusOnFinish(groom, car(), [])).toBeNull()
    expect(statusOnFinish(groom, car({ status: 'needs_groom', pickedUpAt: '2026-12-02T00:00:00Z' }), [])).toBeNull()
    const after = (statusBefore: Task['statusBefore'], ...others: Task[]) => statusOnFinish({ ...service, statusBefore }, car({ status: 'needs_service' }), [service, ...others])
    expect(after('ready')).toBe('ready')
    expect(after('needs_groom')).toBe('needs_groom')
    expect(after('ready', open({ type: 'Groom car' }))).toBe('needs_groom')
    // Not known (an old job), or Needs service from an earlier flagged job: Needs groom, as before.
    expect(after(null)).toBe('needs_groom')
    expect(after('needs_service')).toBe('needs_groom')
    expect(statusOnFinish({ ...service, flagged: true }, car({ status: 'needs_service' }), [])).toBeNull()
    expect(statusOnFinish({ ...groom, type: 'Customer pickup prep' }, car({ status: 'needs_groom' }), [])).toBeNull()
    expect(statusOnFinish(groom, undefined, [])).toBeNull()
  })

  it('on cancel: an open Service job wins, then an open Groom job, else what the car had; old jobs saved nothing', () => {
    const groom = makeTask({ id: 'g', rego: 'KPZ482', status: 'cancelled', statusBefore: 'ready' })
    expect(statusOnCancel(groom, car({ status: 'needs_groom' }), [groom])).toBe('ready')
    expect(statusOnCancel(groom, car({ status: 'needs_groom' }), [groom, open({ type: 'Service' })])).toBe('needs_service')
    const service = makeTask({ id: 's', type: 'Service', rego: 'KPZ482', status: 'cancelled', statusBefore: 'needs_service' })
    expect(statusOnCancel(service, car({ status: 'needs_service' }), [service, open({ type: 'Groom car' })])).toBe('needs_groom')
    expect(statusOnCancel({ ...groom, statusBefore: null }, car({ status: 'needs_groom' }), [])).toBeNull()
    expect(statusOnCancel({ ...groom, statusBefore: undefined }, car({ status: 'needs_groom' }), [])).toBeNull()
    expect(statusOnCancel(groom, car(), [])).toBeNull()
  })
})

describe('moveTargets: where a finished Move car job puts each car', () => {
  const move = makeTask({ type: 'Move car', rego: 'KPZ482', moveToYard: 'st-david', backRego: 'GHT219', backToYard: 'moorhouse' })
  const cars = [car(), car({ rego: 'GHT219', yardId: 'st-david', slot: 'R1-1' })]

  it('needs a bay for each car going to a yard, in that yard', () => {
    expect(() => moveTargets(move, cars, YARDS, null, 'L-1')).toThrow('Pick a bay in St David St for KPZ482.')
    expect(() => moveTargets(move, cars, YARDS, 'R1-1', ' ')).toThrow('Pick a bay in Moorhouse for GHT219.')
    expect(moveTargets(move, cars, YARDS, 'R1-1', 'M1-2')).toEqual([
      { rego: 'KPZ482', yardId: 'st-david', slot: 'R1-1', awayNote: null },
      { rego: 'GHT219', yardId: 'moorhouse', slot: 'M1-2', awayNote: null },
    ])
  })

  it('needs no bay for another place, and moves nothing when flagged or not a Move car', () => {
    expect(moveTargets({ ...move, moveToYard: null, moveToPlace: 'the panel shop', backRego: null, backToYard: null }, cars, YARDS, 'M1-1', null)).toEqual([
      { rego: 'KPZ482', yardId: null, slot: null, awayNote: 'the panel shop' },
    ])
    expect(moveTargets({ ...move, flagged: true }, cars, YARDS, null, null)).toEqual([])
    expect(moveTargets({ ...move, type: 'Move to storage yard' }, cars, YARDS, null, null)).toEqual([])
  })
})

describe('sendEffect: the line under the Car box', () => {
  const withStatus = (status: Car['status']): Car => ({ rego: 'KPZ482', make: 'Toyota Corolla', colour: 'Red', yardId: 'moorhouse', slot: 'M1-2', status })
  it('says a Ready car becomes Needs groom, and a Needs groom car stays', () => {
    expect(sendEffect('Groom car', withStatus('ready'))).toContain('becomes Needs groom when this is sent')
    expect(sendEffect('Groom car', withStatus('needs_groom'))).toContain('is Needs groom already')
  })
  it('says Service changes the status and Fill tank, Move car and Other do not', () => {
    expect(sendEffect('Service', withStatus('ready'))).toMatch(/becomes Needs service.*Ready again when it is finished/)
    expect(sendEffect('Fill tank', withStatus('ready'))).toContain('does not change the status')
    expect(sendEffect('Move car', withStatus('ready'))).toContain('On the move')
    expect(sendEffect('Other', undefined)).toContain('do not change')
  })
  it('promises nothing for a car that is not on the list', () => {
    expect(sendEffect('Groom car', undefined)).toBe('No status will change.')
  })
})

describe('soldChange: the final groom (Phase 38, as set_car_flag)', () => {
  const status = (c: ReturnType<typeof soldChange>) => [c.status, c.soldFrom]
  it('Sold makes a Ready car need its final groom and remembers Ready; taking Sold off brings it back', () => {
    expect(status(soldChange([], car({ status: 'ready' }), true))).toEqual(['needs_groom', 'ready'])
    expect(status(soldChange([], car({ status: 'needs_groom', soldFrom: 'ready' }), false))).toEqual(['ready', null])
  })
  it('groomed since, or sold before this phase: nothing to bring back, the status stays', () => {
    expect(status(soldChange([], car({ status: 'ready', soldFrom: null }), false))).toEqual(['ready', null])
    expect(status(soldChange([], car({ status: 'needs_groom' }), false))).toEqual(['needs_groom', null])
  })
  it('with a Service job open the car keeps Needs service, and that job then leaves it needing its groom', () => {
    const service = open({ id: 's', type: 'Service', statusBefore: 'ready' })
    const on = soldChange([service], car({ status: 'needs_service' }), true)
    expect([...status(on), on.tasks[0].statusBefore]).toEqual(['needs_service', 'ready', 'needs_groom'])
    const off = soldChange(on.tasks, car({ status: 'needs_service', soldFrom: 'ready' }), false)
    expect([...status(off), off.tasks[0].statusBefore]).toEqual(['needs_service', null, 'ready'])
  })
})

describe('moveStops: the cars Finish asks bays for', () => {
  const cars = [car(), car({ rego: 'GHT219', colour: 'Blue', slot: 'M1-3' })]
  it('lists one car, or two with the car to bring back, with where each goes', () => {
    const one = moveStops(makeTask({ type: 'Move car', rego: 'KPZ482', moveToYard: YARDS[1].id }), cars, YARDS)
    expect(one).toEqual([{ rego: 'KPZ482', label: 'KPZ482', yardId: YARDS[1].id, yardName: YARDS[1].name, place: null }])
    const two = moveStops(makeTask({ type: 'Move car', rego: 'KPZ482', moveToPlace: 'the panel shop', backRego: 'GHT219', backToYard: YARDS[0].id }), cars, YARDS)
    expect(two.map((s) => [s.rego, s.yardId, s.place])).toEqual([['KPZ482', null, 'the panel shop'], ['GHT219', YARDS[0].id, null]])
  })
  it('lists nothing for any other job', () => {
    expect(moveStops(makeTask({ type: 'Groom car', rego: 'KPZ482' }), cars, YARDS)).toEqual([])
  })
})

describe('jobLines: what a card says under the car', () => {
  it('says the tank for Fill tank and for a Groom that fills it too', () => {
    expect(jobLines(makeTask({ type: 'Fill tank', fuel: 'full' }), YARDS)).toEqual(['Fill to Full'])
    expect(jobLines(makeTask({ type: 'Groom car', fuel: 'half' }), YARDS)).toEqual(['Fill the tank too: Half'])
    expect(jobLines(makeTask({ type: 'Groom car' }), YARDS)).toEqual([])
  })
  it('says where a Move car goes and the car to bring back', () => {
    expect(jobLines(makeTask({ type: 'Move car', moveToYard: YARDS[0].id }), YARDS)).toEqual([`To ${YARDS[0].name}`])
    expect(jobLines(makeTask({ type: 'Move car', moveToPlace: 'the panel shop', backRego: 'GHT219', backToYard: YARDS[1].id }), YARDS)).toEqual([
      'To Another place: the panel shop',
      `Bring back GHT219 to ${YARDS[1].name}`,
    ])
  })
})

describe('one status to bring back for every open Groom or Service job on a car (database review, M1)', () => {
  it('a job sent while another is open copies that one status_before; else the car status', () => {
    expect(statusBeforeOnSend('Groom car', car(), [])).toBe('ready')
    const first = open({ type: 'Service', statusBefore: 'ready' })
    expect(statusBeforeOnSend('Groom car', car({ status: 'needs_service' }), [first])).toBe('ready')
    expect(statusBeforeOnSend('Groom car', car({ status: 'needs_groom' }), [open({ type: 'Groom car', statusBefore: null })])).toBe('needs_groom')
    // A Groom job sent before the release saved none: a new Service job takes the car's status, never null (review L-A).
    expect(statusBeforeOnSend('Service', car({ status: 'needs_groom' }), [open({ type: 'Groom car', statusBefore: null }), first])).toBe('ready')
    expect(statusBeforeOnSend('Service', car({ status: 'needs_groom' }), [open({ type: 'Groom car', statusBefore: null })])).toBe('needs_groom')
    expect(statusBeforeOnSend('Fill tank', car(), [])).toBeNull()
    expect(statusBeforeOnSend('Service', undefined, [])).toBeNull()
  })

  it('finishing leaves the other open job what the finished job alone leaves', () => {
    const other = open({ id: 'o2', type: 'Groom car', statusBefore: 'ready' })
    const finished = (type: Task['type'], flagged: boolean, before: Task['statusBefore']) => makeTask({ id: 'f1', type, rego: 'KPZ482', status: 'done', flagged, statusBefore: before })
    const after = (t: Task) => afterFinishStatusBefore([t, other], t).find((x) => x.id === 'o2')?.statusBefore
    expect(after(finished('Service', false, 'ready'))).toBe('ready')
    expect(after(finished('Groom car', false, 'ready'))).toBe('ready')
    expect(after(finished('Service', true, 'ready'))).toBe('needs_service')
    expect(after(finished('Groom car', true, 'ready'))).toBe('needs_groom')
    expect(after(finished('Groom car', true, 'needs_groom'))).toBe('needs_groom')
    expect(after(finished('Service', false, null))).toBe('ready')
    expect(after(finished('Other', false, 'ready'))).toBe('ready')
  })

  it('updates every other open Groom or Service job, one from before the release too (review L-B, as finish_task)', () => {
    const old = open({ id: 'o2', type: 'Groom car', statusBefore: null })
    const after = (t: Task) => afterFinishStatusBefore([t, old], t).find((x) => x.id === 'o2')?.statusBefore
    const service = (flagged: boolean, before: Task['statusBefore']) => makeTask({ id: 'f1', type: 'Service', rego: 'KPZ482', status: 'done', flagged, statusBefore: before })
    expect(after(service(false, 'needs_groom'))).toBe('needs_groom')
    expect(after(service(false, null))).toBe('needs_groom')
    expect(after(service(true, null))).toBe('needs_service')
    // A flagged Groom job that saved none can't say: the other job keeps its own.
    const groom = makeTask({ id: 'f1', type: 'Groom car', rego: 'KPZ482', status: 'done', flagged: true, statusBefore: null })
    expect(afterFinishStatusBefore([groom, { ...old, type: 'Service', statusBefore: 'ready' }], groom)[1].statusBefore).toBe('ready')
  })

  it('cancelling in either order puts the car back to the status from before the first job', () => {
    const groom = open({ id: 'g', type: 'Groom car', statusBefore: 'ready' })
    const service = open({ id: 's', type: 'Service', statusBefore: 'ready' })
    // Groom cancelled first: the Service is still open, so Needs service; then the Service: its saved status.
    expect(statusOnCancel(groom, car({ status: 'needs_groom' }), [{ ...groom, status: 'cancelled' }, service])).toBe('needs_service')
    expect(statusOnCancel(service, car({ status: 'needs_service' }), [{ ...groom, status: 'cancelled' }, { ...service, status: 'cancelled' }])).toBe('ready')
    expect(statusOnCancel(groom, car({ status: 'needs_service' }), [{ ...groom, status: 'cancelled' }, { ...service, status: 'cancelled' }])).toBe('ready')
  })
})

describe('any open job blocks a removal; a rename may not double a kind (database review, M2, L4)', () => {
  it('hasOpenJob sees the car itself and the car to bring back, any type', () => {
    expect(hasOpenJob([open({ type: 'Other' })], 'KPZ482')).toBe(true)
    expect(hasOpenJob([open({ rego: 'AAA111', type: 'Move car', backRego: 'KPZ482' })], 'KPZ482')).toBe(true)
    expect(hasOpenJob([open({ status: 'done' })], 'KPZ482')).toBe(false)
  })
  it('renameClashProblem refuses two open jobs of one kind on the new rego', () => {
    const stock = open({ id: 'a', rego: '40217', type: 'Groom car', createdAt: '2026-12-02T09:00:00' })
    const there = open({ id: 'b', rego: 'KPZ482', type: 'Groom car' })
    expect(renameClashProblem([stock, there], '40217', 'KPZ482', '2026-12-01')).toBe('KPZ482 already has a Groom job waiting.')
    expect(renameClashProblem([stock, { ...there, type: 'Service' }], '40217', 'KPZ482', '2026-12-01')).toBeNull()
    expect(renameClashProblem([stock, there], '40217', 'KPZ482', '2026-12-03')).toBeNull()
  })
})
