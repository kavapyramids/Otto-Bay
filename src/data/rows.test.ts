import { describe, expect, it } from 'vitest'
import { addCarArgs, createTaskArgs, editCarArgs, finishTaskArgs, moveCarArgs, saveYardLayoutArgs, toBlock, toCar, toColour, toHistoryRow, toLog, toSection, toSlot, toStaff, toTask, updateTaskArgs } from './rows.ts'
import { historyRows } from '../domain/history.ts'
import { makeTask } from '../domain/fixtures.ts'
import type { YardLayout } from '../domain/yards.ts'
import type { LogEntry } from './store.ts'

describe('update_task arguments', () => {
  it('sends every field, so a cleared time or rego is cleared in the database', () => {
    expect(updateTaskArgs('t1', { details: '', rego: null, priority: null, startBy: null, doneBy: null, assignedTo: null, scheduledFor: null }, null)).toEqual({
      p_task: 't1',
      p_details: '',
      p_rego: null,
      p_priority: null,
      p_start_by: null,
      p_done_by: null,
      p_expected_edited_at: null,
      p_assigned_to: null,
      p_scheduled_for: null,
    })
  })

  it('sends the version the person was looking at, so the database can refuse a stale change', () => {
    const changes = { details: '', rego: null, priority: 'high' as const, startBy: null, doneBy: null, assignedTo: null, scheduledFor: null }
    expect(updateTaskArgs('t1', changes, '2026-11-24T09:30:00.123456+00:00').p_expected_edited_at).toBe('2026-11-24T09:30:00.123456+00:00')
  })
})

describe('database rows to app shapes', () => {
  it('maps a task row (snake_case) to a Task', () => {
    expect(
      toTask({
        id: 'a1',
        type: 'Groom car',
        details: 'For a 3pm pickup',
        rego: 'GBA101',
        priority: null,
        start_by: null,
        done_by: '2026-11-24T02:00:00+00:00',
        created_by: 'u-rosie',
        created_at: '2026-11-24T01:00:00+00:00',
        status: 'queued',
        started_at: null,
        finished_at: null,
        finish_note: null,
        flagged: false,
        edited_at: '2026-11-24T01:30:00+00:00',
        assigned_to: 'u-eyad',
        scheduled_for: null,
        team: 'groomers' as const,
        fuel: null,
        move_to_yard: null,
        move_to_place: null,
        back_rego: null,
        back_to_yard: null,
        back_to_place: null,
        status_before: null,
        sender_team: 'used_cars' as const,
        paused_at: null,
        either_team: false,
      }),
    ).toEqual({
      id: 'a1',
      type: 'Groom car',
      details: 'For a 3pm pickup',
      rego: 'GBA101',
      priority: null,
      startBy: null,
      doneBy: '2026-11-24T02:00:00+00:00',
      createdBy: 'u-rosie',
      createdAt: '2026-11-24T01:00:00+00:00',
      status: 'queued',
      startedAt: null,
      finishedAt: null,
      finishNote: null,
      flagged: false,
      editedAt: '2026-11-24T01:30:00+00:00',
      assignedTo: 'u-eyad',
      scheduledFor: null,
      team: 'groomers',
      fuel: null,
      moveToYard: null,
      moveToPlace: null,
      backRego: null,
      backToYard: null,
      backToPlace: null,
      statusBefore: null,
      senderTeam: 'used_cars',
      pausedAt: null,
      eitherTeam: false,
    })
  })

  it('a task row without scheduled_for (a database before Phase 14) reads as ready now, never as booked', () => {
    const row = { id: 'a1', type: 'Groom car', details: '', rego: null, priority: null, start_by: null, done_by: null, created_by: 'u', created_at: '2026-11-24T01:00:00+00:00', status: 'queued', started_at: null, finished_at: null, finish_note: null, flagged: false, edited_at: null, assigned_to: null }
    expect(toTask(row as unknown as Parameters<typeof toTask>[0]).scheduledFor).toBeNull()
  })

  it('maps staff, cars, slots and log rows', () => {
    expect(toStaff({ id: 'u1', name: 'Eyad', role: 'groomer', rank: 0, shift_status: 'on_break', login: 'eyad', active: false, team: 'groomers' })).toEqual({
      id: 'u1',
      name: 'Eyad',
      role: 'groomer',
      rank: 0,
      shiftStatus: 'on_break',
      active: false,
      team: 'groomers',
    })
    const p35 = { away_note: null, registered: true, stock_no: null, new_or_used: null, sold_at: null, unavailable: false, picked_up_at: null, changed_at: '2026-12-22T00:00:00Z', sold_from: null }
    expect(toCar({ ...p35, rego: 'GBA101', make: 'Toyota RAV4', colour: 'White', yard_id: 'moorhouse', slot: 'L-1', status: 'ready', body_type: 'van' })).toEqual({
      rego: 'GBA101',
      make: 'Toyota RAV4',
      colour: 'White',
      yardId: 'moorhouse',
      slot: 'L-1',
      status: 'ready',
      bodyType: 'van',
      registered: true,
      stockNo: null,
      newOrUsed: null,
      soldAt: null,
      unavailable: false,
      pickedUpAt: null,
      changedAt: '2026-12-22T00:00:00Z',
      awayNote: null,
      soldFrom: null,
    })
    // The flags, a stock car and New or Used come through as they are stored; an old status the enum still lists reads as Needs groom.
    const stock = toCar({ ...p35, registered: false, stock_no: '40217', new_or_used: 'new', sold_at: '2026-12-20T01:00:00Z', unavailable: true, picked_up_at: '2026-12-21T01:00:00Z', rego: '40217', make: 'Toyota Yaris', colour: 'Red', yard_id: null, slot: null, status: 'sold', body_type: null })
    expect(stock).toMatchObject({ rego: '40217', registered: false, stockNo: '40217', newOrUsed: 'new', soldAt: '2026-12-20T01:00:00Z', unavailable: true, pickedUpAt: '2026-12-21T01:00:00Z', status: 'needs_groom' })
    expect(toCar({ ...p35, new_or_used: 'maybe', rego: 'A', make: 'x', colour: 'Red', yard_id: null, slot: null, status: 'ready', body_type: null }).newOrUsed).toBeNull()
    expect(toColour({ name: 'Teal', paint: 'Blue' })).toEqual({ name: 'Teal', paint: 'Blue' })
    const row = { ...p35, rego: 'GBA101', make: 'Toyota RAV4', colour: 'White', yard_id: null, slot: null, status: 'ready' as const }
    // No correction stored (or a database from before Phase 18, or a value this app doesn't know): the icon uses the guess.
    expect(toCar({ ...row, body_type: null }).bodyType).toBeNull()
    expect(toCar(row as Parameters<typeof toCar>[0]).bodyType).toBeNull()
    expect(toCar({ ...row, body_type: 'hovercraft' }).bodyType).toBeNull()
    expect(toSlot({ yard_id: 'moorhouse', code: 'L-1', x: 14, y: 30, vertical: false, section_id: 's1', name: null })).toStrictEqual({
      yardId: 'moorhouse',
      code: 'L-1',
      x: 14,
      y: 30,
      vertical: false,
      sectionId: 's1',
    })
    expect(toSlot({ yard_id: 'moorhouse', code: 'L-1', x: 14, y: 30, vertical: false, section_id: 's1', name: 'Wash' }).name).toBe('Wash')
    expect(toLog({ id: 7, at: '2026-11-24T01:00:00+00:00', staff_id: 'u1', action: 'sorted_myself', task_id: null, target_staff_id: null, rego: 'GBA101', note: 'Moved to Moorhouse for the weekend' })).toEqual({
      at: '2026-11-24T01:00:00+00:00',
      staffId: 'u1',
      action: 'sorted_myself',
      taskId: null,
      rego: 'GBA101',
      note: 'Moved to Moorhouse for the weekend',
    })
  })
})

describe('app shapes to function arguments', () => {
  const none = { p_rego: null, p_priority: null, p_start_by: null, p_done_by: null, p_choice: null, p_assigned_to: null, p_scheduled_for: null, ...{ p_team: 'groomers', p_fuel: null, p_move_to_yard: null, p_move_to_place: null, p_back_rego: null, p_back_to_yard: null, p_back_to_place: null } }

  it('sends every argument of Phase 36 create_task, null for none (so it never reaches an old signature)', () => {
    expect(createTaskArgs({ type: 'Other', details: '', rego: null, priority: null, startBy: null, doneBy: null, assignedTo: null, scheduledFor: null })).toEqual({
      ...none,
      p_type: 'Other',
      p_details: '',
    })
  })

  it('passes every field that is set, plus the lock choice and the job fields', () => {
    const args = createTaskArgs(
      { type: 'Move car', details: 'x', rego: 'GBA101', priority: 'high', startBy: null, doneBy: '2026-11-24T02:00:00.000Z', assignedTo: null, scheduledFor: null, moveToPlace: 'Panel shop', backRego: 'GBC606', backToYard: 'moorhouse' },
      'queue',
    )
    expect(args).toEqual({ ...none, p_type: 'Move car', p_details: 'x', p_rego: 'GBA101', p_priority: 'high', p_done_by: '2026-11-24T02:00:00.000Z', p_choice: 'queue', p_move_to_place: 'Panel shop', p_back_rego: 'GBC606', p_back_to_yard: 'moorhouse' })
  })

  it('finish sends every argument of Phase 36 finish_task, null for none', () => {
    expect(finishTaskArgs('t1', {})).toEqual({ p_task: 't1', p_note: null, p_flagged: false, p_fuel: null, p_slot: null, p_back_slot: null })
    expect(finishTaskArgs('t1', { note: 'ok', flagged: true, fuel: 'full', slot: 'L-1', backSlot: 'R1-2' })).toEqual({ p_task: 't1', p_note: 'ok', p_flagged: true, p_fuel: 'full', p_slot: 'L-1', p_back_slot: 'R1-2' })
  })

  it('update keeps the old 9 arguments unless a job field is set, then sends all 17', () => {
    const changes = { details: '', rego: null, priority: null, startBy: null, doneBy: null, assignedTo: null, scheduledFor: null }
    expect(updateTaskArgs('t1', changes, null)).not.toHaveProperty('p_team')
    expect(updateTaskArgs('t1', { ...changes, team: 'service' }, null)).toMatchObject({ p_team: 'service', p_fuel: null, p_back_rego: null })
  })

  it('sends who the job is for only when set', () => {
    const draft = { type: 'Other' as const, details: '', rego: null, priority: null, startBy: null, doneBy: null, assignedTo: 'u-eyad', scheduledFor: null }
    expect(createTaskArgs(draft).p_assigned_to).toBe('u-eyad')
  })

  const draft = { registered: true, rego: 'GBA101', stockNo: '', newOrUsed: 'used' as const, make: 'Toyota RAV4', colour: 'White', bodyType: null, yardId: 'moorhouse', slot: 'L-1' }

  it('adds a parked car with its bay and status, and an unparked one without', () => {
    expect(addCarArgs({ ...draft, status: 'ready' })).toEqual({
      p_rego: 'GBA101',
      p_registered: true,
      p_stock_no: '',
      p_new_or_used: 'used',
      p_make: 'Toyota RAV4',
      p_colour: 'White',
      p_status: 'ready',
      p_body_type: null,
      p_yard: 'moorhouse',
      p_slot: 'L-1',
    })
    const away = addCarArgs({ ...draft, yardId: null, slot: null })
    expect(away).not.toHaveProperty('p_yard')
    expect(away).not.toHaveProperty('p_slot')
    expect(away.p_status).toBe('needs_groom')
  })

  it('adds a stock car with a blank rego, and sends Pick New or Used as blank so the database refuses it', () => {
    expect(addCarArgs({ ...draft, registered: false, rego: 'ignored', stockNo: '40217', newOrUsed: null })).toMatchObject({ p_rego: '', p_registered: false, p_stock_no: '40217', p_new_or_used: '' })
  })

  it('edits by key, always sends the bay and the body type, and leaves New or Used out when blank so the car keeps its own', () => {
    const args = editCarArgs('40217', { ...draft, newOrUsed: null, bodyType: 'ute' })
    expect(args).toMatchObject({ p_key: '40217', p_registered: true, p_rego: 'GBA101', p_yard: 'moorhouse', p_slot: 'L-1', p_body_type: 'ute' })
    expect(args).not.toHaveProperty('p_new_or_used')
    expect(editCarArgs('GBA101', draft).p_new_or_used).toBe('used')
    expect(editCarArgs('GBA101', draft)).toHaveProperty('p_body_type', null)
  })
})

describe('move_car arguments (Phase 37)', () => {
  it('sends where the car was seen and where it goes, with nulls for not in a yard', () => {
    expect(moveCarArgs('GBA202', { yardId: 'moorhouse', slot: 'M1-2' }, { yardId: 'st-david', slot: 'M1-2' })).toEqual({ p_rego: 'GBA202', p_from_yard: 'moorhouse', p_from_slot: 'M1-2', p_yard: 'st-david', p_slot: 'M1-2' })
    expect(moveCarArgs('GBH404', { yardId: null, slot: null }, { yardId: 'st-david', slot: 'M1-2' })).toMatchObject({ p_from_yard: null, p_from_slot: null })
  })
})

describe('yard layouts', () => {
  const section = { id: 's1', yardId: 'moorhouse', name: 'Left fence', prefix: 'L', rows: 1, bays: 2, facing: 'left' as const, x: 14, y: 30 }

  it('maps a section row', () => {
    expect(toSection({ id: 's1', yard_id: 'moorhouse', name: 'Left fence', prefix: 'L', row_count: 1, bays_per_row: 2, facing: 'left', x: 14, y: 30 })).toEqual(section)
  })

  it('sends the whole yard: name, sections and bays, in the shape save_yard_layout reads', () => {
    const slot = { yardId: 'moorhouse', code: 'L-1', x: 14, y: 30, vertical: false, sectionId: 's1' }
    expect(saveYardLayoutArgs({ yardId: 'moorhouse', name: ' Moorhouse ', sections: [section], slots: [slot], blocks: [] })).toEqual({
      p_yard: 'moorhouse',
      p_name: ' Moorhouse ',
      p_sections: [{ id: 's1', name: 'Left fence', prefix: 'L', row_count: 1, bays_per_row: 2, facing: 'left', x: 14, y: 30 }],
      p_slots: [{ code: 'L-1', x: 14, y: 30, vertical: false, section_id: 's1', name: null }],
      p_blocks: [],
      p_version: null,
    })
    // The version the person saw goes along, so a newer save is refused (Phase 38); none replaces on purpose.
    expect(saveYardLayoutArgs({ yardId: 'moorhouse', name: 'M', sections: [], slots: [], blocks: [], version: 4 }).p_version).toBe(4)
  })

  it('sends each bay name (Phase 28), as typed: save_yard_layout cleans and checks it', () => {
    const slot = { yardId: 'moorhouse', code: 'L-1', x: 14, y: 30, vertical: false, sectionId: 's1', name: ' Wash ' }
    expect(saveYardLayoutArgs({ yardId: 'moorhouse', name: 'Moorhouse', sections: [section], slots: [slot], blocks: [] }).p_slots).toEqual([
      { code: 'L-1', x: 14, y: 30, vertical: false, section_id: 's1', name: ' Wash ' },
    ])
  })
})

describe('booked day (Phase 14)', () => {
  const base = { type: 'Other' as const, details: '', rego: null, priority: null, startBy: null, doneBy: null, assignedTo: null }
  const row = {
    id: 'a1', type: 'Other' as const, details: '', rego: null, priority: null, start_by: null, done_by: null, created_by: 'u1',
    created_at: '2026-11-24T01:00:00+00:00', status: 'queued' as const, started_at: null, finished_at: null, finish_note: null,
    flagged: false, edited_at: null, assigned_to: null, team: 'groomers' as const, fuel: null, move_to_yard: null,
    move_to_place: null, back_rego: null, back_to_yard: null, back_to_place: null, status_before: null, sender_team: null, paused_at: null, either_team: false,
  }

  it('reads scheduled_for as scheduledFor', () => {
    expect(toTask({ ...row, scheduled_for: '2026-12-01' }).scheduledFor).toBe('2026-12-01')
    expect(toTask({ ...row, scheduled_for: null }).scheduledFor).toBeNull()
  })

  it('create sends the day, or null for ready now', () => {
    expect(createTaskArgs({ ...base, scheduledFor: '2026-12-01' }).p_scheduled_for).toBe('2026-12-01')
    expect(createTaskArgs({ ...base, scheduledFor: null }).p_scheduled_for).toBeNull()
  })

  it('update sends the full value: the day, or null to clear it', () => {
    expect(updateTaskArgs('t1', { ...base, scheduledFor: '2026-12-01' }, null).p_scheduled_for).toBe('2026-12-01')
    expect(updateTaskArgs('t1', { ...base, scheduledFor: null }, null).p_scheduled_for).toBeNull()
  })
})

describe('job_history rows (Phase 36): the live store returns what the demo store builds', () => {
  const finishedAt = '2026-12-15T11:42:00+13:00'
  const view = {
    id: 'mv', kind: 'done', at: finishedAt, type: 'Move car' as const, rego: 'GBA202', asked_by: 'rosie', assigned_to: 'eyad',
    flagged: false, details: '', note: null, team: 'service' as const, sender_team: 'used_cars' as const, fuel: null,
    move_to_yard: 'moorhouse', move_to_place: null, back_rego: 'GBA101', back_to_yard: null, back_to_place: 'the panel shop',
    moved: ['Moorhouse, row 2, bay 4', 'the panel shop'],
  }
  const moved = (rego: string, note: string): LogEntry => ({ at: finishedAt, staffId: 'eyad', action: 'car_moved', taskId: null, rego, note })
  // As toTask and the demo store give them: null, not left out (the fixture leaves them out).
  const none = { fuel: null, moveToYard: null, moveToPlace: null, backRego: null, backToYard: null, backToPlace: null }

  it('a finished Move car: the queue, the sender department, both destinations and where each car went', () => {
    const task = makeTask({
      ...none,
      id: 'mv', status: 'done', type: 'Move car', rego: 'GBA202', createdBy: 'rosie', assignedTo: 'eyad', finishedAt, team: 'service',
      senderTeam: 'used_cars', moveToYard: 'moorhouse', backRego: 'GBA101', backToPlace: 'the panel shop',
    })
    const demo = historyRows([task], [moved('GBA202', 'Moorhouse, row 2, bay 4'), moved('GBA101', 'the panel shop')])[0]
    expect(toHistoryRow(view)).toEqual(demo)
  })

  it('Fill tank, Service and a Groom with the tank too carry fuel and Job details; nothing was moved', () => {
    for (const t of [
      { type: 'Fill tank' as const, fuel: 'full' as const, details: '' },
      { type: 'Service' as const, fuel: null, details: 'Replace wiper blades' },
      { type: 'Groom car' as const, fuel: 'half' as const, details: '' },
    ]) {
      const row = toHistoryRow({ ...view, ...t, team: 'groomers', sender_team: null, move_to_yard: null, back_rego: null, back_to_place: null, moved: null })
      const demo = historyRows([makeTask({ ...none, id: 'mv', status: 'done', rego: 'GBA202', createdBy: 'rosie', assignedTo: 'eyad', finishedAt, ...t })], [])[0]
      expect(row).toEqual(demo)
      expect(row.moved).toBeUndefined()
    }
  })

  it('a "sorted it myself" row has no job', () => {
    const row = toHistoryRow({ ...view, id: 'log-7', kind: 'sorted_myself', type: null, assigned_to: null, team: null, moved: null })
    expect(row.job).toBeUndefined()
    expect(row.kind).toBe('sorted_myself')
  })
})

describe('yard blocks (Phase 37)', () => {
  const row = { id: 'b1', yard_id: 'moorhouse', kind: 'road' as const, name: null, x: 14, y: 300, w: 160, h: 32 }
  const block = { id: 'b1', yardId: 'moorhouse', kind: 'road' as const, x: 14, y: 300, w: 160, h: 32 }

  it('maps a row, with its name only when it has one', () => {
    expect(toBlock(row)).toEqual(block)
    expect(toBlock({ ...row, name: 'Drive' })).toEqual({ ...block, name: 'Drive' })
  })

  it('sends every block, as typed', () => {
    const layout = { yardId: 'moorhouse', name: 'Moorhouse', sections: [], slots: [], blocks: [block, { ...block, id: 'b2', name: ' Drive ' }] }
    expect(saveYardLayoutArgs(layout).p_blocks).toEqual([
      { id: 'b1', kind: 'road', name: null, x: 14, y: 300, w: 160, h: 32 },
      { id: 'b2', kind: 'road', name: ' Drive ', x: 14, y: 300, w: 160, h: 32 },
    ])
  })

  it('refuses to make a save from a layout with no block list: an empty one would clear the yard', () => {
    const layout = { yardId: 'moorhouse', name: 'Moorhouse', sections: [], slots: [] } as unknown as YardLayout
    expect(() => saveYardLayoutArgs(layout)).toThrow()
  })
})
