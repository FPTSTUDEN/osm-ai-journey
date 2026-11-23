import { useEffect, useId, useRef, useState } from 'react'
import { MAP_LOOK_EFFECTS, MAP_LOOK_INFO, mapLookNotice } from '../providers/mapLook'
import type { MapLookState } from '../hooks/useMapLook'
import type { MapStyleState } from '../hooks/useMapStyle'
import { COMPANION_MARKERS, ROAD_EMPHASIS, ROUTE_COLORS, ROUTE_STYLES, TRAVELLER_MARKERS, type CompanionMarker, type RoadEmphasis, type RouteColor, type RouteStyle, type TravellerMarker } from '../providers/mapStyle'
import { resolvePersonaColor } from '../providers/personaColors'
import type { PersonaProfile } from '../types/domain'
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

const COMPANION_MARKER_LABELS: Record<CompanionMarker, string> = {
  hidden: 'Hidden',
  badge: 'Badge',
  'walking-beside': 'Walking beside',
}

const ROUTE_STYLE_LABELS: Record<RouteStyle, string> = {
  solid: 'Solid',
  footsteps: 'Footsteps',
  inked: 'Inked',
  glow: 'Glow',
}

const ROUTE_COLOR_LABELS: Record<RouteColor, string> = {
  theme: 'Theme',
  companion: 'Companion',
}

const ROAD_EMPHASIS_LABELS: Record<RoadEmphasis, string> = {
  normal: 'Normal',
  footpaths: 'Footpaths',
  'focus-route': 'Focus route',
}

export function MapStyleControls({ mapStyle, motionEnabled, activePersona, companionSpriteUrl, compact = false }: { mapStyle: MapStyleState; motionEnabled: boolean; activePersona: PersonaProfile; companionSpriteUrl: string | null; compact?: boolean }) {
  const idPrefix = useId()
  const travellerPaused = mapStyle.style.travellerMarker === 'pulsing-dot' && !motionEnabled
  const companionPaused = mapStyle.style.companionMarker === 'walking-beside' && !motionEnabled
  const companionColor = resolvePersonaColor(activePersona.id, activePersona.color)
  const routeColor = mapStyle.style.routeColor === 'companion' ? companionColor : '#d5ef9a'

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
    {travellerPaused && <p className="map-style-notice" role="status">Paused: motion is off.</p>}
    <div className="map-style-choice-group">
      <div className="map-style-group-heading">
        <div><h4>Companion on map</h4>{mapStyle.companionMarkerCustomised && <span className="map-style-customised">Customised</span>}</div>
        {mapStyle.companionMarkerCustomised && <button type="button" className="map-look-reset" onClick={mapStyle.resetCompanionMarker}>Reset to defaults</button>}
      </div>
      <p className="map-style-description">Shows your companion beside your position on the map.</p>
      <fieldset className="map-style-picker">
        <legend className="sr-only">Companion on map</legend>
        {COMPANION_MARKERS.map((marker) => <label key={marker} className={`map-style-choice ${mapStyle.style.companionMarker === marker ? 'selected' : ''}`}>
          <input
            className="map-style-choice-input"
            type="radio"
            name={`${idPrefix}-companion-marker`}
            value={marker}
            checked={mapStyle.style.companionMarker === marker}
            aria-label={`Companion on map: ${COMPANION_MARKER_LABELS[marker]}`}
            onChange={() => mapStyle.setCompanionMarker(marker)}
          />
          <span className="map-style-choice-content">
            <span className="map-style-picker-swatch" aria-hidden="true">
              <span className="map-style-picker-road" />
              <span className={`map-style-picker-marker traveller-map-marker--${mapStyle.style.travellerMarker}`} dangerouslySetInnerHTML={{ __html: travellerMarkerMarkup(mapStyle.style.travellerMarker) }} />
              {marker !== 'hidden' && <span className={`companion-picker-token companion-picker-token--${marker}`} style={{ backgroundColor: companionColor, borderColor: companionColor }}>
                {companionSpriteUrl ? <img src={companionSpriteUrl} alt="" /> : <span>{activePersona.name.trim().charAt(0).toLocaleUpperCase() || '✦'}</span>}
              </span>}
            </span>
            <span className="map-style-choice-label" aria-hidden="true">{COMPANION_MARKER_LABELS[marker]}</span>
          </span>
        </label>)}
      </fieldset>
      {companionPaused && <p className="map-style-notice" role="status">Paused: motion is off.</p>}
    </div>
    <div className="map-style-choice-group">
      <div className="map-style-group-heading">
        <div><h4>Route style</h4>{mapStyle.routeStyleCustomised && <span className="map-style-customised">Customised</span>}</div>
        {mapStyle.routeStyleCustomised && <button type="button" className="map-look-reset" onClick={mapStyle.resetRouteStyle}>Reset to defaults</button>}
      </div>
      <p className="map-style-description">Changes how walking routes appear on the map.</p>
      <fieldset className="map-style-picker map-route-style-picker">
        <legend className="sr-only">Route style</legend>
        {ROUTE_STYLES.map((style) => <label key={style} className={`map-style-choice ${mapStyle.style.routeStyle === style ? 'selected' : ''}`}>
          <input
            className="map-style-choice-input"
            type="radio"
            name={`${idPrefix}-route-style`}
            value={style}
            checked={mapStyle.style.routeStyle === style}
            aria-label={`Route style: ${ROUTE_STYLE_LABELS[style]}`}
            onChange={() => mapStyle.setRouteStyle(style)}
          />
          <span className="map-style-choice-content">
            <span className="map-style-picker-swatch map-route-picker-swatch" aria-hidden="true">
              <svg viewBox="0 0 68 44" focusable="false">
                {(style === 'inked' || style === 'glow') && <path className={`route-preview-underlay route-preview-underlay--${style}`} d="M7 34 C19 8 40 42 61 11" />}
                <path className={`route-preview-line route-preview-line--${style}`} d="M7 34 C19 8 40 42 61 11" style={{ stroke: routeColor }} />
              </svg>
            </span>
            <span className="map-style-choice-label" aria-hidden="true">{ROUTE_STYLE_LABELS[style]}</span>
          </span>
        </label>)}
      </fieldset>
      <fieldset className="map-style-segmented">
        <legend>Route colour</legend>
        {ROUTE_COLORS.map((color) => <label key={color} className={mapStyle.style.routeColor === color ? 'selected' : ''}>
          <input
            type="radio"
            name={`${idPrefix}-route-color`}
            value={color}
            checked={mapStyle.style.routeColor === color}
            aria-label={`Route colour: ${ROUTE_COLOR_LABELS[color]}`}
            onChange={() => mapStyle.setRouteColor(color)}
          />
          <span className="route-color-dot" style={{ backgroundColor: color === 'companion' ? companionColor : '#d5ef9a' }} aria-hidden="true" />
          <span>{ROUTE_COLOR_LABELS[color]}</span>
        </label>)}
      </fieldset>
      <p className="map-style-description">Theme uses lime; Companion uses {activePersona.name.trim() || 'your companion'}'s colour.</p>
    </div>
    <div className="map-style-choice-group">
      <div className="map-style-group-heading">
        <div><h4>Walked roads</h4>{mapStyle.roadStyleCustomised && <span className="map-style-customised">Customised</span>}</div>
        {mapStyle.roadStyleCustomised && <button type="button" className="map-look-reset" onClick={mapStyle.resetRoadStyle}>Reset to defaults</button>}
      </div>
      <div className="map-style-switch-row">
        <input
          id={`${idPrefix}-walked-roads`}
          type="checkbox"
          role="switch"
          checked={mapStyle.style.walkedRoads}
          aria-describedby={`${idPrefix}-walked-roads-description`}
          onChange={(event) => mapStyle.setWalkedRoads(event.target.checked)}
        />
        <label htmlFor={`${idPrefix}-walked-roads`}>Walked roads</label>
        <p id={`${idPrefix}-walked-roads-description`}>Adds a soft underlay to streets you've walked.</p>
      </div>
      <fieldset className="map-style-segmented map-road-emphasis">
        <legend>Road emphasis</legend>
        {ROAD_EMPHASIS.map((emphasis) => <label key={emphasis} className={mapStyle.style.roadEmphasis === emphasis ? 'selected' : ''}>
          <input
            type="radio"
            name={`${idPrefix}-road-emphasis`}
            value={emphasis}
            checked={mapStyle.style.roadEmphasis === emphasis}
            aria-label={`Road emphasis: ${ROAD_EMPHASIS_LABELS[emphasis]}`}
            onChange={() => mapStyle.setRoadEmphasis(emphasis)}
          />
          <span>{ROAD_EMPHASIS_LABELS[emphasis]}</span>
        </label>)}
      </fieldset>
    </div>
  </div>
}

/** The Layers button in the map header and its popover. Escape or a click outside closes it. */
export function MapLayersButton({ mapLook, mapStyle, motionEnabled, activePersona, companionSpriteUrl }: { mapLook: MapLookState; mapStyle: MapStyleState; motionEnabled: boolean; activePersona: PersonaProfile; companionSpriteUrl: string | null }) {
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
        {activeTab === 'look' ? <><p className="eyebrow">Map look</p><MapLookControls mapLook={mapLook} compact /></> : <><p className="eyebrow">Map style</p><MapStyleControls mapStyle={mapStyle} motionEnabled={motionEnabled} activePersona={activePersona} companionSpriteUrl={companionSpriteUrl} compact /></>}
      </div>
    </div>}
  </div>
}
