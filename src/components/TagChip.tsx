import { Icon } from './Icon'
import type { CSSProperties } from 'react'
import type { SceneChip } from '../providers/scenePhotos'

type TagChipProps = {
  chip: SceneChip
  onSelect: (chip: SceneChip) => void
  /** Chips on the photo show no count and no pressed state: one click switches the scene. */
  variant?: 'panel' | 'photo'
  /** A targeted photo search is filling in this selected chip's results. */
  loading?: boolean
  /** The companion's colour, shown as a dot on chips the model suggested. */
  companionColor?: string
}

export function TagChip({ chip, onSelect, variant = 'panel', loading = false, companionColor }: TagChipProps) {
  const count = `${chip.count} photo${chip.count === 1 ? '' : 's'}`
  const companionChip = chip.companionSuggested && Boolean(companionColor)
  if (variant === 'photo') {
    return (
      <button type="button" className="photo-chip" aria-label={`Show ${chip.label.toLocaleLowerCase()}, ${count}`} style={{ '--chip-companion-color': companionColor } as CSSProperties} onClick={() => onSelect(chip)}>
        {companionChip && <span className="chip-companion-dot" aria-hidden="true" />}
        {chip.label}
      </button>
    )
  }
  return (
    <button type="button" className={`tag-chip ${chip.selected ? 'tag-chip-selected' : ''}`} aria-pressed={chip.selected} aria-label={`${chip.label}, ${count}${loading ? ', updating photos' : ''}`} aria-busy={loading || undefined} style={{ '--chip-companion-color': companionColor } as CSSProperties} onClick={() => onSelect(chip)}>
      {companionChip && <span className="chip-companion-dot" aria-hidden="true" />}
      {chip.selected && <Icon name="check" size={12} className="tag-chip-check" />}
      <span className="tag-chip-label">{chip.label}</span>
      {loading ? <span className="tag-chip-spinner" aria-hidden="true" /> : <span className="tag-chip-count" aria-hidden="true">{chip.count}</span>}
    </button>
  )
}
