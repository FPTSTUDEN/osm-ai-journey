import { useEffect, useId, useRef, useState } from 'react'
import { MAP_LOOK_EFFECTS, MAP_LOOK_INFO, mapLookNotice } from '../providers/mapLook'
import type { MapLookState } from '../hooks/useMapLook'
import type { MapStyleState } from '../hooks/useMapStyle'
import { TRAVELLER_MARKERS, type TravellerMarker } from '../providers/mapStyle'
import { travellerMarkerMarkup } from './travellerMarker'
import { Icon } from './Icon'

const PHASE_LABEL = { dawn: 'dawn', day: 'daytime', dusk: 'dusk', night: 'night' } as const

/** One switch per map effect, each with its description and, when relevant, why it is not fully showing. */
export function MapLookControls({ mapLook, compact = false }: { mapLook: MapLookState; compact?: boolean }) {
  const idPrefix = useId()
  return <div className={`map-look-controls ${compact ? 'map-look-controls-compact' : ''}`}>
    <ul>
      {MAP_LOOK_EFFECTS.map((effect) => {
        const info = MAP_LOOK_INFO[effect]
        const on = mapLook.look[effect]
        const notice = on ? mapLookNotice(effect, mapLook.context) : null
        const id = `${idPrefix}-${effect}`
        return <li key={effect} className={notice ? 'has-notice' : ''}>
          <input id={id} type="checkbox" role="switch" checked={on} onChange={(event) => mapLook.set(effect, event.target.checked)} aria-describedby={`${id}-description`} />
          <label htmlFor={id}>{info.label}</label>
          <p id={`${id}-description`}>
            {info.description}
            {info.online && <> <span className="map-look-online">{info.online}</span></>}
            {effect === 'timeTint' && on && <> <span className="map-look-status">Now: {PHASE_LABEL[mapLook.phase]}.</span></>}
            {notice && <> <span className="map-look-status">{notice}</span></>}
          </p>
        </li>
      })}
    </ul>
    <button type="button" className="map-look-reset" onClick={mapLook.reset} disabled={!mapLook.customised}>Reset to defaults</button>
  </div>
}

const TRAVELLER_MARKER_LABELS: Record<TravellerMarker, string> = {
  pin: 'Pin',
  'pulsing-dot': 'Pulsing dot',
  'initial-token': 'Initial token',
  'direction-arrow': 'Direction arrow',
}

export function MapStyleControls({ mapStyle, motionEnabled, compact = false }: { mapStyle: MapStyleState; motionEnabled: boolean; compact?: boolean }) {
  const idPrefix = useId()
  const paused = mapStyle.style.travellerMarker === 'pulsing-dot' && !motionEnabled

  return <div className={`map-style-controls ${compact ? 'map-style-controls-compact' : ''}`}>
    <div className="map-style-group-heading">
      <div><h4>Traveller marker</h4>{mapStyle.travellerMarkerCustomised && <span className="map-style-customised">Customised</span>}</div>
      {mapStyle.travellerMarkerCustomised && <button type="button" className="map-look-reset" onClick={mapStyle.resetTravellerMarker}>Reset to defaults</button>}
    </div>
    <p className="map-style-description">Changes how your position appears on the map.</p>
    <fieldset className="map-style-picker">
      <legend className="sr-only">Traveller marker</legend>
      {TRAVELLER_MARKERS.map((marker) => <label key={marker} className={`map-style-choice ${mapStyle.style.travellerMarker === marker ? 'selected' : ''}`}>
        <input
          className="map-style-choice-input"
          type="radio"
          name={`${idPrefix}-traveller-marker`}
          value={marker}
          checked={mapStyle.style.travellerMarker === marker}
          aria-label={`Traveller marker: ${TRAVELLER_MARKER_LABELS[marker]}`}
          onChange={() => mapStyle.setTravellerMarker(marker)}
        />
        <span className="map-style-choice-content">
          <span className="map-style-picker-swatch" aria-hidden="true">
            <span className="map-style-picker-road" />
            <span className={`map-style-picker-marker traveller-map-marker--${marker}`} data-motion-enabled={motionEnabled} dangerouslySetInnerHTML={{ __html: travellerMarkerMarkup(marker) }} />
          </span>
          <span className="map-style-choice-label" aria-hidden="true">{TRAVELLER_MARKER_LABELS[marker]}</span>
        </span>
      </label>)}
    </fieldset>
    {paused && <p className="map-style-notice" role="status">Paused: motion is off.</p>}
  </div>
}

/** The Layers button in the map header and its popover. Escape or a click outside closes it. */
export function MapLayersButton({ mapLook, mapStyle, motionEnabled }: { mapLook: MapLookState; mapStyle: MapStyleState; motionEnabled: boolean }) {
  const [open, setOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'look' | 'style'>('look')
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const lookTabRef = useRef<HTMLButtonElement>(null)
  const styleTabRef = useRef<HTMLButtonElement>(null)
  const popoverId = useId()
  const lookTabId = `${popoverId}-look-tab`
  const styleTabId = `${popoverId}-style-tab`
  const panelId = `${popoverId}-panel`

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  return <div className="map-layers" ref={rootRef} onKeyDown={(event) => {
    // Handled here so the global Escape handler does not also close the map panel.
    if (event.key !== 'Escape' || !open) return
    event.stopPropagation()
    event.nativeEvent.stopImmediatePropagation()
    setOpen(false)
    buttonRef.current?.focus()
  }}>
    <button ref={buttonRef} type="button" className="map-size-button map-layers-button" aria-expanded={open} aria-controls={popoverId} aria-label="Map style" title="Map style" onClick={() => setOpen((value) => !value)}><Icon name="layers" size={15} /></button>
    {open && <div id={popoverId} className="map-layers-popover" role="dialog" aria-label="Map settings">
      <div className="map-layers-tabs" role="tablist" aria-label="Map settings">
        <button ref={lookTabRef} id={lookTabId} type="button" role="tab" aria-selected={activeTab === 'look'} aria-controls={panelId} tabIndex={activeTab === 'look' ? 0 : -1} onClick={() => setActiveTab('look')} onKeyDown={(event) => {
          if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
          event.preventDefault()
          setActiveTab('style')
          styleTabRef.current?.focus()
        }}>Look</button>
        <button ref={styleTabRef} id={styleTabId} type="button" role="tab" aria-selected={activeTab === 'style'} aria-controls={panelId} tabIndex={activeTab === 'style' ? 0 : -1} onClick={() => setActiveTab('style')} onKeyDown={(event) => {
          if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
          event.preventDefault()
          setActiveTab('look')
          lookTabRef.current?.focus()
        }}>Style</button>
      </div>
      <div id={panelId} role="tabpanel" aria-labelledby={activeTab === 'look' ? lookTabId : styleTabId}>
        {activeTab === 'look' ? <><p className="eyebrow">Map look</p><MapLookControls mapLook={mapLook} compact /></> : <><p className="eyebrow">Map style</p><MapStyleControls mapStyle={mapStyle} motionEnabled={motionEnabled} compact /></>}
      </div>
    </div>}
  </div>
}
