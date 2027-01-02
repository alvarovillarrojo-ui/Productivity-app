import { describe, expect, it } from 'vitest'
import { cleanFocusBlock, DEFAULT_FOCUS_BLOCK, focusBlockMessage, normalizeSite, parseSiteList } from './focusBlock'
import type { FocusState } from './focus'

const state = (p: Partial<FocusState>): FocusState => ({
  taskId: null, phase: 'focus', endsAt: 2_000, remainingMs: null, startedAt: null, round: 0, finished: null, ...p,
})

describe('focus blocking', () => {
  it('cleans typed sites', () => {
    expect(normalizeSite('https://www.YouTube.com/watch?v=1')).toBe('youtube.com')
    expect(normalizeSite('web.whatsapp.com')).toBe('web.whatsapp.com')
    expect(normalizeSite('instagram.com:443/')).toBe('instagram.com')
    expect(normalizeSite('hola')).toBeNull()
    expect(normalizeSite('')).toBeNull()
    expect(normalizeSite('-bad.com')).toBeNull()
  })

  it('reads a list, one per line or with commas, without repeats', () => {
    expect(parseSiteList('youtube.com\nhttps://www.youtube.com, instagram.com\n\n nada')).toEqual(['youtube.com', 'instagram.com'])
  })

  it('a site in both lists is blocked; seconds are kept between 3 and 300', () => {
    expect(cleanFocusBlock({ block: ['x.com'], wait: ['x.com', 'y.com'], waitSeconds: 1000 })).toEqual({ block: ['x.com'], wait: ['y.com'], waitSeconds: 300 })
    expect(cleanFocusBlock(undefined)).toEqual(DEFAULT_FOCUS_BLOCK)
  })

  it('blocks only while a focus round runs', () => {
    const s = { block: ['x.com'], wait: [], waitSeconds: 15 }
    expect(focusBlockMessage(state({}), s, 'es', 1_000).focusUntil).toBe(2_000)
    expect(focusBlockMessage(state({ phase: 'short' }), s, 'es', 1_000).focusUntil).toBeNull()
    expect(focusBlockMessage(state({ endsAt: null, remainingMs: 500 }), s, 'es', 1_000).focusUntil).toBeNull()
    expect(focusBlockMessage(state({}), s, 'es', 3_000).focusUntil).toBeNull()
    expect(focusBlockMessage(null, s, 'en', 1_000)).toMatchObject({ focusUntil: null, block: ['x.com'], lang: 'en' })
  })
})
