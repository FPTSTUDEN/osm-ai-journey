import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { TagChip } from './TagChip'
import { SceneBanner } from './SceneBanner'
import { useScene } from '../hooks/useScene'
import type { Place, PlacePhoto, SceneChanges, SceneTag } from '../types/domain'

type ScenePanelProps = {
  open: boolean
  onClose: () => void
  sceneNumber: number
  sceneTag: SceneTag | undefined
  scenePhotoId: string | undefined
  setSceneTag: (tag: SceneTag | undefined) => void
  setScenePhotoId: (id: string | undefined) => void
  selectedPlace: Place | null
  photos: PlacePhoto[]
  sceneChanges: SceneChanges
  onSceneChangesChange: (value: SceneChanges) => void
  onPickPhoto: (photo: PlacePhoto) => void
}

export function ScenePanel({ open, onClose, sceneNumber, sceneTag, scenePhotoId, setSceneTag, setScenePhotoId, selectedPlace, photos, sceneChanges, onSceneChangesChange, onPickPhoto }: ScenePanelProps) {
  const { locked, chips, pickScene, pickChip, lockScene, unlockScene, hidePhoto, unhidePhoto, hiddenCount, isHidden } = useScene({
    sceneTag,
    scenePhotoId,
    setSceneTag,
    setScenePhotoId,
    selectedPlace,
    photos,
    sceneChanges,
    onSceneChangesChange: () => {},
  })
  const [searchQuery, setSearchQuery] = useState('')
  const [scope, setScope] = useState<'here' | 'nearby' | 'city'>('here')
  const [undo, setUndo] = useState<{ placeId: string; photoId: string; title: string } | null>(null)
  const [suggestions, setSuggestions] = useState<{ label: string; source: string; photo: PlacePhoto }[]>([])
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    panelRef.current?.focus()
  }, [open])

  const placeId = selectedPlace?.id ?? ''
  const currentPhoto = photos.find((photo) => photo.id === scenePhotoId) ?? photos[0]

  const handlePickPhoto = useCallback((photo: PlacePhoto) => {
    const tag: SceneTag = {}
    setSceneTag(tag)
    setScenePhotoId(photo.id)
    lockScene()
    onPickPhoto(photo)
  }, [setSceneTag, setScenePhotoId, lockScene, onPickPhoto])

  const handleNotThisOne = useCallback((photo: PlacePhoto) => {
    hidePhoto(placeId, photo.id)
    setUndo({ placeId, photoId: photo.id, title: photo.title })
    const next = photos.find((p) => p.id !== photo.id && !isHidden(placeId, p.id))
    if (next) handlePickPhoto(next)
  }, [placeId, hidePhoto, isHidden, photos, handlePickPhoto])

  const handleSceneChanges = useCallback((value: SceneChanges) => onSceneChangesChange(value), [onSceneChangesChange])

  const dismissUndo = useCallback(() => setUndo(null), [])

  if (!open) return null

  return (
    <section ref={panelRef} className="scene-panel" role="region" aria-label="Scene" aria-modal="true">
      <header className="scene-panel-header">
        <button type="button" className="scene-panel-close" onClick={onClose} aria-label="Close scene panel"><Icon name="stop" size={15} aria-hidden="true" /></button>
        <h2 className="scene-panel-title">Scene {String(sceneNumber).padStart(2, '0')}</h2>
      </header>

      {currentPhoto && (
        <div className="scene-panel-current">
          <img className="scene-panel-thumb" src={currentPhoto.thumbnailUrl} alt={currentPhoto.description ?? currentPhoto.title} />
          <div className="scene-panel-current-info">
            <div className="scene-panel-current-title">{currentPhoto.title}</div>
            {currentPhoto.distanceMeters != null && <div className="scene-panel-current-distance">Taken {currentPhoto.distanceMeters} m away</div>}
            <div className="scene-panel-current-attribution">{currentPhoto.author ?? 'Wikimedia Commons'} · {currentPhoto.license ?? ''}</div>
          </div>
          <button type="button" className="scene-panel-another" onClick={() => { const next = photos.find((p) => p.id !== scenePhotoId && !isHidden(placeId, p.id)); if (next) handlePickPhoto(next) }} aria-label="Another photo"><Icon name="map" size={14} /> Another photo</button>
        </div>
      )}

      <div className="scene-panel-chips">
        <span className="scene-panel-chips-label">Refine</span>
        <div className="scene-panel-chips-list">
          {chips.map((chip) => (
            <TagChip key={`${chip.kind}-${chip.value}`} kind={chip.kind} value={chip.value} label={chip.label} count={chip.count} selected={chip.selected} onSelect={pickChip} />
          ))}
          <button type="button" className="tag-chip tag-chip-more" onClick={onClose} aria-label="More scenes">More</button>
        </div>
      </div>

      <div className="scene-panel-suggestions">
        <span className="scene-panel-chips-label">Suggestions</span>
        <div className="scene-panel-suggestion-list">
          {suggestions.map((suggestion, index) => (
            <button key={index} type="button" className="scene-panel-suggestion" onClick={() => handlePickPhoto(suggestion.photo)} aria-label={`${suggestion.label} · ${suggestion.source}`}>
              <img className="scene-panel-suggestion-thumb" src={suggestion.photo.thumbnailUrl} alt="" />
              <div className="scene-panel-suggestion-text">
                <div className="scene-panel-suggestion-label">{suggestion.label}</div>
                <div className="scene-panel-suggestion-source">{suggestion.source}</div>
              </div>
            </button>
          ))}
          {suggestions.length === 0 && <p className="scene-panel-empty">No suggestions yet. Pick a chip or describe a scene.</p>}
        </div>
      </div>

      <div className="scene-panel-describe">
        <label className="scene-panel-describe-label">Describe a scene</label>
        <input className="scene-panel-describe-input" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="e.g. rooftop view, rainy street" />
        <div className="scene-panel-scope">
          <button type="button" className={`scene-panel-scope-btn ${scope === 'here' ? 'scene-panel-scope-btn-selected' : ''}`} onClick={() => setScope('here')}>Here (≤500 m)</button>
          <button type="button" className={`scene-panel-scope-btn ${scope === 'nearby' ? 'scene-panel-scope-btn-selected' : ''}`} onClick={() => setScope('nearby')}>Nearby (≤2 km)</button>
          <button type="button" className={`scene-panel-scope-btn ${scope === 'city' ? 'scene-panel-scope-btn-selected' : ''}`} onClick={() => setScope('city')}>Anywhere in city</button>
        </div>
      </div>

      <div className="scene-panel-controls">
        <button type="button" className="scene-panel-button" onClick={locked ? unlockScene : lockScene} aria-pressed={locked}>{locked ? 'Unlock scene' : 'Lock scene'}</button>
        <button type="button" className="scene-panel-button scene-panel-button-secondary" onClick={() => handleSceneChanges('automatic')}>Automatic</button>
        <button type="button" className={`scene-panel-button scene-panel-button-secondary ${sceneChanges === 'ask-me' ? 'scene-panel-button-selected' : ''}`} onClick={() => handleSceneChanges('ask-me')}>Ask me</button>
        <button type="button" className={`scene-panel-button scene-panel-button-secondary ${sceneChanges === 'only-when-i-choose' ? 'scene-panel-button-selected' : ''}`} onClick={() => handleSceneChanges('only-when-i-choose')}>Only when I choose</button>
      </div>

      {undo && (
        <div className="scene-panel-undo">
          Hidden “{undo.title}” for this place.
          <button type="button" className="scene-panel-undo-button" onClick={() => { unhidePhoto(undo.placeId, undo.photoId); dismissUndo() }}>Undo</button>
          <button type="button" className="scene-panel-undo-dismiss" onClick={dismissUndo} aria-label="Dismiss"><Icon name="stop" size={14} aria-hidden="true" /></button>
        </div>
      )}
    </section>
  )
}
