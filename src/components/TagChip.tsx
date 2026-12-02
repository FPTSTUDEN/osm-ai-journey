import { Icon } from './Icon'
import type { SceneChip } from '../providers/scenePhotos'

type TagChipProps = {
  chip: SceneChip
  onSelect: (chip: SceneChip) => void
  /** Chips on the photo show no count and no pressed state: one click switches the scene. */
  variant?: 'panel' | 'photo'
  /** A targeted photo search is filling in this selected chip's results. */
  loading?: boolean
}

export function TagChip({ chip, onSelect, variant = 'panel', loading = false }: TagChipProps) {
  const count = `${chip.count} photo${chip.count === 1 ? '' : 's'}`
  if (variant === 'photo') {
    return <button type="button" className="photo-chip" aria-label={`Show ${chip.label.toLocaleLowerCase()}, ${count}`} onClick={() => onSelect(chip)}>{chip.label}</button>
  }
  return (
    <button type="button" className={`tag-chip ${chip.selected ? 'tag-chip-selected' : ''}`} aria-pressed={chip.selected} aria-label={`${chip.label}, ${count}${loading ? ', updating photos' : ''}`} aria-busy={loading || undefined} onClick={() => onSelect(chip)}>
      {chip.selected && <Icon name="check" size={12} className="tag-chip-check" />}
      <span className="tag-chip-label">{chip.label}</span>
      {loading ? <span className="tag-chip-spinner" aria-hidden="true" /> : <span className="tag-chip-count" aria-hidden="true">{chip.count}</span>}
    </button>
  )
}
