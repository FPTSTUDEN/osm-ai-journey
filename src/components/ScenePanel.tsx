import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { TagChip } from './TagChip'
import { SegmentedControl } from './SegmentedControl'
import type { SceneState } from '../hooks/useScene'
import type { Place, SceneChanges } from '../types/domain'
import { SCENE_KEYWORDS } from '../providers/sceneTags'
import type { SceneSearchScope } from '../providers/photos'

type ScenePanelProps = {
  scene: SceneState
  place: Place
  sceneNumber: number
  sceneChanges: SceneChanges
  onSceneChangesChange: (value: SceneChanges) => void
  onClose: () => void
  companionName: string
  /** The companion's colour, used for model-sourced chips and suggestion cards. */
  companionColor?: string
}

const VISIBLE_CHIPS = 6
const SCENE_CHANGES: Array<{ value: SceneChanges; label: string }> = [
  { value: 'automatic', label: 'Automatic' },
  { value: 'ask-me', label: 'Ask me' },
  { value: 'only-when-i-choose', label: 'Only when I choose' },
]
const SCENE_WORDS = Object.keys(SCENE_KEYWORDS)

function distanceText(meters: number | undefined) {
  if (meters === undefined) return 'Distance unknown'
  if (meters > 500) return `Similar place, ${meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`} away`
  return `Taken ${Math.round(meters)} m away`
}

/** The Scene panel in the right panel slot: current photo, chips, suggestion cards, search and controls. */
export function ScenePanel({ scene, place, sceneNumber, sceneChanges, onSceneChangesChange, onClose, companionName, companionColor }: ScenePanelProps) {
  const [showAllChips, setShowAllChips] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => { headingRef.current?.focus() }, [])
  // Escape closes this panel first (capture phase, before the story panels' own Escape handler), and focus goes
  // back to the scene label that opened it.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      onClose()
      window.requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.scene-label-button')?.focus())
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose])
  const chips = showAllChips ? scene.chips : scene.chips.slice(0, VISIBLE_CHIPS)
  const scopes: Array<{ value: SceneSearchScope; label: string }> = [
    { value: 'here', label: 'Here' },
    { value: 'nearby', label: 'Nearby' },
    { value: 'area', label: place.city ? `Anywhere in ${place.city}` : 'Wider area' },
  ]
  const current = scene.photo
  const number = String(sceneNumber).padStart(2, '0')

  return (
    <aside id="scene-panel" className="story-dock-panel destination-dock-panel scene-panel story-panel-open" role="complementary" aria-labelledby="scene-panel-heading">
      <div className="story-dock-header">
        <div><p className="eyebrow">Scene {number} · {place.name}</p><h3 id="scene-panel-heading" ref={headingRef} tabIndex={-1}>Scene</h3></div>
        <button className="scene-lock-button" type="button" aria-pressed={scene.locked} onClick={scene.toggleLock} title={scene.locked ? 'Unlock scene' : 'Lock scene'} aria-label={scene.locked ? 'Unlock scene' : 'Lock scene'}><Icon name="lock" size={15} /></button>
        <button className="close-button" type="button" onClick={onClose} aria-label="Close scene panel">×</button>
      </div>

      <div className="scene-panel-body">
        {current ? <div className="scene-now">
          <img src={current.thumbnailUrl} alt={current.description ?? current.title} />
          <div>
            <b>{current.title.replace(/\.(jpe?g|png|webp)$/i, '')}</b>
            <small>{distanceText(current.distanceMeters)} · <a href={current.sourceUrl} target="_blank" rel="noreferrer">source</a></small>
          </div>
        </div> : <p className="scene-panel-empty">No nearby photos yet. Describe a scene below to search for one.</p>}

        {scene.chips.length > 0 && <>
          <p className="eyebrow scene-panel-heading">Refine</p>
          <div className="scene-chips" role="group" aria-label="Scene tags">
            {chips.map((chip) => <TagChip key={`${chip.kind}-${chip.value}`} chip={chip} loading={scene.loadingChip === chip.value} onSelect={(selected) => scene.toggleRefine(selected.value)} companionColor={companionColor} />)}
            {scene.chips.length > VISIBLE_CHIPS && <button type="button" className="tag-chip tag-chip-more" aria-expanded={showAllChips} onClick={() => setShowAllChips((open) => !open)}>{showAllChips ? 'Fewer' : `More (${scene.chips.length - VISIBLE_CHIPS})`}</button>}
          </div>
        </>}

        {scene.cards.length > 0 && <>
          <p className="eyebrow scene-panel-heading">Suggestions <span className="scene-panel-count" aria-live="polite">{scene.cards.length} {scene.cards.length === 1 ? 'scene' : 'scenes'}</span></p>
          <div className="scene-cards" aria-busy={scene.refinementLoading || undefined}>
            {scene.cards.map((card) => (
              <button key={card.photo.id} type="button" className="scene-card" onClick={() => scene.pickCard(card)} aria-label={`${card.label}, ${card.source.toLocaleLowerCase()}`}>
                <img src={card.photo.thumbnailUrl} alt="" loading="lazy" />
                <b>{card.label}</b>
                <small style={{ color: card.source === 'Companion suggests' ? companionColor : undefined }}>{card.source}</small>
              </button>
            ))}
          </div>
          {scene.refinementLoading && <p className="scene-panel-empty scene-refine-loading" role="status">Updating scene suggestions…</p>}
        </>}
        {scene.notice && <p className="scene-panel-empty" role="status">{scene.notice}</p>}

        <p className="eyebrow scene-panel-heading"><label htmlFor="scene-describe">Describe a scene</label></p>
        <form className="scene-describe" onSubmit={(event) => { event.preventDefault(); void scene.describe() }}>
          <Icon name="search" size={15} />
          <input id="scene-describe" list="scene-words" value={scene.searchQuery} onChange={(event) => scene.setSearchQuery(event.target.value)} placeholder="e.g. rooftop view, rainy street" />
          <datalist id="scene-words">{SCENE_WORDS.map((word) => <option key={word} value={word} />)}</datalist>
          <button type="submit" disabled={!scene.searchQuery.trim() || scene.search.state === 'loading'}>Search</button>
        </form>
        <SegmentedControl label="Search area" options={scopes} value={scene.searchScope} onChange={scene.setSearchScope} />
        {scene.search.state !== 'idle' && <div className="scene-results">
          {scene.search.state === 'loading' && <p className="scene-panel-empty" role="status">Searching Wikimedia Commons…</p>}
          {scene.search.message && <p className="scene-panel-empty" role="status">{scene.search.message}</p>}
          {scene.search.state === 'ready' && !scene.search.results.length && <p className="scene-panel-empty" role="status">No photos for “{scene.search.words}”. Try a wider area.</p>}
          {scene.search.results.length > 0 && <div className="scene-result-grid">
            {scene.search.results.map((photo) => <button key={photo.id} type="button" onClick={() => scene.pickSearchResult(photo)} aria-label={`${photo.title}, ${distanceText(photo.distanceMeters)}`}><img src={photo.thumbnailUrl} alt="" loading="lazy" /></button>)}
          </div>}
        </div>}

        <div className="scene-controls">
          <button type="button" onClick={scene.anotherPhoto} disabled={scene.pool.length < 2}><Icon name="refresh" size={14} />Another photo</button>
          <button type="button" onClick={scene.hideCurrent} disabled={!current}><Icon name="eyeoff" size={14} />Not this one</button>
        </div>

        <p className="eyebrow scene-panel-heading" id="scene-changes-label">Scene changes</p>
        <SegmentedControl labelledBy="scene-changes-label" options={SCENE_CHANGES} value={sceneChanges} onChange={onSceneChangesChange} />
        <p className="scene-panel-note">{sceneChanges === 'automatic' ? `Your messages, the clock and the weather change the scene straight away. ${companionName} follows your choice.` : sceneChanges === 'ask-me' ? 'Suggestions appear over the photo; nothing changes until you choose.' : 'Only your picks and actions change the scene.'}</p>
      </div>

      {scene.undo && <div className="scene-undo" role="status">Hidden for this place · <button type="button" onClick={scene.undoHide}>Undo</button><button type="button" className="scene-undo-close" aria-label="Dismiss" onClick={scene.clearUndo}>×</button></div>}
    </aside>
  )
}
