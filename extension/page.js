// Shared by blocked.html and wait.html.
export const TEXT = {
  es: {
    blockedTitle: 'Estás en Enfoque',
    blockedBody: (time) => `Esta web está bloqueada hasta que acabe el pomodoro, a las ${time}.`,
    left: (c) => `Quedan ${c}`,
    waitTitle: '¿Seguro que lo necesitas ahora?',
    waitBody: 'Estás en un pomodoro. Si aún quieres entrar, espera a que acabe la cuenta atrás.',
    waitHidden: 'La cuenta atrás solo avanza con esta pestaña a la vista.',
    enter: 'Entrar',
    back: 'Volver a lo mío',
    over: 'El pomodoro ha terminado.',
  },
  en: {
    blockedTitle: 'You are in Focus',
    blockedBody: (time) => `This site is blocked until the focus round ends, at ${time}.`,
    left: (c) => `${c} left`,
    waitTitle: 'Do you really need it now?',
    waitBody: 'You are in a focus round. If you still want to go in, wait for the countdown to end.',
    waitHidden: 'The countdown only moves while this tab is in view.',
    enter: 'Go in',
    back: 'Back to work',
    over: 'The focus round has ended.',
  },
}

/** The address the visit was going to (after the "#"), only http(s). */
export function originalUrl() {
  const url = location.hash.slice(1)
  return /^https?:\/\//i.test(url) ? url : null
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export async function getState() {
  const r = await chrome.runtime.sendMessage({ type: 'get' })
  return { state: r?.state || null, offset: (r?.now || Date.now()) - Date.now() }
}

export const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const hhmm = (ts) => {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function leave() {
  if (history.length > 1) history.back()
  else window.close()
}
