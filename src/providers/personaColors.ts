export const PERSONA_COLOR_OPTIONS = [
  { id: 'ember', label: 'Ember', color: '#ff725e' },
  { id: 'lagoon', label: 'Lagoon', color: '#48c7ad' },
  { id: 'sky', label: 'Sky', color: '#7b9cff' },
  { id: 'orchid', label: 'Orchid', color: '#c084fc' },
  { id: 'rose', label: 'Rose', color: '#f472b6' },
  { id: 'marigold', label: 'Marigold', color: '#ffd166' },
  { id: 'cyan', label: 'Cyan', color: '#4dd0e1' },
  { id: 'tangerine', label: 'Tangerine', color: '#ff9f5b' },
] as const

export type PersonaColor = (typeof PERSONA_COLOR_OPTIONS)[number]['color']

export function isPersonaColor(value: unknown): value is PersonaColor {
  return typeof value === 'string' && PERSONA_COLOR_OPTIONS.some((option) => option.color === value)
}

/** Keep uncustomized personas visually distinct without persisting a generated color. */
export function resolvePersonaColor(personaId: string, explicitColor?: string): PersonaColor {
  if (isPersonaColor(explicitColor)) return explicitColor
  let hash = 0
  for (const character of personaId) {
    hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0
  }
  return PERSONA_COLOR_OPTIONS[(hash >>> 0) % PERSONA_COLOR_OPTIONS.length].color
}
