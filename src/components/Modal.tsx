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
      // Delete key = the window's "Borrar" button (it still asks first), not while typing.
      if (e.key === 'Delete' && !ignoreKey(e, true)) {
        const del = document.querySelector<HTMLButtonElement>('.modal [data-shortcut="delete"]')
        if (del) {
          e.preventDefault()
          del.click()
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
