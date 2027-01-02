import { TEXT, getState, hostOf, leave, originalUrl } from './page.js'

const url = originalUrl()
const { state, offset } = await getState()
const t = TEXT[state?.lang === 'en' ? 'en' : 'es']
document.documentElement.lang = state?.lang === 'en' ? 'en' : 'es'
const $ = (id) => document.getElementById(id)
const host = url ? hostOf(url) : ''
const site = (state?.wait || []).find((s) => host === s || host.endsWith('.' + s)) || null
const active = !!state?.focusUntil && state.focusUntil > Date.now() + offset

if (!url) {
  leave()
} else if (!active || !site) {
  location.replace(url)
} else {
  $('title').textContent = t.waitTitle
  $('site').textContent = host
  $('body').textContent = t.waitBody
  $('hint').textContent = t.waitHidden
  $('back').textContent = t.back
  $('enter').textContent = t.enter
  $('back').addEventListener('click', leave)
  $('enter').addEventListener('click', async () => {
    $('enter').disabled = true
    await chrome.runtime.sendMessage({ type: 'allow', site })
    location.replace(url)
  })

  // Counts down only while the tab is in view.
  let left = Math.max(3, Number(state.waitSeconds) || 15)
  const show = () => {
    $('clock').textContent = String(left)
    if (left <= 0) {
      $('clock').textContent = ''
      $('enter').disabled = false
      $('enter').focus()
    }
  }
  show()
  const timer = setInterval(() => {
    if (document.visibilityState !== 'visible') return
    left -= 1
    show()
    if (left <= 0) clearInterval(timer)
  }, 1000)
}
