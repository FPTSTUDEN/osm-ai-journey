import { useRef, type KeyboardEvent } from 'react'

type SegmentedControlProps<T extends string> = {
  options: ReadonlyArray<{ value: T; label: string }>
  value: T
  onChange: (value: T) => void
  label?: string
  labelledBy?: string
}

/**
 * A radio group drawn as segments. Only the selected option is in the tab order; arrow keys, Home and End move
 * between options and select them, as with native radio buttons.
 */
export function SegmentedControl<T extends string>({ options, value, onChange, label, labelledBy }: SegmentedControlProps<T>) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const current = Math.max(0, options.findIndex((option) => option.value === value))

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = options.length - 1
    const next = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? (index === last ? 0 : index + 1)
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? (index === 0 ? last : index - 1)
        : event.key === 'Home' ? 0
          : event.key === 'End' ? last
            : null
    if (next === null) return
    event.preventDefault()
    // Stop the story's own arrow-key handling (Novel mode steps through the story with left and right).
    event.stopPropagation()
    onChange(options[next].value)
    buttons.current[next]?.focus()
  }

  return (
    <div className="scene-segmented" role="radiogroup" aria-label={label} aria-labelledby={labelledBy}>
      {options.map((option, index) => (
        <button
          key={option.value}
          ref={(element) => { buttons.current[index] = element }}
          type="button"
          role="radio"
          aria-checked={index === current}
          tabIndex={index === current ? 0 : -1}
          onClick={() => onChange(option.value)}
          onKeyDown={(event) => onKeyDown(event, index)}
        >{option.label}</button>
      ))}
    </div>
  )
}
