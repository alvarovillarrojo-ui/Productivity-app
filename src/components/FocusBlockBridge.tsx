// Tells the MyLife browser extension (folder `extension/`) until when a focus
// round runs and which sites to stop (logic/focusBlock.ts). Always mounted once.
// The message stays inside this page; the extension reads it here.
import { useEffect, useState } from 'react'
import * as repo from '../data/repo'
import { useLive } from '../data/useLive'
import { useI18n } from '../i18n'
import { cleanFocusBlock, DEFAULT_FOCUS_BLOCK, EXTENSION_HELLO, focusBlockMessage, type FocusBlockSettings } from '../logic/focusBlock'
import { useFocusState } from './FocusRunner'

export function useFocusBlock(): FocusBlockSettings {
  return useLive(async () => cleanFocusBlock(await repo.getSetting('focusBlock')), [], DEFAULT_FOCUS_BLOCK)
}

let extensionSeen = false
const listeners = new Set<() => void>()

/** True once the extension has answered in this tab. */
export function useExtensionConnected(): boolean {
  const [seen, setSeen] = useState(extensionSeen)
  useEffect(() => {
    const on = () => setSeen(true)
    listeners.add(on)
    return () => {
      listeners.delete(on)
    }
  }, [])
  return seen
}

export default function FocusBlockBridge() {
  const { lang } = useI18n()
  const state = useFocusState()
  const settings = useFocusBlock()
  const [ping, setPing] = useState(0)

  // The extension says hello when it loads (and answers each message).
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== location.origin) return
      if (e.data?.type !== EXTENSION_HELLO) return
      if (!extensionSeen) {
        extensionSeen = true
        listeners.forEach((l) => l())
      }
      if (e.data.hello) setPing((n) => n + 1)
    }
    window.addEventListener('message', onMessage)
    const timer = setInterval(() => setPing((n) => n + 1), 30_000)
    return () => {
      window.removeEventListener('message', onMessage)
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    window.postMessage(focusBlockMessage(state, settings, lang, Date.now()), location.origin)
  }, [state, settings, lang, ping])

  return null
}
