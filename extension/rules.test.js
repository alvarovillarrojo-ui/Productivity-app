import { describe, expect, it } from 'vitest'
import { buildRules, siteMatches, siteRegex, waitingSites } from './rules.js'

const page = (p) => 'chrome-extension://abc/' + p
const s = { focusUntil: 2000, block: ['youtube.com'], wait: ['web.whatsapp.com', 'youtube.com'], allowed: [] }

describe('extension rules', () => {
  it('a site covers its subdomains, not look-alikes', () => {
    expect(siteMatches('m.youtube.com', 'youtube.com')).toBe(true)
    expect(siteMatches('www.youtube.com', 'youtube.com')).toBe(true)
    expect(siteMatches('notyoutube.com', 'youtube.com')).toBe(false)
    const re = new RegExp(siteRegex('youtube.com'), 'i')
    expect(re.test('https://www.youtube.com/watch?v=1')).toBe(true)
    expect(re.test('https://youtube.com')).toBe(true)
    expect(re.test('https://notyoutube.com/')).toBe(false)
    expect(re.test('https://youtube.com.evil.net/')).toBe(false)
  })

  it('no rules outside a focus round', () => {
    expect(buildRules(s, 3000, page)).toEqual([])
    expect(buildRules(null, 0, page)).toEqual([])
  })

  it('blocked sites and sites that wait get a redirect; blocked wins', () => {
    const rules = buildRules(s, 1000, page)
    expect(rules).toHaveLength(2)
    expect(rules[0].action.redirect.regexSubstitution).toBe('chrome-extension://abc/blocked.html#\\0')
    expect(rules[1].action.redirect.regexSubstitution).toBe('chrome-extension://abc/wait.html#\\0')
    expect(rules.map((r) => r.id)).toEqual([1, 2])
  })

  it('a site opened after waiting stays open until its round ends', () => {
    const open = { ...s, allowed: [{ site: 'web.whatsapp.com', until: 2000 }] }
    expect(waitingSites(open, 1000)).toEqual([])
    expect(waitingSites({ ...open, allowed: [{ site: 'web.whatsapp.com', until: 500 }] }, 1000)).toEqual(['web.whatsapp.com'])
  })
})
