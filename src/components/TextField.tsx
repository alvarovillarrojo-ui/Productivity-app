// A text input (or textarea) that saves when you leave the field or press
// Enter, instead of on every keystroke. Escape leaves the field and KEEPS
// what you wrote (decided with the owner).
import { useEffect, useState } from 'react'

interface Props {
  value: string
  onSave: (value: string) => void
  /** If true, an empty value is not saved (the old value comes back). */
  required?: boolean
  multiline?: boolean
  rows?: number
  placeholder?: string
  ariaLabel?: string
  className?: string
  autoFocus?: boolean
}

export default function TextField({ value, onSave, required, multiline, rows = 3, placeholder, ariaLabel, className, autoFocus }: Props) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])

  const commit = () => {
    const trimmed = text.trim()
    if (required && trimmed === '') return setText(value)
    if (trimmed !== value) onSave(trimmed)
  }

  const common = {
    value: text,
    placeholder,
    'aria-label': ariaLabel,
    className,
    autoFocus,
    onBlur: commit,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText(e.target.value),
  }

  return multiline ? (
    <textarea {...common} rows={rows} onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()} />
  ) : (
    <input
      {...common}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') e.currentTarget.blur()
      }}
    />
  )
}
