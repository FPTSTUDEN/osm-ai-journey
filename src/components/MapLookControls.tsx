import { useEffect, useId, useRef, useState } from 'react'
import { MAP_LOOK_EFFECTS, MAP_LOOK_INFO, mapLookNotice } from '../providers/mapLook'
import type { MapLookState } from '../hooks/useMapLook'
import type { MapStyleState } from '../hooks/useMapStyle'
import { COMPANION_MARKERS, LABEL_DENSITIES, LABEL_LANGUAGES, MAP_STYLE_THEME_DEFINITIONS, MAP_STYLE_THEMES, PLACE_ICON_STYLES, ROAD_EMPHASIS, ROUTE_COLORS, ROUTE_STYLES, TRAVELLER_MARKERS, VISITED_MARKERS, type CompanionMarker, type LabelDensity, type LabelLanguage, type MapStyleTheme, type PlaceIconStyle, type RoadEmphasis, type RouteColor, type RouteStyle, type TravellerMarker, type VisitedMarkers } from '../providers/mapStyle'
import { PERSONA_SPRITES, personaSpriteForTheme } from '../providers/bundledPersonaSprites'
import { resolvePersonaColor } from '../providers/personaColors'
import type { PersonaProfile } from '../types/domain'
import { travellerMarkerMarkup } from './travellerMarker'
import { Icon } from './Icon'

const PHASE_LABEL = { dawn: 'dawn', day: 'daytime', dusk: 'dusk', night: 'night' } as const

/** One switch per map effect, each with its description and, when relevant, why it is not fully showing. */
export function MapLookControls({ mapLook, mapStyle, compact = false }: { mapLook: MapLookState; mapStyle: MapStyleState; compact?: boolean }) {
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
            {effect === 'exploredGlow' && mapStyle.style.fogOfWar && <> <span className="map-look-status">Included in Fog of war.</span></>}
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

const VISITED_MARKER_LABELS: Record<VisitedMarkers, string> = {
  dots: 'Dots',
  'numbered-stops': 'Numbered stops',
  stamps: 'Stamps',
  'photo-thumbnails': 'Photo thumbnails',
}
const PLACE_ICON_LABELS: Record<PlaceIconStyle, string> = { standard: 'Standard', 'category-dots': 'Category dots' }
const LABEL_LANGUAGE_LABELS: Record<LabelLanguage, string> = { local: 'Local', english: 'English', both: 'Both' }
const LABEL_DENSITY_LABELS: Record<LabelDensity, string> = { all: 'All', fewer: 'Fewer', 'landmarks-only': 'Landmarks only' }

export function MapStyleControls({ mapLook, mapStyle, motionEnabled, activePersona, companionSpriteUrl, compact = false }: { mapLook: MapLookState; mapStyle: MapStyleState; motionEnabled: boolean; activePersona: PersonaProfile; companionSpriteUrl: string | null; compact?: boolean }) {
  const idPrefix = useId()
  const [pendingTheme, setPendingTheme] = useState<MapStyleTheme | null>(null)
  const travellerPaused = mapStyle.style.travellerMarker === 'pulsing-dot' && !motionEnabled
  const companionPaused = mapStyle.style.companionMarker === 'walking-beside' && !motionEnabled
  const companionColor = resolvePersonaColor(activePersona.id, activePersona.color)
  const routeColor = mapStyle.style.routeColor === 'companion' ? companionColor : '#d5ef9a'
  const themeCustomised = mapStyle.themeCustomised || mapLook.customised
  const currentSprite = PERSONA_SPRITES[activePersona.spriteId]
  const themedSprite = personaSpriteForTheme(activePersona.spriteId, mapStyle.style.theme)

  function chooseTheme(theme: MapStyleTheme) {
    setPendingTheme(null)
    if (theme === mapStyle.style.theme) return
    if (themeCustomised) setPendingTheme(theme)
    else mapStyle.applyTheme(theme)
  }

  return <div className={`map-style-controls ${compact ? 'map-style-controls-compact' : ''}`}>
    <div className="map-style-theme-group">
      <div className="map-style-group-heading">
        <div><h4>Theme</h4>{themeCustomised && <span className="map-style-customised">Customised</span>}</div>
        {themeCustomised && <button type="button" className="map-look-reset" onClick={mapStyle.resetTheme}>Reset to {MAP_STYLE_THEME_DEFINITIONS[mapStyle.style.theme].label}</button>}
      </div>
      <p className="map-style-description">Sets a coordinated map look, markers, route, labels and portrait style.</p>
      <fieldset className="map-style-picker map-style-theme-picker">
        <legend className="sr-only">Theme</legend>
        {MAP_STYLE_THEMES.map((theme) => {
          const definition = MAP_STYLE_THEME_DEFINITIONS[theme]
          const themeStyle = definition.mapStyle
          const routeStyle = themeStyle.routeStyle ?? 'solid'
          const sprite = personaSpriteForTheme(activePersona.spriteId, theme)
          const spriteStyleLabel = definition.spriteStyle === 'watercolor' ? 'watercolour' : definition.spriteStyle
          const spriteNote = sprite
            ? `${spriteStyleLabel} portrait`
            : `${currentSprite?.personaName ?? activePersona.name} has no ${spriteStyleLabel} portrait; keeping ${currentSprite?.styleName.toLocaleLowerCase() ?? 'the current one'}.`
          return <label key={theme} className={`map-style-choice map-style-theme-choice ${mapStyle.style.theme === theme ? 'selected' : ''}`}>
            <input className="map-style-choice-input" type="radio" name={`${idPrefix}-theme`} value={theme} checked={mapStyle.style.theme === theme} aria-label={`Theme: ${definition.label}`} aria-describedby={`${idPrefix}-theme-${theme}-note`} onChange={() => chooseTheme(theme)} />
            <span className="map-style-choice-content">
              <span className="map-theme-preview" data-theme={theme} aria-hidden="true">
                <svg viewBox="0 0 72 44" focusable="false">
                  {(routeStyle === 'inked' || routeStyle === 'glow') && <path className={`map-theme-route-underlay map-theme-route-underlay--${routeStyle}`} d="M5 34 C19 7 41 42 67 10" />}
                  <path className={`map-theme-route map-theme-route--${routeStyle}`} d="M5 34 C19 7 41 42 67 10" />
                </svg>
                <span className={`map-theme-marker map-theme-marker--${themeStyle.travellerMarker ?? 'pin'}`} aria-hidden="true">{theme === 'storybook' ? 'A' : ''}</span>
              </span>
              <span className="map-style-choice-label">{definition.label}</span>
              <span id={`${idPrefix}-theme-${theme}-note`} className="map-style-theme-note">{spriteNote}</span>
            </span>
          </label>
        })}
      </fieldset>
      {pendingTheme && <div className="map-style-theme-confirmation" role="group" aria-label="Confirm theme change">
        <p>This replaces your custom map style.</p>
        <button type="button" onClick={() => { mapStyle.applyTheme(pendingTheme); setPendingTheme(null) }}>Apply</button>
        <button type="button" onClick={() => setPendingTheme(null)}>Cancel</button>
      </div>}
    </div>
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
                {(themedSprite?.src ?? companionSpriteUrl) ? <img src={themedSprite?.src ?? companionSpriteUrl ?? ''} alt="" /> : <span>{activePersona.name.trim().charAt(0).toLocaleUpperCase() || '✦'}</span>}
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
    <div className="map-style-choice-group">
      <div className="map-style-group-heading">
        <div><h4>Visited places</h4>{mapStyle.visitedMarkersCustomised && <span className="map-style-customised">Customised</span>}</div>
        {mapStyle.visitedMarkersCustomised && <button type="button" className="map-look-reset" onClick={mapStyle.resetVisitedMarkers}>Reset to defaults</button>}
      </div>
      <p className="map-style-description">Changes how places you've visited appear on the map.</p>
      <fieldset className="map-style-picker map-visited-picker">
        <legend className="sr-only">Visited places</legend>
        {VISITED_MARKERS.map((marker) => <label key={marker} className={`map-style-choice ${mapStyle.style.visitedMarkers === marker ? 'selected' : ''}`}>
          <input className="map-style-choice-input" type="radio" name={`${idPrefix}-visited-markers`} value={marker} checked={mapStyle.style.visitedMarkers === marker} aria-label={`Visited places: ${VISITED_MARKER_LABELS[marker]}`} onChange={() => mapStyle.setVisitedMarkers(marker)} />
          <span className="map-style-choice-content">
            <span className={`map-style-picker-swatch visited-marker-preview visited-marker-preview--${marker}`} aria-hidden="true"><span>{marker === 'numbered-stops' ? '2' : marker === 'stamps' ? 'M' : marker === 'photo-thumbnails' ? '▧' : ''}</span></span>
            <span className="map-style-choice-label" aria-hidden="true">{VISITED_MARKER_LABELS[marker]}</span>
          </span>
        </label>)}
      </fieldset>
    </div>
    <div className="map-style-choice-group">
      <div className="map-style-group-heading">
        <div><h4>Place icons</h4>{mapStyle.placeIconsCustomised && <span className="map-style-customised">Customised</span>}</div>
        {mapStyle.placeIconsCustomised && <button type="button" className="map-look-reset" onClick={mapStyle.resetPlaceIcons}>Reset to defaults</button>}
      </div>
      <p className="map-style-description">Standard keeps map symbols; category dots colour places by type.</p>
      <fieldset className="map-style-segmented">
        <legend>Place icons</legend>
        {PLACE_ICON_STYLES.map((style) => <label key={style} className={mapStyle.style.placeIcons === style ? 'selected' : ''}>
          <input type="radio" name={`${idPrefix}-place-icons`} value={style} checked={mapStyle.style.placeIcons === style} aria-label={`Place icons: ${PLACE_ICON_LABELS[style]}`} onChange={() => mapStyle.setPlaceIcons(style)} />
          <span>{PLACE_ICON_LABELS[style]}</span>
        </label>)}
      </fieldset>
    </div>
    <div className="map-style-choice-group">
      <div className="map-style-group-heading">
        <div><h4>Map labels</h4>{mapStyle.labelsCustomised && <span className="map-style-customised">Customised</span>}</div>
        {mapStyle.labelsCustomised && <button type="button" className="map-look-reset" onClick={mapStyle.resetLabels}>Reset to defaults</button>}
      </div>
      <p className="map-style-description">Choose the language and amount of map text.</p>
      <fieldset className="map-style-segmented">
        <legend>Label language</legend>
        {LABEL_LANGUAGES.map((language) => <label key={language} className={mapStyle.style.labelLanguage === language ? 'selected' : ''}>
          <input type="radio" name={`${idPrefix}-label-language`} value={language} checked={mapStyle.style.labelLanguage === language} aria-label={`Label language: ${LABEL_LANGUAGE_LABELS[language]}`} onChange={() => mapStyle.setLabelLanguage(language)} />
          <span>{LABEL_LANGUAGE_LABELS[language]}</span>
        </label>)}
      </fieldset>
      <fieldset className="map-style-segmented">
        <legend>Label density</legend>
        {LABEL_DENSITIES.map((density) => <label key={density} className={mapStyle.style.labelDensity === density ? 'selected' : ''}>
          <input type="radio" name={`${idPrefix}-label-density`} value={density} checked={mapStyle.style.labelDensity === density} aria-label={`Label density: ${LABEL_DENSITY_LABELS[density]}`} onChange={() => mapStyle.setLabelDensity(density)} />
          <span>{LABEL_DENSITY_LABELS[density]}</span>
        </label>)}
      </fieldset>
    </div>
    <div className="map-style-choice-group">
      <div className="map-style-group-heading">
        <div><h4>Fog of war</h4>{mapStyle.fogOfWarCustomised && <span className="map-style-customised">Customised</span>}</div>
        {mapStyle.fogOfWarCustomised && <button type="button" className="map-look-reset" onClick={mapStyle.resetFogOfWar}>Reset to defaults</button>}
      </div>
      <div className="map-style-switch-row">
        <input id={`${idPrefix}-fog-of-war`} type="checkbox" role="switch" checked={mapStyle.style.fogOfWar} aria-describedby={`${idPrefix}-fog-of-war-description`} onChange={(event) => mapStyle.setFogOfWar(event.target.checked)} />
        <label htmlFor={`${idPrefix}-fog-of-war`}>Fog of war</label>
        <p id={`${idPrefix}-fog-of-war-description`}>Covers unexplored areas with soft paper-coloured fog.</p>
      </div>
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
        {activeTab === 'look' ? <><p className="eyebrow">Map look</p><MapLookControls mapLook={mapLook} mapStyle={mapStyle} compact /></> : <><p className="eyebrow">Map style</p><MapStyleControls mapLook={mapLook} mapStyle={mapStyle} motionEnabled={motionEnabled} activePersona={activePersona} companionSpriteUrl={companionSpriteUrl} compact /></>}
      </div>
    </div>}
  </div>
}
