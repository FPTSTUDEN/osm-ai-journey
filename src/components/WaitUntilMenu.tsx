import { useEffect, useId, useRef, useState } from 'react'
import { WAIT_TARGETS, WAIT_TARGET_LABELS, type WaitTarget } from '../providers/storyClock'
import { Icon } from './Icon'
import type { IconName } from './Icon'

type Props = {
  label: string
  onSelect: (target: WaitTarget) => void
  targets?: readonly WaitTarget[]
  buttonClassName?: string
  icon?: IconName
}

export function WaitUntilMenu({ label, onSelect, targets = WAIT_TARGETS, buttonClassName = 'wait-until-trigger', icon }: Props) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div className="wait-until-menu" ref={rootRef}>
      <button ref={triggerRef} type="button" className={buttonClassName} aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)}>
        {icon && <Icon name={icon} size={15} />}
        {label}
      </button>
      <div id={id} className="wait-until-options" role="group" aria-label="Wait until" hidden={!open}>
        {targets.map((target) => <button key={target} type="button" className="wait-until-option" onClick={() => {
          setOpen(false)
          triggerRef.current?.focus()
          onSelect(target)
        }}>Wait until {WAIT_TARGET_LABELS[target]}</button>)}
      </div>
    </div>
  )
}
