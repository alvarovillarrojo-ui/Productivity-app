// Blocking distracting websites during a focus round (decided with the owner).
//
// MyLife cannot block other websites itself (a web page may not). A small
// Chrome/Edge extension (folder `extension/` of the project) does it: this app
// tells it, by a window message, until when the focus round runs and which
// sites to block or make you wait for. Nothing leaves the computer.
import type { FocusState } from './focus'

export interface FocusBlockSettings {
  /** Sites that don't open during a focus round. */
  block: string[]
  /** Sites that open only after a countdown. */
  wait: string[]
  /** Seconds of that countdown. */
  waitSeconds: number
}

export const DEFAULT_FOCUS_BLOCK: FocusBlockSettings = { block: [], wait: [], waitSeconds: 15 }

/** The message MyLife posts in its own page for the extension. */
export interface FocusBlockMessage {
  type: 'mylife-focus'
  /** When the running focus round ends (ms since 1970), or null = nothing blocked. */
  focusUntil: number | null
  block: string[]
  wait: string[]
  waitSeconds: number
  lang: string
}

/** The extension answers with this (so Options can say it is connected). */
export const EXTENSION_HELLO = 'mylife-focus-ext'

/**
 * "https://www.YouTube.com/watch?v=1" → "youtube.com". Returns null when it is
 * not a web address. A site also covers its subdomains (m.youtube.com).
 */
export function normalizeSite(input: string): string | null {
  let s = input.trim().toLowerCase()
  if (!s) return null
  s = s.replace(/^[a-z]+:\/\//, '') // protocol
  s = s.replace(/^[^@/]*@/, '') // user@
  s = s.split(/[/?#]/)[0] // path
  s = s.replace(/:\d+$/, '') // port
  s = s.replace(/^www\./, '').replace(/\.$/, '')
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)) return null
  if (s.split('.').some((part) => part === '' || part.startsWith('-') || part.endsWith('-'))) return null
  return s
}

/** One site per line (or separated by commas/spaces): cleaned, without repeats. */
export function parseSiteList(text: string): string[] {
  const out: string[] = []
  for (const piece of text.split(/[\s,;]+/)) {
    const site = normalizeSite(piece)
    if (site && !out.includes(site)) out.push(site)
  }
  return out
}

/** Keeps a saved setting sane (old or hand-edited backups). */
export function cleanFocusBlock(raw: Partial<FocusBlockSettings> | null | undefined): FocusBlockSettings {
  const list = (v: unknown) => (Array.isArray(v) ? parseSiteList(v.filter((x) => typeof x === 'string').join('\n')) : [])
  const block = list(raw?.block)
  // A site in both lists is simply blocked.
  const wait = list(raw?.wait).filter((s) => !block.includes(s))
  const secs = typeof raw?.waitSeconds === 'number' && Number.isFinite(raw.waitSeconds) ? Math.round(raw.waitSeconds) : DEFAULT_FOCUS_BLOCK.waitSeconds
  return { block, wait, waitSeconds: Math.min(300, Math.max(3, secs)) }
}

/**
 * What to tell the extension now: sites are blocked only while a focus round
 * RUNS (not in a break, not paused, not waiting to start).
 */
export function focusBlockMessage(state: FocusState | null, settings: FocusBlockSettings, lang: string, now: number): FocusBlockMessage {
  const running = state !== null && state.phase === 'focus' && state.endsAt !== null && state.endsAt > now
  const clean = cleanFocusBlock(settings)
  return { type: 'mylife-focus', focusUntil: running ? state.endsAt : null, block: clean.block, wait: clean.wait, waitSeconds: clean.waitSeconds, lang }
}
