// The sound when a pomodoro or a break ends, made with the Web Audio API (no
// sound file needed). You choose the tone, volume and how many times it plays
// in Options (setting `focusSound`). Browsers only allow sound after the user
// has clicked something, so `unlockSound()` is called from the Start and
// "Try it" buttons.
import type { FocusSound, SoundTone } from '../data/types'

let ctx: AudioContext | null = null

export const SOUND_TONES: SoundTone[] = ['chime', 'bell', 'soft', 'digital', 'off']
export const DEFAULT_FOCUS_SOUND: FocusSound = { tone: 'chime', volume: 60, repeat: 1 }

export function unlockSound(): void {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    ctx = null // no audio available: the timer still works silently
  }
}

/** The notes of each tone: [seconds after start, frequency in Hz, length in s, wave]. */
const TONES: Record<Exclude<SoundTone, 'off'>, [number, number, number, OscillatorType][]> = {
  // Three short rising tones (the original sound).
  chime: [
    [0, 880, 0.22, 'sine'],
    [0.25, 880, 0.22, 'sine'],
    [0.5, 1046, 0.22, 'sine'],
  ],
  // One long ringing note with an overtone.
  bell: [
    [0, 660, 1.4, 'sine'],
    [0, 1320, 0.9, 'sine'],
  ],
  // Two low, gentle notes.
  soft: [
    [0, 523, 0.5, 'triangle'],
    [0.45, 392, 0.7, 'triangle'],
  ],
  // Four quick beeps, like a digital watch.
  digital: [
    [0, 1568, 0.08, 'square'],
    [0.15, 1568, 0.08, 'square'],
    [0.3, 1568, 0.08, 'square'],
    [0.45, 1568, 0.08, 'square'],
  ],
}

/** Length of one play of a tone, in seconds (to space out repeats). */
const toneLength = (notes: [number, number, number, OscillatorType][]) => Math.max(...notes.map(([at, , len]) => at + len)) + 0.35

/** Plays the chosen sound (nothing for "off", or when audio isn't unlocked). */
export function playSound(sound: FocusSound = DEFAULT_FOCUS_SOUND): void {
  if (!ctx || sound.tone === 'off') return
  const notes = TONES[sound.tone] ?? TONES.chime
  const peak = Math.min(Math.max(sound.volume, 0), 100) / 100 * 0.5
  if (peak <= 0) return
  const each = toneLength(notes)
  const times = Math.min(Math.max(Math.round(sound.repeat), 1), 5)
  const start = ctx.currentTime + 0.02
  for (let r = 0; r < times; r++) {
    for (const [at, freq, len, wave] of notes) {
      const t0 = start + r * each + at
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = wave
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + len)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + len + 0.05)
    }
  }
}
