// Keyboard shortcuts (on a computer). Single keys, never while typing in a
// field or with a window open:
//   I Inicio · D Día · C Calendario · T Tareas · E Enfoque · S Estudios · G Progreso · P Planificar semana
//   ? this list
// The Calendar adds its own (H, N, V, Ctrl + ← / →) and any window with a
// "Borrar" button marked data-shortcut="delete" deletes with the Delete key.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../i18n'
import Modal from './Modal'

/** Key → screen. */
export const SCREEN_KEYS: Record<string, string> = { i: '/', d: '/day', c: '/calendar', t: '/tasks', e: '/focus', s: '/students', g: '/students?tab=progress', p: '/plan' }

/** True when a key press should be left alone: typing, a window open, or Ctrl/Alt/⌘ held. */
export function ignoreKey(e: KeyboardEvent, allowModal = false): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return true
  const el = e.target as HTMLElement | null
  if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return true
  return !allowModal && Boolean(document.querySelector('.modal'))
}

/** Opens the list (the sidebar's button). */
export const openShortcuts = () => window.dispatchEvent(new Event('open-shortcuts'))

export default function Shortcuts() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || ignoreKey(e)) return
      if (e.key === '?') {
        e.preventDefault()
        setOpen(true)
        return
      }
      if (e.shiftKey) return
      const to = SCREEN_KEYS[e.key.toLowerCase()]
      if (!to) return
      e.preventDefault()
      navigate(to)
    }
    const show = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('open-shortcuts', show)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('open-shortcuts', show)
    }
  }, [navigate])
  return open ? <ShortcutsList onClose={() => setOpen(false)} /> : null
}

function ShortcutsList({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const k = t.shortcuts
  const row = (keys: string[], what: string) => (
    <tr key={what}>
      <td className="shortcut-keys">
        {keys.map((x, i) => (
          <span key={x}>
            {i > 0 && ' '}
            <kbd>{x}</kbd>
          </span>
        ))}
      </td>
      <td>{what}</td>
    </tr>
  )
  return (
    <Modal title={k.title} onClose={onClose}>
      <p className="muted small-text">{k.intro}</p>
      <h3>{k.screens}</h3>
      <table className="shortcut-table">
        <tbody>
          {row(['I'], t.nav.home)}
          {row(['D'], t.nav.day)}
          {row(['C'], t.nav.calendar)}
          {row(['T'], t.nav.tasks)}
          {row(['E'], t.nav.focus)}
          {row(['S'], t.nav.students)}
          {row(['G'], `${t.nav.students} → ${t.students.tabs.progress}`)}
          {row(['P'], t.nav.plan)}
        </tbody>
      </table>
      <h3>{k.calendar}</h3>
      <table className="shortcut-table">
        <tbody>
          {row(['H'], k.today)}
          {row(['N'], k.newItem)}
          {row(['V'], k.view)}
          {row(['Ctrl', '→'], k.next)}
          {row(['Ctrl', '←'], k.prev)}
        </tbody>
      </table>
      <h3>{k.window}</h3>
      <table className="shortcut-table">
        <tbody>
          {row(['S'], k.save)}
          {row(['D'], k.delete)}
          {row([k.deleteKey], k.delete)}
        </tbody>
      </table>
      <h3>{k.other}</h3>
      <table className="shortcut-table">
        <tbody>
          {row(['Esc'], k.close)}
          {row(['?'], k.list)}
        </tbody>
      </table>
    </Modal>
  )
}
