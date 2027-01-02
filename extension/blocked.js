import { TEXT, clock, getState, hhmm, hostOf, leave, originalUrl } from './page.js'

const url = originalUrl()
const { state, offset } = await getState()
const t = TEXT[state?.lang === 'en' ? 'en' : 'es']
document.documentElement.lang = state?.lang === 'en' ? 'en' : 'es'
const until = state?.focusUntil || 0
const $ = (id) => document.getElementById(id)

$('title').textContent = t.blockedTitle
$('site').textContent = url ? hostOf(url) : ''
$('body').textContent = t.blockedBody(hhmm(until))
$('back').textContent = t.back
$('back').addEventListener('click', leave)

function tick() {
  const left = until - (Date.now() + offset)
  if (left <= 0) {
    $('clock').textContent = ''
    $('body').textContent = t.over
    if (url) location.replace(url)
    return
  }
  $('clock').textContent = t.left(clock(left))
  setTimeout(tick, 1000)
}
tick()
