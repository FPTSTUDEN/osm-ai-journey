import type { CompanionMarker } from '../providers/mapStyle'

export type CompanionMarkerOptions = {
  personaId: string
  name: string
  color: string
  spriteUrl: string | null
  marker: CompanionMarker
  motionEnabled: boolean
}

const faceTimers = new WeakMap<HTMLElement, number>()

function tokenFace(options: CompanionMarkerOptions): HTMLElement {
  if (options.spriteUrl) {
    const image = document.createElement('img')
    image.src = options.spriteUrl
    image.alt = ''
    return image
  }
  const initial = document.createElement('span')
  initial.className = 'companion-token-initial'
  initial.setAttribute('aria-hidden', 'true')
  initial.textContent = options.name.trim().charAt(0).toLocaleUpperCase() || '✦'
  return initial
}

export function createCompanionMarkerElement(options: CompanionMarkerOptions): HTMLElement {
  const element = document.createElement('div')
  element.className = 'companion-marker-anchor'
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'companion-map-token'
  button.setAttribute('aria-haspopup', 'dialog')
  button.setAttribute('aria-expanded', 'false')
  const art = document.createElement('span')
  art.className = 'companion-token-art'
  const face = tokenFace(options)
  face.classList.add('companion-token-face', 'companion-token-face-current')
  art.append(face)
  button.append(art)

  const card = document.createElement('div')
  card.className = 'companion-map-card'
  card.setAttribute('role', 'dialog')
  card.hidden = true
  const name = document.createElement('strong')
  name.className = 'companion-map-card-name'
  const talk = document.createElement('button')
  talk.type = 'button'
  talk.className = 'companion-map-card-talk'
  talk.textContent = 'Talk'
  const hide = document.createElement('button')
  hide.type = 'button'
  hide.className = 'companion-map-card-hide'
  hide.textContent = 'Hide companion on map'
  card.append(name, talk, hide)
  element.append(button, card)
  updateCompanionMarkerElement(element, options)
  return element
}

export function updateCompanionMarkerElement(element: HTMLElement, options: CompanionMarkerOptions) {
  const button = element.querySelector<HTMLButtonElement>('.companion-map-token')
  const cardName = element.querySelector<HTMLElement>('.companion-map-card-name')
  const art = element.querySelector<HTMLElement>('.companion-token-art')
  if (!button || !cardName || !art) return

  element.className = `companion-marker-anchor companion-marker-anchor--${options.marker}`
  element.dataset.motionEnabled = String(options.motionEnabled)
  element.style.setProperty('--companion-color', options.color)
  button.setAttribute('aria-label', `Companion: ${options.name}`)
  element.querySelector('.companion-map-card')?.setAttribute('aria-label', `Companion card for ${options.name}`)
  cardName.textContent = options.name

  const current = art.querySelector<HTMLElement>('.companion-token-face-current')
  const personaChanged = Boolean(element.dataset.personaId && element.dataset.personaId !== options.personaId)
  element.dataset.personaId = options.personaId
  const currentSource = current instanceof HTMLImageElement ? current.getAttribute('src') : null
  const sameImage = options.spriteUrl && currentSource === options.spriteUrl
  const sameInitial = !options.spriteUrl && !currentSource && current?.classList.contains('companion-token-initial') && !personaChanged
  if ((sameImage && !personaChanged) || sameInitial) {
    if (sameInitial && current) {
      current.textContent = options.name.trim().charAt(0).toLocaleUpperCase() || '✦'
    }
    return
  }

  const previousTimer = faceTimers.get(element)
  if (previousTimer) window.clearTimeout(previousTimer)
  const next = tokenFace(options)
  next.classList.add('companion-token-face', 'companion-token-face-current')
  if (!personaChanged || !options.motionEnabled || !current) {
    art.replaceChildren(next)
    return
  }

  current.classList.replace('companion-token-face-current', 'companion-token-face-outgoing')
  next.classList.replace('companion-token-face-current', 'companion-token-face-incoming')
  art.append(next)
  faceTimers.set(element, window.setTimeout(() => {
    current.remove()
    next.classList.replace('companion-token-face-incoming', 'companion-token-face-current')
    faceTimers.delete(element)
  }, 200))
}

export function closeCompanionCard(element: HTMLElement) {
  const card = element.querySelector<HTMLElement>('.companion-map-card')
  const button = element.querySelector<HTMLButtonElement>('.companion-map-token')
  if (!card || !button || card.hidden) return
  card.hidden = true
  button.setAttribute('aria-expanded', 'false')
}
