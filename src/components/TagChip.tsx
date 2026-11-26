import { Icon } from './Icon'

type TagChipProps = {
  kind: 'setting' | 'time' | 'weather' | 'season' | 'detail'
  value: string
  label: string
  count: number
  selected: boolean
  onSelect: (chip: { kind: TagChipProps['kind']; value: string }) => void
}

export function TagChip({ kind, value, label, count, selected, onSelect }: TagChipProps) {
  const ariaLabel = `${label}, ${count} photo${count === 1 ? '' : 's'}`
  return (
    <button type="button" className={`tag-chip ${selected ? 'tag-chip-selected' : ''}`} aria-pressed={selected} aria-label={ariaLabel} onClick={() => onSelect({ kind, value })}>
      <span className="tag-chip-label">{label}</span>
      <span className="tag-chip-count">{count}</span>
      {selected && <Icon name="check" size={12} className="tag-chip-check" aria-hidden="true" />}
    </button>
  )
}
