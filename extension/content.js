// Runs only inside the MyLife pages. MyLife posts, in its own page, until when
// the focus round runs and which sites to stop; this passes it to the
// extension and answers so MyLife knows the extension is installed.
const VERSION = chrome.runtime.getManifest().version

const answer = (hello) => window.postMessage({ type: 'mylife-focus-ext', version: VERSION, hello }, location.origin)

window.addEventListener('message', (e) => {
  if (e.source !== window || e.origin !== location.origin) return
  const d = e.data
  if (!d || d.type !== 'mylife-focus') return
  chrome.runtime
    .sendMessage({
      type: 'mylife-focus',
      focusUntil: typeof d.focusUntil === 'number' ? d.focusUntil : null,
      block: Array.isArray(d.block) ? d.block : [],
      wait: Array.isArray(d.wait) ? d.wait : [],
      waitSeconds: typeof d.waitSeconds === 'number' ? d.waitSeconds : 15,
      lang: d.lang === 'en' ? 'en' : 'es',
    })
    .then(() => answer(false))
    .catch(() => {})
})

answer(true)
