import { useState } from 'react'
import { weatherLabel, type WeatherResult } from '../providers/weather'
import type { NearbyPlaceDataResult } from '../providers/overpass'
import type { PlaceContext } from '../providers/enrichment'
import { retryImageUrl } from '../providers/retryImageUrl'
import type { Place, PlacePhoto, UserSettings } from '../types/domain'

type PlaceDetailsProps = {
  layout: 'full' | 'compact'
  place: Place
  geocoder: UserSettings['onlineGeocoder']
  liveDataEnabled: boolean
  context: PlaceContext | null
  contextState: 'idle' | 'loading' | 'ready' | 'error'
  contextCached: boolean
  weather: WeatherResult | null
  weatherState: 'idle' | 'loading' | 'ready' | 'error'
  weatherError: string
  onLoadWeather: (force?: boolean) => void
  nearbyData: NearbyPlaceDataResult | null
  nearbyDataState: 'idle' | 'loading' | 'ready' | 'error'
  nearbyDataError: string
  onLoadNearbyData: (force?: boolean) => void
  photos: PlacePhoto[]
  photosState: 'idle' | 'loading' | 'ready' | 'error'
  photosCached: boolean
  scenePhoto: PlacePhoto | null
  /** `source` is the clicked thumbnail, used to grow it into the scene. */
  onSelectPhoto: (photo: PlacePhoto, source?: HTMLElement | null) => void
  onOpenFieldNotes?: () => void
}

function PhotoChoice({ photo, compact, selected, onSelectPhoto }: {
  photo: PlacePhoto
  compact: boolean
  selected: boolean
  onSelectPhoto: (photo: PlacePhoto, source?: HTMLElement | null) => void
}) {
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const distanceLabel = photo.distanceMeters === undefined ? '' : photo.distanceMeters < 50 ? 'At destination' : `${(photo.distanceMeters / 1000).toFixed(1)} km away`

  return <div className={`photo-choice ${compact ? 'photo-choice-compact' : 'photo-choice-full'} ${selected ? 'selected' : ''}`}>
    <button type="button" className="photo-choice-select" aria-pressed={selected} onClick={(event) => onSelectPhoto(photo, event.currentTarget.querySelector('img'))}>
      <span className="photo-choice-image">
        <img
          src={attempt ? retryImageUrl(photo.thumbnailUrl, attempt) : photo.thumbnailUrl}
          alt={photo.title}
          loading={compact ? undefined : 'lazy'}
          onLoad={() => setFailed(false)}
          onError={() => setFailed(true)}
        />
      </span>
      {compact
        ? <span className="photo-choice-title">{photo.title}</span>
        : <span className="photo-info"><span className="photo-title">{photo.title}</span>{distanceLabel && <span className="photo-distance">{distanceLabel}</span>}</span>}
    </button>
    {failed && <button type="button" className="photo-image-retry" aria-label={`Reload image: ${photo.title}`} title="Reload image" onClick={() => { setFailed(false); setAttempt((value) => value + 1) }}>↻</button>}
  </div>
}

export function PlaceDetails({
  layout,
  place,
  geocoder,
  liveDataEnabled,
  context,
  contextState,
  contextCached,
  weather,
  weatherState,
  weatherError,
  onLoadWeather,
  nearbyData,
  nearbyDataState,
  nearbyDataError,
  onLoadNearbyData,
  photos,
  photosState,
  photosCached,
  scenePhoto,
  onSelectPhoto,
  onOpenFieldNotes,
}: PlaceDetailsProps) {
  const compact = layout === 'compact'
  return (
    <div className={`place-details place-details--${layout}`}>
      {!compact && <p className="place-category">{place.category ?? 'Place'}</p>}
      <dl className={`place-facts ${compact ? 'dock-facts' : ''}`}>
        <div><dt>Coordinates</dt><dd>{place.coordinates[1].toFixed(5)}, {place.coordinates[0].toFixed(5)}</dd></div>
        {!compact && place.osmType && place.osmId && <div><dt>OSM feature</dt><dd>{place.osmType}/{place.osmId}</dd></div>}
        <div><dt>Source</dt><dd>{place.source === 'online' ? `Online · ${geocoder}` : compact ? 'OpenStreetMap' : 'Loaded OpenFreeMap data'}</dd></div>
      </dl>
      {!compact && <div className="weather-panel">
        <div className="weather-heading"><p className="context-label">Current weather</p>{weather && <span className={`weather-source weather-${weather.source}`}>{weather.source}</span>}</div>
        {!liveDataEnabled && <p className="context-state">Enable optional live data in settings to request weather.</p>}
        {liveDataEnabled && weatherState === 'idle' && <button className="weather-button" onClick={() => onLoadWeather()}>Load current weather</button>}
        {weatherState === 'loading' && <p className="context-state">Fetching current conditions…</p>}
        {weatherState === 'error' && <><p className="context-state">{weatherError}</p><button className="weather-button" onClick={() => onLoadWeather(true)}>Try weather again</button></>}
        {weatherState === 'ready' && weather && <><div className="weather-reading"><strong>{weather.data.temperatureC.toFixed(1)}°C</strong><span>{weatherLabel(weather.data.weatherCode)} · feels like {weather.data.apparentTemperatureC.toFixed(1)}°C</span></div><p className="weather-meta">Wind {weather.data.windSpeedKmh.toFixed(0)} km/h · observed {weather.data.observedAt.replace('T', ' ')}</p>{weather.cacheError && <p className="context-state" role="alert">Data loaded, but browser caching failed: {weather.cacheError}</p>}<button className="weather-button" onClick={() => onLoadWeather(true)}>Refresh weather</button></>}
      </div>}
      {!compact && <div className="weather-panel">
        <div className="weather-heading"><p className="context-label">Opening hours & nearby transport</p>{nearbyData && <span className={`weather-source weather-${nearbyData.source}`}>{nearbyData.source}</span>}</div>
        {!liveDataEnabled && <p className="context-state">Enable optional live data to request OpenStreetMap hours and nearby stops.</p>}
        {liveDataEnabled && nearbyDataState === 'idle' && <button className="weather-button" onClick={() => onLoadNearbyData()}>Check hours & nearby stops</button>}
        {nearbyDataState === 'loading' && <p className="context-state">Requesting nearby OpenStreetMap data…</p>}
        {nearbyDataState === 'error' && <><p className="context-state" role="alert">{nearbyDataError}</p><button className="weather-button" onClick={() => onLoadNearbyData(true)}>Try again</button></>}
        {nearbyDataState === 'ready' && nearbyData && <>
          <p className="context-label">Opening-hours schedule</p>
          <p className="context-state">{nearbyData.data.openingHours ?? 'No opening-hours schedule found for this place.'} Schedule text is not an open/closed status.</p>
          {nearbyData.cacheError && <p className="context-state" role="alert">Data loaded, but browser caching failed: {nearbyData.cacheError}</p>}
          <p className="context-label">Nearby stops · no live departure times</p>
          {nearbyData.data.transitStops.length
            ? <ul className="memory-values">{nearbyData.data.transitStops.map((stop) => <li key={`${stop.name}-${stop.kind}`}><span>{stop.name} · {stop.kind}</span><span>{stop.distanceMeters} m</span></li>)}</ul>
            : <p className="context-state">No named transit stops found within 800 m.</p>}
          <button className="weather-button" onClick={() => onLoadNearbyData(true)}>Refresh nearby data</button>
        </>}
      </div>}
      {contextState === 'loading' && <div className="skeleton-block" aria-busy="true"><span className="sr-only">{compact ? 'Loading destination context…' : 'Loading Wikipedia and Wikidata context…'}</span><i /><i /><i /></div>}
      {contextState === 'error' && <p className="context-state">Optional destination context is unavailable.</p>}
      {contextState === 'ready' && context && <div className="place-context">
        <p className="context-label">Source context · {contextCached ? 'cached' : 'live'}</p>
        {context.summary && <p className="context-summary">{context.summary}</p>}
        {context.facts.length > 0 && <dl className="context-facts">{context.facts.map((fact) => <div key={`${fact.label}-${fact.value}`}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>}
        <div className="context-links">
          {context.wikipediaUrl && <a href={context.wikipediaUrl} target="_blank" rel="noreferrer">Wikipedia</a>}
          {context.wikidataId && <a href={`https://www.wikidata.org/wiki/${context.wikidataId}`} target="_blank" rel="noreferrer">Wikidata</a>}
        </div>
        {!context.summary && context.facts.length === 0 && <p className="context-state">No source context found for this place.</p>}
      </div>}
      <div className="place-photos">
        <div className="weather-heading"><p className="context-label">{compact ? 'Nearby photos · scene art' : 'Illustrative photos'}</p>{photosCached && <span className="weather-source weather-cached">cached</span>}</div>
        {photosState === 'loading' && <div className="skeleton-photos" aria-busy="true"><span className="sr-only">Finding nearby Wikimedia Commons photos…</span><i /><i /><i /><i /></div>}
        {photosState === 'error' && <p className="context-state">Photos are unavailable for this destination.</p>}
        {photosState === 'ready' && photos.length === 0 && <p className="context-state">No nearby photos found.</p>}
        {photos.length > 0 && (compact
          ? <div className="dock-gallery">{photos.map((photo) => <PhotoChoice key={photo.id} photo={photo} compact selected={scenePhoto?.id === photo.id} onSelectPhoto={onSelectPhoto} />)}</div>
          : <div className="photo-grid">{photos.map((photo) => <PhotoChoice key={photo.id} photo={photo} compact={false} selected={scenePhoto?.id === photo.id} onSelectPhoto={onSelectPhoto} />)}</div>)}
        {!compact && photos.length > 0 && <p className="photo-note">Photos within 1 km search radius. Images are for illustration. Photo titles, captions, and source metadata may inform the companion.</p>}
        {compact && scenePhoto && <div className="selected-scene-photo"><span>Scene art · illustrative, not a live view</span><a href={scenePhoto.sourceUrl} target="_blank" rel="noreferrer">Photo source</a></div>}
      </div>
      {compact && onOpenFieldNotes && <button className="field-notes-button" type="button" onClick={onOpenFieldNotes}>Open field notes</button>}
    </div>
  )
}
