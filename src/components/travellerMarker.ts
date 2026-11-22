import type { TravellerMarker } from '../providers/mapStyle'

export function travellerMarkerMarkup(marker: TravellerMarker): string {
  switch (marker) {
    case 'pin':
      return '<svg viewBox="0 0 28 36" aria-hidden="true"><path d="M14 1C6.8 1 1 6.8 1 14c0 9.3 13 21 13 21s13-11.7 13-21C27 6.8 21.2 1 14 1Z" fill="#d5ef9a" stroke="#172521" stroke-width="2"/><circle cx="14" cy="14" r="4" fill="#172521"/></svg>'
    case 'pulsing-dot':
      return '<span class="traveller-marker-dot" aria-hidden="true"></span>'
    case 'initial-token':
      return '<span class="traveller-marker-token" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="m12 4 2.3 6.2L20 12l-5.7 1.8L12 20l-2.3-6.2L4 12l5.7-1.8L12 4Z"/></svg></span>'
    case 'direction-arrow':
      return '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M14 2 24 25l-10-5-10 5L14 2Z" fill="#d5ef9a" stroke="#172521" stroke-width="2" stroke-linejoin="round"/><path d="m14 7 0 11" stroke="#172521" stroke-width="1.5"/></svg>'
  }
}

export function createTravellerMarkerElement(marker: TravellerMarker, placeName: string, motionEnabled: boolean, bearing: number): HTMLElement {
  const element = document.createElement('div')
  element.className = `traveller-map-marker traveller-map-marker--${marker}`
  element.setAttribute('role', 'img')
  element.setAttribute('aria-label', `You are here: ${placeName}`)
  element.dataset.motionEnabled = String(motionEnabled)
  element.style.setProperty('--traveller-marker-size', marker === 'pulsing-dot' ? '14px' : '28px')
  if (marker === 'direction-arrow') element.style.setProperty('--traveller-marker-bearing', `${bearing}deg`)
  element.innerHTML = travellerMarkerMarkup(marker)
  return element
}
