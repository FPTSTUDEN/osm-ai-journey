import type { PersonaSpriteId } from '../types/domain'
import { parsePersonaSpriteFilename } from './personaSprites'
import { MAP_STYLE_THEME_DEFINITIONS, type MapStyleTheme } from './mapStyleThemes'

export type BundledPersonaSprite = NonNullable<ReturnType<typeof parsePersonaSpriteFilename>> & { src: string }

const spriteAssets = import.meta.glob<string>('../assets/sprites/*-sprite-*.*', { eager: true, query: '?url', import: 'default' })

export const PERSONA_SPRITES = Object.fromEntries(Object.entries(spriteAssets).flatMap(([path, src]) => {
  const metadata = parsePersonaSpriteFilename(path)
  return metadata ? [[metadata.id as PersonaSpriteId, { ...metadata, src }]] : []
})) as Record<PersonaSpriteId, BundledPersonaSprite>

export function personaSpriteForTheme(spriteId: PersonaSpriteId, theme: MapStyleTheme): BundledPersonaSprite | undefined {
  const current = PERSONA_SPRITES[spriteId]
  if (!current) return undefined
  const targetStyle = MAP_STYLE_THEME_DEFINITIONS[theme].spriteStyle
  return Object.values(PERSONA_SPRITES).find((sprite) => sprite.personaName === current.personaName && sprite.styleName.toLocaleLowerCase() === targetStyle)
}
