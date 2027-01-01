'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

export type Option = readonly [value: string, label: string]

export function SelectionMenu({ label, value, options, onChange, placeholder = 'Choose an option', inline = false }: {
  label: string
  value: string
  options: readonly Option[]
  onChange: (value: string) => void
  placeholder?: string
  inline?: boolean
}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const selected = options.findIndex(option => option[0] === value)
  const current = options[selected]?.[1] ?? placeholder

  function position() {
    if (!trigger.current || !menu.current) return
    const anchor = trigger.current.getBoundingClientRect()
    const popup = menu.current
    const edge = 8
    const gap = 6
    const width = Math.min(Math.max(anchor.width, 180), document.documentElement.clientWidth - 2 * edge)
    const below = window.innerHeight - anchor.bottom - gap - edge
    const above = anchor.top - gap - edge
    popup.style.width = width + 'px'
    popup.style.left = Math.max(edge, Math.min(anchor.left, document.documentElement.clientWidth - width - edge)) + 'px'
    const flip = below < Math.min(popup.scrollHeight, 288) && above > below
    popup.style.maxHeight = Math.max(0, Math.min(288, flip ? above : below)) + 'px'
    popup.style.top = (flip ? anchor.top - gap - popup.offsetHeight : anchor.bottom + gap) + 'px'
  }

  useEffect(() => {
    if (!open) return
    function reposition(event: Event) {
      if (event.target !== menu.current) position()
    }
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    return () => {
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    }
  }, [open])

  function focusOption(index: number) {
    const option = menu.current?.querySelectorAll<HTMLButtonElement>('[role=option]')[index]
    option?.focus({ preventScroll: true })
    option?.scrollIntoView({ block: 'nearest' })
  }

  function show(fallback = 0) {
    if (!menu.current || menu.current.matches(':popover-open')) return
    menu.current.showPopover()
    position()
    focusOption(selected < 0 ? fallback : selected)
  }

  function close() {
    menu.current?.hidePopover()
    trigger.current?.focus({ preventScroll: true })
  }

  function select(key: string) {
    close()
    if (key !== value) onChange(key)
  }

  function onMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault()
      close()
      return
    }
    const index = Array.from(menu.current?.querySelectorAll('[role=option]') ?? []).indexOf(event.target as Element)
    if ((event.key === 'Enter' || event.key === ' ') && index >= 0) {
      event.preventDefault()
      select(options[index][0])
      return
    }
    let next: number
    switch (event.key) {
      case 'ArrowDown': next = (index + 1) % options.length; break
      case 'ArrowUp': next = (index - 1 + options.length) % options.length; break
      case 'Home': next = 0; break
      case 'End': next = options.length - 1; break
      default: return
    }
    event.preventDefault()
    focusOption(next)
  }

  return (
    <div className={inline ? 'selection inline-selection' : 'selection'}>
      <span className="control-label" id={id + '-label'}>{label}</span>
      <button
        className="selection-trigger" type="button" ref={trigger} title={current}
        aria-labelledby={id + '-label ' + id + '-value'} aria-haspopup="listbox"
        aria-expanded={open} aria-controls={id}
        onClick={() => menu.current?.matches(':popover-open') ? close() : show()}
        onKeyDown={event => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
          event.preventDefault()
          show(event.key === 'ArrowUp' ? options.length - 1 : 0)
        }}
      >
        <span id={id + '-value'}>{current}</span>
        <svg className="chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
      </button>
      <div
        ref={menu} id={id} className="selection-menu" popover="auto" role="listbox"
        aria-labelledby={id + '-label'} onToggle={event => setOpen(event.newState === 'open')} onKeyDown={onMenuKey}
      >
        {options.map(([key, text]) => (
          <button key={key} type="button" role="option" aria-selected={key === value} tabIndex={-1}
            onClick={() => select(key)}>
            <span>{text}</span>
            {key === value && <svg className="chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8 3 3 7-7" /></svg>}
          </button>
        ))}
      </div>
    </div>
  )
}
