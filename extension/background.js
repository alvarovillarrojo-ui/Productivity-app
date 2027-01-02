// The extension's worker: keeps the redirect rules in step with MyLife's focus
// round. Everything stays in this browser (chrome.storage.local).
import { buildRules, isActive, isSite, siteMatches } from './rules.js'

const APP_URLS = ['http://localhost:5180/', 'https://alvarovillarrojo-ui.github.io/Productivity-app/']
const pageUrl = (page) => chrome.runtime.getURL(page)

async function load() {
  return (await chrome.storage.local.get('state')).state || null
}

async function save(state) {
  await chrome.storage.local.set({ state })
}

/** Puts the rules in place (or removes them) and sends open blocked tabs away. */
async function apply() {
  const s = await load()
  const now = Date.now()
  const rules = buildRules(s, now, pageUrl)
  const old = await chrome.declarativeNetRequest.getDynamicRules()
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: old.map((r) => r.id), addRules: rules })
  if (isActive(s, now)) {
    await chrome.alarms.create('focus-end', { when: s.focusUntil + 1000 })
    // Tabs already open on a blocked site.
    const tabs = await chrome.tabs.query({})
    for (const tab of tabs) {
      if (!tab.id || !tab.url || !/^https?:/.test(tab.url)) continue
      let host = ''
      try {
        host = new URL(tab.url).hostname
      } catch {
        continue
      }
      if ((s.block || []).some((site) => siteMatches(host, site))) {
        await chrome.tabs.update(tab.id, { url: pageUrl('blocked.html') + '#' + tab.url })
      }
    }
  } else {
    await chrome.alarms.clear('focus-end')
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  ;(async () => {
    const fromApp = !!sender.tab && APP_URLS.some((u) => (sender.url || '').startsWith(u))
    const fromPage = (sender.url || '').startsWith(chrome.runtime.getURL(''))
    if (msg?.type === 'mylife-focus' && fromApp) {
      const old = await load()
      const now = Date.now()
      const clean = (list) => (Array.isArray(list) ? list.filter(isSite) : [])
      await save({
        focusUntil: typeof msg.focusUntil === 'number' ? msg.focusUntil : null,
        block: clean(msg.block),
        wait: clean(msg.wait),
        waitSeconds: Math.min(300, Math.max(3, Number(msg.waitSeconds) || 15)),
        lang: msg.lang === 'en' ? 'en' : 'es',
        // Sites opened after waiting stay open until their round ends.
        allowed: ((old && old.allowed) || []).filter((a) => a.until > now),
      })
      await apply()
      reply({ ok: true })
    } else if (msg?.type === 'get' && fromPage) {
      reply({ state: await load(), now: Date.now() })
    } else if (msg?.type === 'allow' && fromPage) {
      const s = await load()
      if (isActive(s, Date.now()) && (s.wait || []).includes(msg.site)) {
        s.allowed = [...(s.allowed || []), { site: msg.site, until: s.focusUntil }]
        await save(s)
        await apply()
      }
      reply({ ok: true })
    } else {
      reply({ ok: false })
    }
  })()
  return true
})

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'focus-end') void apply()
})
chrome.runtime.onStartup.addListener(() => void apply())
chrome.runtime.onInstalled.addListener(() => void apply())
