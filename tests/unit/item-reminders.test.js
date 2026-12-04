import { describe, it, expect } from 'vitest'
import { itemReminderPlan, ITEM_REMINDER_IDS } from '../../src/lib/native'
import { sanitizeConfig, itemReminderCount, checklistTicksToday, MAX_ITEM_REMINDERS } from '../../src/lib/practiceTypes'

const at = (h, m) => new Date(2026, 11, 4, h, m, 0, 0) // a Friday, local time
const list = (id, items, times, extra = {}) => ({
  id, label: `list ${id}`, kind: 'checklist', need_id: 'nutrition', created_at: `2026-01-0${id.length}T00:00:00Z`,
  archived_at: null, config: { items, times, need: 'all', reset: 'same' }, ...extra,
})
const supplements = list('p1', ['vitamin d', 'iron', 'magnesium'], ['08:00', null, '21:30'])

describe('itemReminderPlan', () => {
  it('no ticks: one daily repeat per item with a time, named for the item', () => {
    const plan = itemReminderPlan([supplements], {}, at(7, 0))
    expect(plan).toHaveLength(2)
    expect(plan[0]).toMatchObject({ id: 4001, title: 'list p1', body: 'vitamin d', schedule: { on: { hour: 8, minute: 0 } }, extra: { practiceId: 'p1', item: 0 } })
    expect(plan[1]).toMatchObject({ id: 4002, body: 'magnesium', schedule: { on: { hour: 21, minute: 30 } }, extra: { item: 2 } })
  })

  it('ticked before its time: skips today with a one-shot tomorrow at the same time', () => {
    const plan = itemReminderPlan([supplements], { p1: [true, false, false] }, at(7, 0))
    expect(plan[0].schedule.on).toBeUndefined()
    const when = plan[0].schedule.at
    expect(when.getDate()).toBe(5)
    expect([when.getHours(), when.getMinutes()]).toEqual([8, 0])
    expect(plan[1].schedule).toEqual({ on: { hour: 21, minute: 30 } })
  })

  it('ticked after its time has passed: stays on the daily repeat', () => {
    const plan = itemReminderPlan([supplements], { p1: [true, false, true] }, at(9, 0))
    expect(plan[0].schedule).toEqual({ on: { hour: 8, minute: 0 } })
    expect(plan[1].schedule.at).toBeInstanceOf(Date) // magnesium (21:30) not yet due
  })

  it('over the cap: stops at MAX_ITEM_REMINDERS with ids 4001-4020', () => {
    const many = Array.from({ length: 3 }, (_, k) => list(`q${k}`.padEnd(k + 2, 'x'),
      Array.from({ length: 10 }, (_, i) => `item ${i}`),
      Array.from({ length: 10 }, (_, i) => `0${i}:15`)))
    const plan = itemReminderPlan(many, {}, at(7, 0))
    expect(plan).toHaveLength(MAX_ITEM_REMINDERS)
    expect(plan.map(n => n.id)).toEqual(ITEM_REMINDER_IDS)
    expect(new Set(plan.map(n => n.id)).size).toBe(20)
  })

  it('invalid times are dropped', () => {
    const bad = list('p2', ['a', 'b', 'c', 'd'], ['25:00', '8:00', 'soon', '07:05'])
    const plan = itemReminderPlan([bad], {}, at(6, 0))
    expect(plan.map(n => n.body)).toEqual(['d'])
  })

  it('archived practices, other kinds and lists that change each day get none', () => {
    const archived = { ...supplements, id: 'p3', archived_at: '2026-11-01T00:00:00Z' }
    const daily = list('p4', ['x'], ['09:00'], {}); daily.config.reset = 'daily'
    const check = { id: 'p5', kind: 'check', label: 'water', config: { times: ['09:00'] } }
    expect(itemReminderPlan([archived, daily, check], {}, at(6, 0))).toEqual([])
  })

  it('reminders switched off: nothing', () => {
    expect(itemReminderPlan([supplements], {}, at(7, 0), { enabled: false })).toEqual([])
  })
})

describe('checklist times in the config', () => {
  it('stay as long as the items: padded, trimmed, and dropped with blank items', () => {
    expect(sanitizeConfig('checklist', { items: ['a', 'b', 'c'], times: ['08:00'] }).times).toEqual(['08:00', null, null])
    expect(sanitizeConfig('checklist', { items: ['a'], times: ['08:00', '09:00', '10:00'] }).times).toEqual(['08:00'])
    const c = sanitizeConfig('checklist', { items: ['a', '  ', 'c'], times: ['08:00', '09:00', '10:00'] })
    expect(c.items).toEqual(['a', 'c'])
    expect(c.times).toEqual(['08:00', '10:00'])
  })
  it('a list that changes each day keeps no times', () => {
    expect(sanitizeConfig('checklist', { items: ['a'], times: ['08:00'], reset: 'daily' }).times).toEqual([null])
  })
  it('counts reminders across live checklists, leaving one out', () => {
    const other = list('p9', ['x', 'y'], ['07:00', '07:30'])
    expect(itemReminderCount([supplements, other])).toBe(4)
    expect(itemReminderCount([supplements, other], 'p1')).toBe(2)
  })
  it('reads today\'s ticks from finished check-ins and this device\'s progress', () => {
    const other = list('p9', ['x', 'y'], ['07:00', '07:30'])
    const ticks = checklistTicksToday([supplements, other],
      [{ practice_id: 'p1', detail: { ticks: [true, true, true] } }],
      { p9: { ticks: [false, true] } })
    expect(ticks).toEqual({ p1: [true, true, true], p9: [false, true] })
  })
})
