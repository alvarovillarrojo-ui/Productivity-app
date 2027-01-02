// Pure helpers shared by the background worker (and its test).

/** "m.youtube.com" is covered by "youtube.com". */
export function siteMatches(hostname, site) {
  const h = String(hostname || '').toLowerCase().replace(/^www\./, '')
  return h === site || h.endsWith('.' + site)
}

/** A site as typed in MyLife ("youtube.com"): only letters, digits, dots and dashes. */
export const isSite = (s) => typeof s === 'string' && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The URL pattern of a site and its subdomains, any path. */
export const siteRegex = (site) => '^https?://([a-z0-9-]+\\.)*' + escape(site) + '(:[0-9]+)?([/?#].*)?$'

/** Is a focus round running now? */
export const isActive = (s, now) => !!s && typeof s.focusUntil === 'number' && s.focusUntil > now

/** The sites that wait: those not opened already in this round. */
export function waitingSites(s, now) {
  const open = (s.allowed || []).filter((a) => a.until > now).map((a) => a.site)
  return (s.wait || []).filter((site) => isSite(site) && !open.includes(site) && !(s.block || []).includes(site))
}

/**
 * The redirect rules for now: blocked sites go to blocked.html, sites that
 * wait go to wait.html; the original address travels after the "#".
 */
export function buildRules(s, now, pageUrl) {
  if (!isActive(s, now)) return []
  const rules = []
  let id = 1
  const add = (site, page, priority) =>
    rules.push({
      id: id++,
      priority,
      action: { type: 'redirect', redirect: { regexSubstitution: pageUrl(page) + '#\\0' } },
      condition: { regexFilter: siteRegex(site), isUrlFilterCaseSensitive: false, resourceTypes: ['main_frame'] },
    })
  for (const site of (s.block || []).filter(isSite)) add(site, 'blocked.html', 2)
  for (const site of waitingSites(s, now)) add(site, 'wait.html', 1)
  return rules
}
