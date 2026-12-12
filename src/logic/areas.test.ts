import { describe, expect, it } from 'vitest'
import type { CalendarEvent, EventCategory } from '../data/types'
import { AREA_DEFAULT_COLORS, areaColors, groupOfItem, isPickableArea, missingFixedAreas, resolveEventColor, resolveTaskColor } from './areas'

const event = (over: Partial<CalendarEvent>): CalendarEvent => ({
  id: 'e', title: 'x', date: '2026-12-01', start_time: null, end_time: null, repeat_weekly: false, repeat_until: null, notes: '', created_at: '', updated_at: '', ...over,
})
const uni: EventCategory = { id: 'c-uni', name: 'Uni', color: '#111111', sort_order: 0, fixed: 'uni' }
const gym: EventCategory = { id: 'c-gym', name: 'Gym', color: '#00aa00', sort_order: 5 }
const deadlines: EventCategory = { id: 'c-dl', name: 'Entregas', color: '#ffaa00', sort_order: 4, fixed: 'deadline' }

describe('calendar colours', () => {
  it('an area wins, then the chosen colour, then the type', () => {
    const cats = [uni, gym, deadlines]
    expect(resolveEventColor(event({ category_id: 'c-gym', color: '#123456' }), cats)).toBe('#00aa00')
    expect(resolveEventColor(event({ color: '#123456', kind: 'class' }), cats)).toBe('#123456')
    expect(resolveEventColor(event({ kind: 'class' }), cats)).toBe('#111111') // your Uni colour
    expect(resolveEventColor(event({ kind: 'deadline' }), cats)).toBe('#ffaa00')
    expect(resolveEventColor(event({ kind: 'other' }), cats)).toBeNull()
  })
  it("an event's own colour wins over everything", () => {
    const cats = [uni, gym, deadlines]
    expect(resolveEventColor(event({ category_id: 'c-gym', custom_color: '#abcdef' }), cats)).toBe('#abcdef')
    expect(resolveEventColor(event({ kind: 'deadline', custom_color: '#abcdef' }), cats)).toBe('#abcdef')
    expect(resolveEventColor(event({ category_id: 'c-gym', custom_color: null }), cats)).toBe('#00aa00')
  })
  it('a task or block: own colour, then area, then goal, then grey', () => {
    const cats = [uni, gym, deadlines]
    expect(resolveTaskColor({ color: '#abcdef', category_id: 'c-gym' }, '#222222', cats, '#999999')).toBe('#abcdef')
    expect(resolveTaskColor({ category_id: 'c-gym' }, '#222222', cats, '#999999')).toBe('#00aa00')
    expect(resolveTaskColor({}, '#222222', cats, '#999999')).toBe('#222222')
    expect(resolveTaskColor({ category_id: 'gone' }, null, cats, '#999999')).toBe('#999999')
  })
  it('uses the default colours when an area is missing (e.g. after restoring an old backup)', () => {
    expect(areaColors([])).toEqual(AREA_DEFAULT_COLORS)
    expect(resolveEventColor(event({ kind: 'class' }), [])).toBe(AREA_DEFAULT_COLORS.uni)
    expect(resolveEventColor(event({ category_id: 'gone' }), [])).toBeNull()
  })
  it('knows which fixed areas are missing, and which can be picked for an event', () => {
    expect(missingFixedAreas([uni, gym, deadlines])).toEqual(['daily', 'travel'])
    expect([uni, gym, deadlines].filter(isPickableArea).map((c) => c.name)).toEqual(['Uni', 'Gym'])
  })
})

describe('calendar groups (show / hide)', () => {
  const goalOf = new Map([['tac1', 'g1']])
  const cats = [uni, gym, deadlines]
  const ev = (over: Partial<CalendarEvent>) => ({ kind: 'event' as const, event: event(over) })
  it('tasks go with their goal; tasks with no goal go to the rest', () => {
    expect(groupOfItem({ kind: 'task', task: { tactic_id: 'tac1' } }, goalOf, cats)).toBe('goal:g1')
    expect(groupOfItem({ kind: 'task', task: { tactic_id: null } }, goalOf, cats)).toBe('rest')
    expect(groupOfItem({ kind: 'task', task: { tactic_id: 'deleted' } }, goalOf, cats)).toBe('rest')
    // A task or block with an area goes with its area.
    expect(groupOfItem({ kind: 'task', task: { tactic_id: 'tac1', category_id: 'c-gym' } }, goalOf, cats)).toBe('area:c-gym')
    expect(groupOfItem({ kind: 'task', task: { tactic_id: 'tac1', category_id: 'c-uni' } }, goalOf, cats)).toBe('uni')
  })
  it('classes and Uni events are Uni; exams and deadlines are Exams; the rest is the rest', () => {
    expect(groupOfItem(ev({ kind: 'class' }), goalOf, cats)).toBe('uni')
    expect(groupOfItem(ev({ category_id: 'c-uni' }), goalOf, cats)).toBe('uni')
    expect(groupOfItem(ev({ id: 'exam:x' }), goalOf, cats)).toBe('exams')
    expect(groupOfItem(ev({ id: 'exam:x:d1' }), goalOf, cats)).toBe('exams')
    expect(groupOfItem(ev({ kind: 'deadline' }), goalOf, cats)).toBe('exams')
    expect(groupOfItem(ev({ category_id: 'c-gym', kind: 'class' }), goalOf, cats)).toBe('area:c-gym') // its area wins: one switch per area
    expect(groupOfItem(ev({ kind: 'other' }), goalOf, cats)).toBe('rest')
  })
})
