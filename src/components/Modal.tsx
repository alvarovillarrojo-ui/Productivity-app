// A simple pop-up window. Closes with Escape, the × button or a click on the
// dark background.
import { useEffect, type ReactNode } from 'react'
import { ignoreKey } from './Shortcuts'

export default function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Inside a text box (notes, a title…), Escape only leaves the box (what you wrote stays); a second Escape closes.
        const el = e.target as HTMLElement | null
        if (el && (el.tagName === 'TEXTAREA' || el.isContentEditable || (el instanceof HTMLInputElement && ['text', 'search', ''].includes(el.type)))) {
          el.blur()
          return
        }
        onClose()
      }
      // Not while typing (click outside the box first). The top window if there are two.
      if (e.repeat || ignoreKey(e, true)) return
      const top = [...document.querySelectorAll<HTMLElement>('.modal')].at(-1)
      if (!top) return
      const key = e.key.toLowerCase()
      // Supr or D = the window's "Borrar" button (it still asks first).
      if (e.key === 'Delete' || (key === 'd' && !e.shiftKey)) {
        const del = top.querySelector<HTMLButtonElement>('[data-shortcut="delete"]')
        if (del && !del.disabled) {
          e.preventDefault()
          del.click()
        }
      }
      // S = save: the window's "Guardar" button, else its main button.
      if (key === 's' && !e.shiftKey) {
        const save =
          top.querySelector<HTMLButtonElement>('[data-shortcut="save"]:not(:disabled)') ??
          top.querySelector<HTMLButtonElement>('.btn.primary:not(:disabled)')
        if (save) {
          e.preventDefault()
          save.click()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal card stack${wide ? ' modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="row spread">
          <h2>{title}</h2>
          <button className="link modal-close" aria-label="×" onClick={onClose}>
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
