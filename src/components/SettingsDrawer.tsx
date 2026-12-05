import type { MapLookState } from '../hooks/useMapLook'
import type { MapStyleState } from '../hooks/useMapStyle'
import { MapLookControls, MapStyleControls } from './MapLookControls'
import type { RefObject } from 'react'
import type { PersonaProfile, UserSettings } from '../types/domain'
import { DEFAULT_PERSONA_ID } from '../providers/config'
import { PERSONA_SPRITES } from '../providers/bundledPersonaSprites'
import { PERSONA_COLOR_OPTIONS, resolvePersonaColor } from '../providers/personaColors'
import type { StorageOverview } from '../storage/storageOverview'

type MemoryKind = 'people' | 'entities' | 'facts'
type JourneyItem = Record<MemoryKind, string>

type SettingsDrawerProps = {
  mapLook: MapLookState
  mapStyle: MapStyleState
  motionEnabled: boolean
  settings: UserSettings
  onSettingsChange: (updates: Partial<UserSettings>) => void
  onProviderChange: (provider: UserSettings['llmProvider']) => void
  onClose: () => void
  companionArtInputRef: RefObject<HTMLInputElement | null>
  personaProfiles: PersonaProfile[]
  activePersona: PersonaProfile
  activePersonaId: string
  hasCustomPersonaArt: boolean
  personaArtUrl: string
  onPersonaSelect: (personaId: string) => void
  onPersonaUpdate: (updates: Partial<PersonaProfile>) => void
  onPersonaCreate: () => void
  onPersonaDelete: () => void
  onUploadCompanionArt: (file: File | undefined) => void
  onRemoveCompanionArt: () => void
  companionArtError: string
  connectionState: 'idle' | 'testing' | 'ready' | 'error'
  connectionMessage: string
  onTestConnection: () => void
  storageOverview: StorageOverview | null
  storageError: string
  onRefreshStorageOverview: () => void
  onClearOfflineData: () => void
  onClearOfflineMapData: () => void
  onClearZone: (zoneId: string) => void
  onClearGeocoderResults: () => void
  onClearLiveData: () => void
  onClearPersonaArt: () => void
  summaryState: 'idle' | 'loading'
  conversationSummary: string
  destinationCount: number
  eventCount: number
  journeyItem: JourneyItem
  onJourneyItemChange: (kind: MemoryKind, value: string) => void
  onAddJourneyItem: (kind: MemoryKind) => void
  memory: Record<MemoryKind, string[]>
  onRemoveJourneyItem: (kind: MemoryKind, value: string) => void
  importInputRef: RefObject<HTMLInputElement | null>
  onImportJourney: (file: File) => void
  journeyTransferMessage: string
  journeyTransferError: string
  onExportJourney: () => void
  onResetJourney: () => void
  onDeleteJourney: () => void
  settingsError: string
  localPmtilesFileName: string | null
  localPmtilesError: string
  localPmtilesLoading: boolean
  onSelectLocalPmtiles: (file: File | undefined) => void
  onClearLocalPmtiles: () => void
}

const MEMORY_LABELS: Record<MemoryKind, string> = {
  people: 'User-created people',
  entities: 'User-created entities',
  facts: 'User-created facts',
}

export function SettingsDrawer({
  settings,
  onSettingsChange,
  mapLook,
  mapStyle,
  motionEnabled,
  onProviderChange,
  onClose,
  companionArtInputRef,
  personaProfiles,
  activePersona,
  activePersonaId,
  hasCustomPersonaArt,
  personaArtUrl,
  onPersonaSelect,
  onPersonaUpdate,
  onPersonaCreate,
  onPersonaDelete,
  onUploadCompanionArt,
  onRemoveCompanionArt,
  companionArtError,
  connectionState,
  connectionMessage,
  onTestConnection,
  storageOverview,
  storageError,
  onRefreshStorageOverview,
  onClearOfflineData,
  onClearOfflineMapData,
  onClearZone,
  onClearGeocoderResults,
  onClearLiveData,
  onClearPersonaArt,
  summaryState,
  conversationSummary,
  destinationCount,
  eventCount,
  journeyItem,
  onJourneyItemChange,
  onAddJourneyItem,
  memory,
  onRemoveJourneyItem,
  importInputRef,
  onImportJourney,
  journeyTransferMessage,
  journeyTransferError,
  onExportJourney,
  onResetJourney,
  onDeleteJourney,
  settingsError,
  localPmtilesFileName,
  localPmtilesError,
  localPmtilesLoading,
  onSelectLocalPmtiles,
  onClearLocalPmtiles,
}: SettingsDrawerProps) {
  const activeSprite = PERSONA_SPRITES[activePersona.spriteId]
  const clearWithConfirmation = (label: string, action: () => void) => {
    if (window.confirm(`Clear ${label}? This cannot be undone.`)) action()
  }
  const removeZoneWithConfirmation = (zoneId: string, label: string) => {
    if (window.confirm(`Remove offline zone "${label}"? Tiles shared with other zones will be kept.`)) onClearZone(zoneId)
  }
  const exportBeforeJourneyAction = (actionLabel: string, action: () => void) => {
    onExportJourney()
    if (window.confirm(`A journey export has been downloaded. ${actionLabel} the current journey now?`)) action()
  }
  return (
    <aside className="settings panel" role="dialog" aria-modal="false" aria-labelledby="settings-title">
      <div className="settings-header"><div><p className="eyebrow">Local configuration</p><h2 id="settings-title">Journey settings</h2></div><button className="close-button" type="button" onClick={onClose} aria-label="Close settings">×</button></div>
      <fieldset className="narration-mode-control">
        <legend>Narration</legend>
        <div className="narration-mode-options" role="radiogroup" aria-label="Narration mode">
          {(['ai', 'simple'] as const).map((mode) => <label key={mode} className={(settings.narrationMode ?? 'ai') === mode ? 'selected' : ''}>
            <input type="radio" name="narrationMode" value={mode} checked={(settings.narrationMode ?? 'ai') === mode} onChange={() => onSettingsChange({ narrationMode: mode })} />
            <span>{mode === 'ai' ? 'AI' : 'Simple'}</span>
          </label>)}
        </div>
        <p className="settings-note">Simple uses map data only. No AI calls, works offline.</p>
      </fieldset>
      <fieldset className="narration-mode-control">
        <legend>Scene changes</legend>
        <div className="narration-mode-options" role="radiogroup" aria-label="Scene changes">
          {([['automatic', 'Automatic'], ['ask-me', 'Ask me'], ['only-when-i-choose', 'Only when I choose']] as const).map(([value, label]) => <label key={value} className={(settings.sceneChanges ?? 'ask-me') === value ? 'selected' : ''}>
            <input type="radio" name="sceneChanges" value={value} checked={(settings.sceneChanges ?? 'ask-me') === value} onChange={() => onSettingsChange({ sceneChanges: value })} />
            <span>{label}</span>
          </label>)}
        </div>
        <p className="settings-note">How your messages, the clock and the weather change the scene photo. Your own picks and actions always do.</p>
      </fieldset>
      <fieldset className="narration-mode-control">
        <legend>Walking speed</legend>
        <div className="narration-mode-options" role="radiogroup" aria-label="Walking speed">
          {([['stroll', 'Stroll'], ['normal', 'Normal'], ['brisk', 'Brisk']] as const).map(([value, label]) => <label key={value} className={(settings.walkingSpeed ?? 'normal') === value ? 'selected' : ''}>
            <input type="radio" name="walkingSpeed" value={value} checked={(settings.walkingSpeed ?? 'normal') === value} onChange={() => onSettingsChange({ walkingSpeed: value })} />
            <span>{label}</span>
          </label>)}
        </div>
        <p className="settings-note">Stroll is 10×, Normal is 20× (the default), Brisk is 40×. Shift doubles the pace while holding W.</p>
      </fieldset>
      <label>LLM provider<select value={settings.llmProvider} onChange={(event) => onProviderChange(event.target.value as UserSettings['llmProvider'])}><option value="ollama">Ollama</option><option value="openai">OpenAI</option><option value="lmstudio">LM Studio</option><option value="vllm">vLLM</option><option value="custom">Custom compatible server</option></select></label>
      <label>LLM base URL<input value={settings.llmBaseUrl} onChange={(event) => onSettingsChange({ llmProvider: 'custom', llmBaseUrl: event.target.value })} /></label>
      <label>Model<input value={settings.llmModel} onChange={(event) => onSettingsChange({ llmModel: event.target.value })} /></label>
      <label>API key<input type="password" value={settings.llmApiKey} onChange={(event) => onSettingsChange({ llmApiKey: event.target.value })} placeholder="Optional for local models" /></label>
      {settingsError && <p className="connection-error" role="alert">Settings may not persist: {settingsError}</p>}
      <section className="persona-profile-settings" aria-labelledby="persona-profiles-title">
        <div className="persona-profile-heading"><div><p className="memory-label">Story character</p><h3 id="persona-profiles-title">Personas</h3></div><button type="button" onClick={onPersonaCreate}>New persona</button></div>
        <label>Active for this journey<select aria-label="Active persona" value={activePersonaId} onChange={(event) => onPersonaSelect(event.target.value)}>{personaProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name || 'Unnamed persona'}</option>)}</select></label>
        <div className="persona-profile-actions"><span>{activePersona.id === DEFAULT_PERSONA_ID ? 'Default persona' : 'Custom persona'}</span>{activePersona.id !== DEFAULT_PERSONA_ID && <button type="button" onClick={onPersonaDelete}>Delete persona</button>}</div>
        <label>Persona name<input value={activePersona.name} onChange={(event) => onPersonaUpdate({ name: event.target.value })} /></label>
        <label>Persona instructions<textarea className="persona-input" value={activePersona.instructions} onChange={(event) => onPersonaUpdate({ instructions: event.target.value })} rows={3} /></label>
        <fieldset className="persona-color-setting">
          <legend>Companion colour</legend>
          <div className="persona-color-options">
            {PERSONA_COLOR_OPTIONS.map((option) => <label key={option.id} className={resolvePersonaColor(activePersona.id, activePersona.color) === option.color ? 'selected' : ''}>
              <input type="radio" name={`persona-color-${activePersona.id}`} value={option.color} checked={resolvePersonaColor(activePersona.id, activePersona.color) === option.color} aria-label={`Companion colour: ${option.label}`} onChange={() => onPersonaUpdate({ color: option.color })} />
              <span className="persona-color-chip" style={{ backgroundColor: option.color }} aria-hidden="true" />
              <span>{option.label}</span>
            </label>)}
          </div>
          {activePersona.color && <button type="button" className="persona-color-reset" onClick={() => onPersonaUpdate({ color: undefined })}>Use automatic colour</button>}
          <p className="settings-note">A stable accent for the map token, chat name, and suggested places.</p>
        </fieldset>
        <label>Built-in sprite<select value={activePersona.spriteId} onChange={(event) => onPersonaUpdate({ spriteId: event.target.value as PersonaProfile['spriteId'] })}>{Object.entries(PERSONA_SPRITES).map(([id, sprite]) => <option key={id} value={id} title={sprite.description}>{sprite.label}</option>)}</select></label>
                <div className="persona-art-preview"><img src={personaArtUrl} alt={`${activePersona.name || 'Persona'} portrait`} /><p>{hasCustomPersonaArt ? 'Custom portrait' : `${activeSprite?.description ?? 'Built-in portrait'} · used in Visual novel and Chat modes`}</p></div>
        <div className="companion-art-setting"><label>Use a custom portrait<input ref={companionArtInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { onUploadCompanionArt(event.target.files?.[0]); event.currentTarget.value = '' }} /></label>{hasCustomPersonaArt && <button type="button" onClick={onRemoveCompanionArt}>Restore built-in sprite</button>}{companionArtError && <p className="connection-error" role="alert">{companionArtError}</p>}</div>
        <p className="settings-note">Persona instructions are natural-language roleplay guidance. The selected persona is saved with this journey.</p>
      </section>
      <div className="connection-test"><button type="button" onClick={onTestConnection} disabled={connectionState === 'testing'}>{connectionState === 'testing' ? 'Testing…' : 'Test connection'}</button>{connectionMessage && <span className={connectionState === 'error' ? 'connection-error' : 'connection-ready'}>{connectionMessage}</span>}</div>
      <label>Online geocoder<select value={settings.onlineGeocoder} onChange={(event) => onSettingsChange({ onlineGeocoder: event.target.value as UserSettings['onlineGeocoder'] })}><option value="nominatim">Nominatim</option><option value="photon">Photon</option></select></label>
      <label>Walking route server<input value={settings.routingBaseUrl} onChange={(event) => onSettingsChange({ routingBaseUrl: event.target.value })} /></label>
      <label>Weather provider URL<input value={settings.weatherBaseUrl} onChange={(event) => onSettingsChange({ weatherBaseUrl: event.target.value })} /></label>
      <label>Overpass API URL<input value={settings.overpassApiUrl} onChange={(event) => onSettingsChange({ overpassApiUrl: event.target.value })} /></label>
      <fieldset className="motion-preference-control">
        <legend>Animations &amp; effects</legend>
        <div className="motion-preference-options" role="radiogroup" aria-label="Animations and effects">
          {(['on', 'auto', 'off'] as const).map((preference) => <label key={preference} className={(settings.motionPreference ?? 'auto') === preference ? 'selected' : ''}>
            <input type="radio" name="motionPreference" value={preference} checked={(settings.motionPreference ?? 'auto') === preference} onChange={() => onSettingsChange({ motionPreference: preference })} />
            <span>{preference[0].toUpperCase() + preference.slice(1)}</span>
          </label>)}
        </div>
        <p className="settings-note">Auto follows your device’s reduced-motion setting.</p>
      </fieldset>
      <label className="toggle-row"><span>Calculate walking routes by default</span><input type="checkbox" checked={settings.calculateWalkingRoutes} onChange={(event) => onSettingsChange({ calculateWalkingRoutes: event.target.checked })} /></label>
      <label className="toggle-row"><span>Enable optional live data</span><input type="checkbox" checked={settings.liveDataEnabled} onChange={(event) => onSettingsChange({ liveDataEnabled: event.target.checked })} /></label>
      <section className="map-look-settings" aria-labelledby="map-look-title">
        <p className="memory-label">Map</p>
        <h3 id="map-look-title">Map look</h3>
        <p className="settings-note">Each effect is separate. The Layers button on the map has the same switches.</p>
        <MapLookControls mapLook={mapLook} mapStyle={mapStyle} />
      </section>
      <section className="map-style-settings" aria-labelledby="map-style-title">
        <p className="memory-label">Map</p>
        <h3 id="map-style-title">Map style</h3>
        <MapStyleControls mapLook={mapLook} mapStyle={mapStyle} motionEnabled={motionEnabled} activePersona={activePersona} companionSpriteUrl={activeSprite?.src ?? null} />
      </section>
      <section className="storage-overview" aria-labelledby="storage-overview-title">
        <div className="storage-overview-heading"><div><p className="storage-label">Browser storage</p><h3 id="storage-overview-title">Storage overview</h3></div><button type="button" onClick={onRefreshStorageOverview}>Refresh</button></div>
        {storageError && <p className="connection-error" role="alert">{storageError}</p>}
        {!storageOverview && <p className="settings-note">Checking local storage…</p>}
        {storageOverview && <>
          <p className="settings-note">{storageOverview.browserStorage.usage === null
            ? 'Browser storage usage estimate unavailable.'
            : `${formatBytes(storageOverview.browserStorage.usage)} used${storageOverview.browserStorage.quota === null ? '' : ` of ${formatBytes(storageOverview.browserStorage.quota)} available`}.`}</p>
          <div className="storage-group">
            <p className="storage-label">Offline map zones</p>
            {storageOverview.zones.length === 0 && <p className="settings-note">No offline zones saved.</p>}
            {storageOverview.zones.map(({ zone, selected, tileCount, tileBytes, indexedPlaces, indexBytes }) => {
              const [west, south, east, north] = zone.bounds
              return <div className="storage-entry" key={zone.id}>
                <strong>{zone.label}{selected ? ' · Selected for caching' : ''}</strong>
                <span>Bounds: {west.toFixed(4)}°, {south.toFixed(4)}° to {east.toFixed(4)}°, {north.toFixed(4)}°</span>
                <span>{tileCount} tiles · {indexedPlaces} indexed places · {formatBytes(tileBytes)} tile data referenced · {formatBytes(indexBytes)} index</span>
                <button type="button" onClick={() => removeZoneWithConfirmation(zone.id, zone.label)}>Remove zone</button>
              </div>
            })}
            <p className="settings-note">{storageOverview.mapTiles.count} unique tiles · {formatBytes(storageOverview.mapTiles.bytes)}; {storageOverview.mapResources.count} map resources · {formatBytes(storageOverview.mapResources.bytes)}.</p>
            <button type="button" onClick={() => clearWithConfirmation('all offline map tiles, zones, and place indexes', onClearOfflineMapData)}>Clear all map data</button>
          </div>
          <div className="storage-group">
            <p className="storage-label">Journey and messages</p>
            <p className="settings-note">{storageOverview.journey.journeys} saved journey{storageOverview.journey.journeys === 1 ? '' : 's'} · {storageOverview.journey.conversations} conversations · {storageOverview.journey.messages} messages · {formatBytes(storageOverview.journey.bytes)} estimated. Message contents are not shown here; inspect them in the conversation UI.</p>
            <button type="button" onClick={() => exportBeforeJourneyAction('Delete', onDeleteJourney)}>Export &amp; delete journey</button>
          </div>
          <div className="storage-group">
            <p className="storage-label">Other cached data</p>
            <StorageCacheRow label="App resources" summary={storageOverview.appCache} onClear={() => clearWithConfirmation('cached app resources', onClearOfflineData)} />
            <StorageCacheRow label="Geocoder results" summary={storageOverview.geocoderResults} onClear={() => clearWithConfirmation('cached geocoder results', onClearGeocoderResults)} />
            <StorageCacheRow label="Live data" summary={storageOverview.liveData} onClear={() => clearWithConfirmation('cached live data', onClearLiveData)} />
            <StorageCacheRow label="Persona art" summary={storageOverview.personaArt} onClear={() => clearWithConfirmation('saved persona art', onClearPersonaArt)} />
          </div>
        </>}
      </section>
      <div className="offline-cache">
        <p className="memory-label">Local PMTiles map</p>
        <label>Choose a .pmtiles archive<input type="file" accept=".pmtiles,application/octet-stream" onChange={(event) => { onSelectLocalPmtiles(event.target.files?.[0]); event.currentTarget.value = '' }} /></label>
        <p className="settings-note">{localPmtilesLoading ? 'Validating archive…' : localPmtilesFileName ? `${localPmtilesFileName} is active for this browser session.` : 'No local archive selected. Your file stays in this browser session and is not uploaded.'}</p>
        {localPmtilesFileName && <button type="button" onClick={onClearLocalPmtiles}>Use online map instead</button>}
        {localPmtilesError && <p className="connection-error" role="alert">{localPmtilesError}</p>}
        <p className="settings-note">Vector archives need metadata and common water, land, building, or road layers; raster archives are also supported. The local style omits labels to avoid online glyph requests.</p>
      </div>
      <p className="settings-note">Saved journey destinations: {destinationCount}. Scene events: {eventCount}. {summaryState === 'loading' ? 'Updating conversation summary…' : conversationSummary ? 'Long-conversation summary available.' : ''}</p>
      <div className="journey-memory">
        <p className="memory-label">Journey memory</p>
        {(Object.keys(MEMORY_LABELS) as MemoryKind[]).map((kind) => <div className="memory-group" key={kind}>
          <label>{MEMORY_LABELS[kind]}<div className="memory-entry">
            <input value={journeyItem[kind]} onChange={(event) => onJourneyItemChange(kind, event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); onAddJourneyItem(kind) } }} placeholder={`Add ${MEMORY_LABELS[kind].toLowerCase()}`} />
            <button type="button" onClick={() => onAddJourneyItem(kind)}>Add</button>
          </div></label>
          {memory[kind].length > 0 && <ul className="memory-values">{memory[kind].map((value) => <li key={value}><span>{value}</span><button type="button" onClick={() => onRemoveJourneyItem(kind, value)} aria-label={`Remove ${value}`}>×</button></li>)}</ul>}
        </div>)}
      </div>
      <div className="journey-transfer">
        <p className="memory-label">Journey file</p>
        <div className="settings-actions"><button type="button" onClick={onExportJourney}>Export JSON</button><button type="button" onClick={() => importInputRef.current?.click()}>Import JSON</button></div>
        <input ref={importInputRef} type="file" accept="application/json,.json" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) onImportJourney(file) }} />
        {journeyTransferMessage && <p className="connection-ready">{journeyTransferMessage}</p>}
        {journeyTransferError && <p className="connection-error">{journeyTransferError}</p>}
      </div>
      <div className="settings-actions"><button type="button" onClick={() => exportBeforeJourneyAction('Reset', onResetJourney)}>Reset journey</button></div>
      <p className="settings-note">Settings stay in this browser. API keys are not safe to share in a public static deployment.</p>
    </aside>
  )
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`
}

function StorageCacheRow({ label, summary, onClear }: { label: string; summary: { count: number; bytes: number }; onClear: () => void }) {
  return <div className="storage-cache-row"><span>{label}: {summary.count} item{summary.count === 1 ? '' : 's'} · {formatBytes(summary.bytes)}</span><button type="button" onClick={onClear}>Clear</button></div>
}
