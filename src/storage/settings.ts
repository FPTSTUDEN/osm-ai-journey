import { DEFAULT_PERSONA, DEFAULT_PERSONA_ID, DEFAULT_SETTINGS } from '../providers/config'
import type { PersonaProfile, UserSettings } from '../types/domain'
import { normalizeMapLookChoices } from '../providers/mapLook'
import { normalizeMapStyleChoices } from '../providers/mapStyle'
import { isPersonaColor } from '../providers/personaColors'

const SETTINGS_KEY = 'osm-ai-journey.settings.v1'

export function normalizeStoryPresentationMode(value: unknown): NonNullable<UserSettings['storyPresentationMode']> {
  return value === 'visual-novel' || value === 'chat' ? value : 'novel'
}

export function normalizeNarrationMode(value: unknown): NonNullable<UserSettings['narrationMode']> {
  return value === 'simple' ? 'simple' : 'ai'
}

export function normalizeWalkingSpeed(value: unknown): NonNullable<UserSettings['walkingSpeed']> {
  return value === 'stroll' || value === 'brisk' ? value : 'normal'
}

export function normalizeSceneChanges(value: unknown): NonNullable<UserSettings['sceneChanges']> {
  return value === 'automatic' || value === 'only-when-i-choose' ? value : 'ask-me'
}

export function normalizeMotionPreference(value: unknown): NonNullable<UserSettings['motionPreference']> {
  return value === 'on' || value === 'off' ? value : 'auto'
}

export function normalizeMapPanelWidth(value: unknown): UserSettings['mapPanelWidth'] {
  return typeof value === 'number' && Number.isFinite(value) && value >= 200 && value <= 4000 ? Math.round(value) : undefined
}

export function normalizePersonaProfiles(value: unknown, legacy?: Partial<Pick<UserSettings, 'personaName' | 'personaInstructions'>>, availableSpriteIds: readonly string[] = [DEFAULT_PERSONA.spriteId]): PersonaProfile[] {
  if (!Array.isArray(value)) {
    if (legacy?.personaName || legacy?.personaInstructions) return [{
      ...DEFAULT_PERSONA,
      name: legacy.personaName || DEFAULT_PERSONA.name,
      instructions: legacy.personaInstructions || DEFAULT_PERSONA.instructions,
    }]
    return [DEFAULT_PERSONA]
  }
  const profiles = value.flatMap((item): PersonaProfile[] => {
    if (!item || typeof item !== 'object') return []
    const profile = item as Partial<PersonaProfile>
    if (typeof profile.id !== 'string' || !profile.id || typeof profile.name !== 'string' || typeof profile.instructions !== 'string') return []
    const spriteId = typeof profile.spriteId === 'string' && availableSpriteIds.includes(profile.spriteId) ? profile.spriteId : DEFAULT_PERSONA.spriteId
    return [{ id: profile.id, name: profile.name, instructions: profile.instructions, spriteId, ...(isPersonaColor(profile.color) ? { color: profile.color } : {}) }]
  })
  if (!profiles.length) return [DEFAULT_PERSONA]
  return profiles.some((profile) => profile.id === DEFAULT_PERSONA_ID) ? profiles : [DEFAULT_PERSONA, ...profiles]
}

export function loadSettings(availableSpriteIds: readonly string[] = [DEFAULT_PERSONA.spriteId]): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const saved = JSON.parse(raw) as Partial<UserSettings>
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      storyPresentationMode: normalizeStoryPresentationMode(saved.storyPresentationMode),
      narrationMode: normalizeNarrationMode(saved.narrationMode),
      walkingSpeed: normalizeWalkingSpeed(saved.walkingSpeed),
      motionPreference: normalizeMotionPreference(saved.motionPreference),
      sceneChanges: normalizeSceneChanges(saved.sceneChanges),
      mapPanelWidth: normalizeMapPanelWidth(saved.mapPanelWidth),
      mapLook: normalizeMapLookChoices(saved.mapLook),
      mapStyle: normalizeMapStyleChoices(saved.mapStyle),
      personaProfiles: normalizePersonaProfiles(saved.personaProfiles, saved, availableSpriteIds),
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: UserSettings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
}
