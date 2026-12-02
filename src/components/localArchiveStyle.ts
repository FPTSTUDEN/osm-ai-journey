/**
 * Builds a MapLibre StyleSpecification for a local PMTiles offline archive.
 *
 * Vector archives get a minimal but readable set of fill/line layers derived from the tile's
 * source layer names. Raster archives get a single raster layer over a dark background.
 */
import type { StyleSpecification } from 'maplibre-gl'
import { TileType } from 'pmtiles'
import type { LocalPmtilesArchive } from '../providers/localPmtiles'

export function localArchiveStyle(archive: LocalPmtilesArchive): StyleSpecification {
  const sourceKey = archive.pmtiles.source.getKey()
  const sourceUrl = `pmtiles://${sourceKey}`
  const sources: StyleSpecification['sources'] =
    archive.tileType === TileType.Mvt
      ? { offline: { type: 'vector', url: sourceUrl, bounds: archive.bounds, minzoom: archive.minZoom, maxzoom: archive.maxZoom, attribution: 'Local PMTiles archive' } }
      : { offline: { type: 'raster', tiles: [`${sourceUrl}/{z}/{x}/{y}`], bounds: archive.bounds, minzoom: archive.minZoom, maxzoom: archive.maxZoom, tileSize: 256, attribution: 'Local PMTiles archive' } }

  const layers: StyleSpecification['layers'] = [
    { id: 'offline-background', type: 'background', paint: { 'background-color': '#132b26' } },
  ]

  if (archive.tileType !== TileType.Mvt) {
    layers.push({ id: 'offline-raster', type: 'raster', source: 'offline', paint: { 'raster-opacity': 1 } })
    return { version: 8, sources, layers }
  }

  for (const sourceLayer of archive.vectorLayers) {
    const layerName = sourceLayer.toLowerCase()
    const layerId = sourceLayer.replace(/[^a-zA-Z0-9_-]/g, '-') || 'layer'
    let styled = false

    if (/water|ocean|lake|landcover|landuse|park|building|earth|land/.test(layerName)) {
      styled = true
      layers.push({
        id: `offline-fill-${layerId}`,
        type: 'fill',
        source: 'offline',
        'source-layer': sourceLayer,
        paint: {
          'fill-color': /water|ocean|lake/.test(layerName) ? '#315d66' : /building/.test(layerName) ? '#536258' : '#263f35',
          'fill-opacity': 0.9,
        },
      })
    }

    if (/road|transport|waterway|boundary|rail|path|bridge|tunnel/.test(layerName)) {
      styled = true
      layers.push({
        id: `offline-line-${layerId}`,
        type: 'line',
        source: 'offline',
        'source-layer': sourceLayer,
        paint: {
          'line-color': /waterway/.test(layerName) ? '#4c8490' : '#b4c58e',
          'line-width': 1.5,
          'line-opacity': 0.8,
        },
      })
    }

    if (!styled) {
      layers.push(
        { id: `offline-fill-${layerId}`, type: 'fill', source: 'offline', 'source-layer': sourceLayer, filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': '#31483a', 'fill-opacity': 0.8 } },
        { id: `offline-line-${layerId}`, type: 'line', source: 'offline', 'source-layer': sourceLayer, filter: ['==', '$type', 'LineString'], paint: { 'line-color': '#9daf82', 'line-width': 1.2, 'line-opacity': 0.8 } },
        { id: `offline-point-${layerId}`, type: 'circle', source: 'offline', 'source-layer': sourceLayer, filter: ['==', '$type', 'Point'], paint: { 'circle-color': '#d5ef9a', 'circle-radius': 2.5 } },
      )
    }
  }

  return { version: 8, sources, layers }
}
