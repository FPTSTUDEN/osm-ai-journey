/**
 * Street graph for walk mode (TODO-gameplay.md 4.2): built from the map's `transportation` tiles, walked along with keys.
 * Pure functions only; MapCanvas reads the tiles and moves the marker.
 */

export type LngLat = [number, number]
export type Bounds = [west: number, south: number, east: number, north: number]

/** A street line as read from one tile. `bounds` is the tile it came from: lines are clipped to it so tile buffers don't double up. */
export type StreetLine = { coordinates: LngLat[]; kind: string; brunnel?: string; bounds?: Bounds; name?: string }

export type StreetEdge = {
  id: number
  from: number
  to: number
  points: LngLat[]
  /** Distance in metres from `from` to each point. */
  distances: number[]
  length: number
  kind: string
  /** The street's name from the map tiles, if one was recorded. */
  name?: string
}

export type StreetGraph = { nodes: LngLat[]; edges: StreetEdge[]; edgesAt: number[][] }

/** Where the traveller stands: `along` metres from the edge's `from` node, facing `to` (1) or `from` (-1). */
export type WalkPosition = { edge: number; along: number; direction: 1 | -1 }
export type Turn = 'left' | 'right' | null

/** OpenMapTiles `transportation` classes a person can walk on. Motorways, trunks, rail, transit and ferries are left out. */
export const WALKABLE_CLASSES = new Set(['path', 'track', 'minor', 'service', 'tertiary', 'secondary', 'primary'])

const EARTH_RADIUS = 6_371_008.8
const RADIANS = Math.PI / 180

/** Metres between two points (equirectangular; accurate to well under 1% over a few kilometres). */
export function metresBetween(a: LngLat, b: LngLat): number {
  const x = (b[0] - a[0]) * RADIANS * Math.cos(((a[1] + b[1]) / 2) * RADIANS)
  const y = (b[1] - a[1]) * RADIANS
  return Math.hypot(x, y) * EARTH_RADIUS
}

/** Compass bearing from a to b in degrees (0 = north, 90 = east). */
export function bearingBetween(a: LngLat, b: LngLat): number {
  const x = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * RADIANS)
  const y = b[1] - a[1]
  return (Math.atan2(x, y) / RADIANS + 360) % 360
}

/** Signed difference from bearing a to bearing b, in (-180, 180]. Negative is a left turn. */
export function turnAngle(a: number, b: number): number {
  const difference = ((b - a) % 360 + 540) % 360 - 180
  return difference === -180 ? 180 : difference
}

/** The geographic bounds of a web-mercator tile. */
export function tileBounds(z: number, x: number, y: number): Bounds {
  const n = 2 ** z
  const lng = (column: number) => (column / n) * 360 - 180
  const lat = (row: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * row) / n))) / RADIANS
  return [lng(x), lat(y + 1), lng(x + 1), lat(y)]
}

/** Clip a line to bounds (Liang-Barsky per segment). Returns the pieces inside, each with at least two points. */
export function clipLine(coordinates: LngLat[], [west, south, east, north]: Bounds): LngLat[][] {
  const pieces: LngLat[][] = []
  let current: LngLat[] = []
  const finish = () => {
    if (current.length > 1) pieces.push(current)
    current = []
  }
  for (let index = 0; index < coordinates.length - 1; index += 1) {
    const [x0, y0] = coordinates[index]
    const [x1, y1] = coordinates[index + 1]
    const dx = x1 - x0
    const dy = y1 - y0
    let t0 = 0
    let t1 = 1
    let inside = true
    for (const [p, q] of [[-dx, x0 - west], [dx, east - x0], [-dy, y0 - south], [dy, north - y0]]) {
      if (p === 0) {
        if (q < 0) inside = false
        continue
      }
      const t = q / p
      if (p < 0) t0 = Math.max(t0, t)
      else t1 = Math.min(t1, t)
    }
    if (!inside || t0 > t1) {
      finish()
      continue
    }
    const start: LngLat = [x0 + t0 * dx, y0 + t0 * dy]
    const end: LngLat = [x0 + t1 * dx, y0 + t1 * dy]
    const last = current.at(-1)
    if (!last || last[0] !== start[0] || last[1] !== start[1]) {
      finish()
      current.push(start)
    }
    current.push(end)
    if (t1 < 1) finish()
  }
  finish()
  return pieces
}

/**
 * Build the graph. Points within `mergeMetres` of each other become one node, so streets join across tile edges.
 * A bridge or tunnel only joins other streets at its ends: its inner points are kept apart from the street it crosses.
 */
export function buildStreetGraph(lines: StreetLine[], mergeMetres = 0.5): StreetGraph {
  const nodes: LngLat[] = []
  const cells = new Map<string, number[]>()
  const first = lines.find((line) => line.coordinates.length)?.coordinates[0] ?? [0, 0]
  const metresPerLat = EARTH_RADIUS * RADIANS
  const metresPerLng = metresPerLat * Math.cos(first[1] * RADIANS)

  const nodeFor = (point: LngLat, layer: string) => {
    const cx = Math.floor((point[0] * metresPerLng) / mergeMetres)
    const cy = Math.floor((point[1] * metresPerLat) / mergeMetres)
    for (let ox = -1; ox <= 1; ox += 1) {
      for (let oy = -1; oy <= 1; oy += 1) {
        for (const id of cells.get(`${layer}:${cx + ox}:${cy + oy}`) ?? []) {
          if (metresBetween(nodes[id], point) <= mergeMetres) return id
        }
      }
    }
    const id = nodes.push(point) - 1
    const key = `${layer}:${cx}:${cy}`
    const existing = cells.get(key)
    if (existing) existing.push(id)
    else cells.set(key, [id])
    return id
  }

  const pieces: { ids: number[]; kind: string; name?: string }[] = []
  for (const line of lines) {
    if (!WALKABLE_CLASSES.has(line.kind)) continue
    const parts = line.bounds ? clipLine(line.coordinates, line.bounds) : [line.coordinates]
    const raised = line.brunnel === 'bridge' || line.brunnel === 'tunnel' ? line.brunnel : ''
    for (const part of parts) {
      const ids: number[] = []
      part.forEach((point, index) => {
        const end = index === 0 || index === part.length - 1
        const id = nodeFor(point, end ? '' : raised)
        if (ids.at(-1) !== id) ids.push(id)
      })
      if (ids.length > 1) pieces.push({ ids, kind: line.kind, name: line.name })
    }
  }

  // A node is a junction when it ends a piece or more than one piece passes through it.
  const uses = new Map<number, number>()
  const ends = new Set<number>()
  for (const { ids } of pieces) {
    ids.forEach((id) => uses.set(id, (uses.get(id) ?? 0) + 1))
    ends.add(ids[0])
    ends.add(ids[ids.length - 1])
  }
  const isJunction = (id: number) => ends.has(id) || (uses.get(id) ?? 0) > 1

  const edges: StreetEdge[] = []
  const seen = new Set<string>()
  const addEdge = (ids: number[], kind: string, name?: string) => {
    if (ids.length < 2) return
    const forward = ids.join(',')
    const backward = [...ids].reverse().join(',')
    const key = forward < backward ? forward : backward
    // The same street is often in two neighbouring tiles; after clipping and joining, the copies have the same nodes.
    if (seen.has(key)) return
    seen.add(key)
    const points = ids.map((id) => nodes[id])
    const distances = [0]
    for (let index = 1; index < points.length; index += 1) distances.push(distances[index - 1] + metresBetween(points[index - 1], points[index]))
    edges.push({ id: edges.length, from: ids[0], to: ids[ids.length - 1], points, distances, length: distances[distances.length - 1], kind, name })
  }
  for (const { ids, kind, name } of pieces) {
    let start = 0
    for (let index = 1; index < ids.length; index += 1) {
      if (isJunction(ids[index]) || index === ids.length - 1) {
        addEdge(ids.slice(start, index + 1), kind, name)
        start = index
      }
    }
  }

  const edgesAt: number[][] = nodes.map(() => [])
  for (const edge of edges) {
    edgesAt[edge.from].push(edge.id)
    if (edge.to !== edge.from) edgesAt[edge.to].push(edge.id)
  }
  return { nodes, edges, edgesAt }
}

/** The point and segment index at `along` metres on an edge. */
function pointOnEdge(edge: StreetEdge, along: number): { point: LngLat; segment: number } {
  const clamped = Math.min(Math.max(along, 0), edge.length)
  let segment = 0
  while (segment < edge.points.length - 2 && edge.distances[segment + 1] < clamped) segment += 1
  const span = edge.distances[segment + 1] - edge.distances[segment]
  const t = span > 0 ? (clamped - edge.distances[segment]) / span : 0
  const a = edge.points[segment]
  const b = edge.points[segment + 1]
  return { point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], segment }
}

/** Where a position is on the map and which way the traveller faces. */
export function positionPoint(graph: StreetGraph, position: WalkPosition): { coordinates: LngLat; bearing: number } {
  const edge = graph.edges[position.edge]
  const { point, segment } = pointOnEdge(edge, position.along)
  const a = edge.points[segment]
  const b = edge.points[segment + 1]
  return { coordinates: point, bearing: position.direction === 1 ? bearingBetween(a, b) : bearingBetween(b, a) }
}

/** The name of the street the traveller is standing on, if the tiles recorded one. */
export function streetNameAt(graph: StreetGraph, position: WalkPosition): string | undefined {
  return graph.edges[position.edge].name
}

/** The nearest point on any street within `maxMetres`, facing along the street. Null when there is none. */
export function snapToStreet(graph: StreetGraph, point: LngLat, maxMetres: number, preferBearing?: number): WalkPosition | null {
  let best: { edge: number; along: number; distance: number; bearing: number } | null = null
  const metresPerLng = Math.cos(point[1] * RADIANS)
  for (const edge of graph.edges) {
    for (let index = 0; index < edge.points.length - 1; index += 1) {
      const a = edge.points[index]
      const b = edge.points[index + 1]
      const ax = (a[0] - point[0]) * metresPerLng
      const ay = a[1] - point[1]
      const bx = (b[0] - point[0]) * metresPerLng
      const by = b[1] - point[1]
      const dx = bx - ax
      const dy = by - ay
      const lengthSquared = dx * dx + dy * dy
      const t = lengthSquared > 0 ? Math.min(Math.max(-(ax * dx + ay * dy) / lengthSquared, 0), 1) : 0
      const nearest: LngLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      const distance = metresBetween(nearest, point)
      if (distance <= maxMetres && (!best || distance < best.distance)) {
        best = { edge: edge.id, along: edge.distances[index] + t * (edge.distances[index + 1] - edge.distances[index]), distance, bearing: bearingBetween(a, b) }
      }
    }
  }
  if (!best) return null
  const direction = preferBearing !== undefined && Math.abs(turnAngle(preferBearing, best.bearing)) > 90 ? -1 : 1
  return { edge: best.edge, along: best.along, direction }
}

/** Bearing of an edge leaving `node`, measured over its first few metres so tiny kinks don't decide the turn. */
function bearingLeaving(edge: StreetEdge, node: number): number {
  const points = edge.from === node ? edge.points : [...edge.points].reverse()
  const start = points[0]
  const ahead = points.find((point) => metresBetween(start, point) >= 8) ?? points[points.length - 1]
  return bearingBetween(start, ahead)
}

/** Bearing of an edge arriving at `node`. */
function bearingArriving(edge: StreetEdge, node: number): number {
  return (bearingLeaving(edge, node) + 180) % 360
}

/**
 * The edge to take at `node` when arriving with `bearing`. Without a turn, the straightest one. With a turn, the
 * sharpest branch on that side (at least 20° off straight); if there is none on that side, straight on.
 */
export function chooseBranch(graph: StreetGraph, node: number, bearing: number, cameFrom: number | null, turn: Turn): { edge: number; turned: boolean } | null {
  const options = graph.edgesAt[node]
    .filter((id) => id !== cameFrom || graph.edges[id].from === graph.edges[id].to)
    .map((id) => ({ id, angle: turnAngle(bearing, bearingLeaving(graph.edges[id], node)) }))
  if (!options.length) return null
  if (turn) {
    const side = options.filter((option) => (turn === 'left' ? option.angle < -20 : option.angle > 20))
    if (side.length) {
      const pick = side.reduce((best, option) => (turn === 'left' ? option.angle < best.angle : option.angle > best.angle) ? option : best)
      return { edge: pick.id, turned: true }
    }
  }
  const straight = options.reduce((best, option) => Math.abs(option.angle) < Math.abs(best.angle) ? option : best)
  return { edge: straight.id, turned: false }
}

export function enter(graph: StreetGraph, edgeId: number, node: number): WalkPosition {
  const edge = graph.edges[edgeId]
  return edge.from === node ? { edge: edgeId, along: 0, direction: 1 } : { edge: edgeId, along: edge.length, direction: -1 }
}

export type WalkStep = {
  position: WalkPosition
  coordinates: LngLat
  bearing: number
  /** Metres actually walked; less than requested when the traveller reaches a dead end. */
  distanceWalked: number
  /** The walk ended at a node with no way on. */
  deadEnd: boolean
  /** A picked turn was used at a junction on this step. */
  turned: boolean
}

/** Walk `metres` forward, taking `turn` at the first junction that offers it and going straight at the others. */
export function walkAlong(graph: StreetGraph, start: WalkPosition, metres: number, turn: Turn = null): WalkStep {
  let position = { ...start }
  const requested = Math.max(0, metres)
  let remaining = requested
  let turned = false
  let deadEnd = false
  for (let guard = 0; guard < 1000; guard += 1) {
    const edge = graph.edges[position.edge]
    const left = position.direction === 1 ? edge.length - position.along : position.along
    if (remaining <= left) {
      position.along += position.direction * remaining
      remaining = 0
      break
    }
    remaining -= left
    const node = position.direction === 1 ? edge.to : edge.from
    position.along = position.direction === 1 ? edge.length : 0
    const branch = chooseBranch(graph, node, bearingArriving(edge, node), edge.id, turned ? null : turn)
    if (!branch) {
      deadEnd = true
      break
    }
    if (branch.turned) turned = true
    position = enter(graph, branch.edge, node)
  }
  return { position, ...positionPoint(graph, position), distanceWalked: requested - remaining, deadEnd, turned }
}

/** A junction ahead of the traveller, with each branch leaving it. */
export type JunctionAhead = {
  /** Distance in metres from the traveller to the junction. */
  distance: number
  /** The junction's coordinates on the map. */
  coordinates: LngLat
  /** Each branch leaving the junction: angle from straight ahead (negative = left, positive = right), absolute compass bearing, street name, and whether it is the branch the traveller has picked with A/D. */
  branches: Array<{ angle: number; bearing: number; name?: string; isPicked: boolean }>
}

/** Junctions within `maxMetres` ahead of the traveller, with the branches at each. Walked along the current street; at each junction the straightest continuation is followed to find the next one. `turn` marks the branch the traveller picked with A/D at the first junction that offers it. */
export function junctionsAhead(graph: StreetGraph, start: WalkPosition, maxMetres = 30, turn: Turn = null): JunctionAhead[] {
  const result: JunctionAhead[] = []
  let position = { ...start }
  let remaining = maxMetres
  let turnUsed = false

  for (let guard = 0; guard < 1000; guard += 1) {
    const edge = graph.edges[position.edge]
    const left = position.direction === 1 ? edge.length - position.along : position.along
    if (left >= remaining) break

    remaining -= left
    const node = position.direction === 1 ? edge.to : edge.from
    const bearing = bearingArriving(edge, node)

    const options = graph.edgesAt[node]
      .filter((id) => id !== edge.id || graph.edges[id].from === graph.edges[id].to)
    if (options.length > 1) {
      let pickedEdge: number | null = null
      if (turn && !turnUsed) {
        const chosen = chooseBranch(graph, node, bearing, edge.id, turn)
        if (chosen?.turned) {
          pickedEdge = chosen.edge
          turnUsed = true
        }
      }
      result.push({
        distance: maxMetres - remaining,
        coordinates: graph.nodes[node],
        branches: options.map((id) => {
          const e = graph.edges[id]
          const branchBearing = bearingLeaving(e, node)
          return { angle: turnAngle(bearing, branchBearing), bearing: branchBearing, name: e.name, isPicked: id === pickedEdge }
        }),
      })
    }

    const straight = options.length
      ? options.reduce((best, id) => {
        const e = graph.edges[id]
        const angle = Math.abs(turnAngle(bearing, bearingLeaving(e, node)))
        return angle < best.angle ? { id, angle } : best
      }, { id: options[0], angle: Math.abs(turnAngle(bearing, bearingLeaving(graph.edges[options[0]], node))) })
      : null
    if (!straight) break
    position = enter(graph, straight.id, node)
  }

  return result
}

/** Turn around on the spot. */
export function turnAround(position: WalkPosition): WalkPosition {
  return { ...position, direction: position.direction === 1 ? -1 : 1 }
}

/**
 * Standing at (or within `nearMetres` of) a junction, turn onto the branch on that side straight away.
 * Returns null when there is no junction nearby or no branch on that side.
 */
export function turnAtJunction(graph: StreetGraph, position: WalkPosition, turn: 'left' | 'right', nearMetres = 3): WalkPosition | null {
  const edge = graph.edges[position.edge]
  const { bearing } = positionPoint(graph, position)
  const candidates: { node: number; distance: number }[] = [
    { node: edge.from, distance: position.along },
    { node: edge.to, distance: edge.length - position.along },
  ]
  for (const { node, distance } of candidates.sort((a, b) => a.distance - b.distance)) {
    if (distance > nearMetres || graph.edgesAt[node].length < 3) continue
    const branch = chooseBranch(graph, node, bearing, null, turn)
    if (branch?.turned) return enter(graph, branch.edge, node)
  }
  return null
}

/** A named line from the OpenMapTiles `transportation_name` layer. */
export type NameLine = { coordinates: LngLat[]; name: string }

/** Metres from a point to the nearest point of a line. */
function metresToLine(point: LngLat, line: LngLat[]): number {
  const scale = Math.cos(point[1] * RADIANS)
  let best = Number.POSITIVE_INFINITY
  for (let index = 0; index < line.length - 1; index += 1) {
    const a = line[index]
    const b = line[index + 1]
    const ax = (a[0] - point[0]) * scale
    const ay = a[1] - point[1]
    const dx = (b[0] - a[0]) * scale
    const dy = b[1] - a[1]
    const lengthSquared = dx * dx + dy * dy
    const t = lengthSquared > 0 ? Math.min(Math.max(-(ax * dx + ay * dy) / lengthSquared, 0), 1) : 0
    best = Math.min(best, metresBetween([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], point))
  }
  return best
}

/** The point halfway along a line. */
function midpoint(line: LngLat[]): LngLat {
  let total = 0
  for (let index = 1; index < line.length; index += 1) total += metresBetween(line[index - 1], line[index])
  let walked = 0
  for (let index = 1; index < line.length; index += 1) {
    const step = metresBetween(line[index - 1], line[index])
    if (walked + step >= total / 2) {
      const t = step > 0 ? (total / 2 - walked) / step : 0
      const [a, b] = [line[index - 1], line[index]]
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    }
    walked += step
  }
  return line[0]
}

/**
 * Name each street line after the `transportation_name` line running along it. OpenMapTiles keeps street names only
 * in that layer; the `transportation` lines the graph is built from have none. A line takes the name of the nearest
 * named line within `maxMetres` of its midpoint, and lines that already have a name keep it.
 */
export function nameStreetLines(lines: StreetLine[], names: NameLine[], maxMetres = 3): StreetLine[] {
  if (!names.length) return lines
  const anchorLatitude = names[0].coordinates[0]?.[1] ?? 0
  const metresPerLat = EARTH_RADIUS * RADIANS
  const metresPerLng = metresPerLat * Math.cos(anchorLatitude * RADIANS)
  const cellSize = Math.max(50, maxMetres * 8)
  const cell = (point: LngLat) => [
    Math.floor((point[0] * metresPerLng) / cellSize),
    Math.floor((point[1] * metresPerLat) / cellSize),
  ] as const
  const byCell = new Map<string, number[]>()
  const addToCell = (x: number, y: number, index: number) => {
    const key = `${x}:${y}`
    const entries = byCell.get(key)
    if (entries) entries.push(index)
    else byCell.set(key, [index])
  }
  const boxes = names.map(({ coordinates }) => {
    const lngs = coordinates.map((point) => point[0])
    const lats = coordinates.map((point) => point[1])
    return [
      Math.min(...lngs) * metresPerLng - maxMetres,
      Math.min(...lats) * metresPerLat - maxMetres,
      Math.max(...lngs) * metresPerLng + maxMetres,
      Math.max(...lats) * metresPerLat + maxMetres,
    ]
  })
  boxes.forEach(([west, south, east, north], index) => {
    const minX = Math.floor(west / cellSize)
    const minY = Math.floor(south / cellSize)
    const maxX = Math.floor(east / cellSize)
    const maxY = Math.floor(north / cellSize)
    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) addToCell(x, y, index)
    }
  })
  return lines.map((line) => {
    if (line.name || line.coordinates.length < 2) return line
    const middle = midpoint(line.coordinates)
    const [x, y] = cell(middle)
    let bestName: string | undefined
    let bestDistance = maxMetres
    for (const index of byCell.get(`${x}:${y}`) ?? []) {
      const distance = metresToLine(middle, names[index].coordinates)
      if (distance <= bestDistance) {
        bestDistance = distance
        bestName = names[index].name
      }
    }
    return bestName ? { ...line, name: bestName } : line
  })
}

/** A position the traveller passed through, with the time it was there (performance.now()). */
export type TrailPoint = { time: number; coordinates: LngLat }

/**
 * Where the traveller was at `time`, interpolated along the recorded trail. Before the trail starts it is the first
 * point; after it ends, the last. The companion uses this to trail the traveller by a fixed lag.
 */
export function trailPointAt(trail: TrailPoint[], time: number): LngLat | null {
  if (!trail.length) return null
  if (time <= trail[0].time) return trail[0].coordinates
  for (let index = 0; index < trail.length - 1; index += 1) {
    const a = trail[index]
    const b = trail[index + 1]
    if (time <= b.time) {
      const t = b.time > a.time ? (time - a.time) / (b.time - a.time) : 1
      return [a.coordinates[0] + (b.coordinates[0] - a.coordinates[0]) * t, a.coordinates[1] + (b.coordinates[1] - a.coordinates[1]) * t]
    }
  }
  return trail[trail.length - 1].coordinates
}

/** Shortest path from `fromNode` to `toNode` on the street graph, as a list of edge IDs (Dijkstra, edge length = weight). */
export function shortestPath(graph: StreetGraph, fromNode: number, toNode: number): number[] | null {
  if (fromNode === toNode) return []
  const n = graph.nodes.length
  const dist = new Array(n).fill(Infinity)
  const prevEdge = new Array<number | null>(n).fill(null)
  const visited = new Uint8Array(n)
  dist[fromNode] = 0

  // Simple O(V^2) Dijkstra; the local graph is small enough for instant routing.
  for (let guard = 0; guard < n; guard += 1) {
    let u = -1
    let best = Infinity
    for (let i = 0; i < n; i += 1) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i]
        u = i
      }
    }
    if (u < 0 || u === toNode) break
    visited[u] = 1

    for (const edgeId of graph.edgesAt[u]) {
      const edge = graph.edges[edgeId]
      const v = edge.from === u ? edge.to : edge.from
      if (v === u || visited[v]) continue
      const nd = dist[u] + edge.length
      if (nd < dist[v]) {
        dist[v] = nd
        prevEdge[v] = edgeId
      }
    }
  }

  if (prevEdge[toNode] === null) return null

  const path: number[] = []
  let current = toNode
  while (current !== fromNode) {
    const edgeId = prevEdge[current]
    if (edgeId === null) return null
    path.push(edgeId)
    const edge = graph.edges[edgeId]
    current = edge.from === current ? edge.to : edge.from
  }
  path.reverse()
  return path
}

/** One stretch of a route: along `edge` from `from` metres to `to` metres (from > to means walking backwards). */
export type RouteLeg = { edge: number; from: number; to: number }

function nodeAlong(edge: StreetEdge, node: number): number {
  return edge.from === node ? 0 : edge.length
}

/**
 * The shortest walk from one position to another along the streets (tap-to-walk). It starts exactly where the
 * traveller stands and ends exactly at the target: no jumps to a node. Tries leaving by either end of the current
 * street and arriving by either end of the target street; on the same street it walks straight there. Null when
 * the two aren't connected.
 */
export function routeBetween(graph: StreetGraph, start: WalkPosition, target: WalkPosition): RouteLeg[] | null {
  const startEdge = graph.edges[start.edge]
  const targetEdge = graph.edges[target.edge]
  let best: { length: number; legs: RouteLeg[] } | null = null
  const consider = (legs: RouteLeg[]) => {
    const length = legs.reduce((sum, leg) => sum + Math.abs(leg.to - leg.from), 0)
    if (!best || length < best.length) best = { length, legs }
  }
  if (start.edge === target.edge) consider([{ edge: start.edge, from: start.along, to: target.along }])
  for (const leaveBy of [startEdge.from, startEdge.to]) {
    for (const arriveBy of [targetEdge.from, targetEdge.to]) {
      const middle = shortestPath(graph, leaveBy, arriveBy)
      if (!middle) continue
      const legs: RouteLeg[] = [{ edge: start.edge, from: start.along, to: nodeAlong(startEdge, leaveBy) }]
      let node = leaveBy
      for (const id of middle) {
        const edge = graph.edges[id]
        const next = edge.from === node ? edge.to : edge.from
        legs.push({ edge: id, from: nodeAlong(edge, node), to: nodeAlong(edge, next) })
        node = next
      }
      legs.push({ edge: target.edge, from: nodeAlong(targetEdge, arriveBy), to: target.along })
      consider(legs.filter((leg) => leg.from !== leg.to))
    }
  }
  return best ? (best as { legs: RouteLeg[] }).legs : null
}

/** Progress along a route: which leg, and how far along it (metres from the leg's start). */
export type RouteProgress = { leg: number; walked: number }

/**
 * Walk `metres` further along a route. Returns where the traveller now stands (facing the walking direction), the
 * new progress, and whether the end was reached.
 */
export function walkRoute(graph: StreetGraph, legs: RouteLeg[], progress: RouteProgress, metres: number): { position: WalkPosition; progress: RouteProgress; arrived: boolean; distanceWalked: number } {
  let { leg, walked } = progress
  const requested = Math.max(0, metres)
  let remaining = requested
  while (leg < legs.length) {
    const length = Math.abs(legs[leg].to - legs[leg].from)
    if (walked + remaining < length) {
      walked += remaining
      remaining = 0
      break
    }
    remaining -= length - walked
    leg += 1
    walked = 0
  }
  const arrived = leg >= legs.length
  const current = legs[Math.min(leg, legs.length - 1)]
  const direction: 1 | -1 = current.to >= current.from ? 1 : -1
  const along = arrived ? current.to : current.from + direction * walked
  return { position: { edge: current.edge, along, direction }, progress: { leg, walked }, arrived, distanceWalked: requested - remaining }
}

/** The map coordinates along a route, from the first leg's start to the last leg's end. Used to draw a faint route line. */
export function routeToCoordinates(graph: StreetGraph, legs: RouteLeg[]): LngLat[] {
  const points: LngLat[] = []
  for (const leg of legs) {
    const edge = graph.edges[leg.edge]
    const forward = leg.to >= leg.from
    const start = pointOnEdge(edge, leg.from)
    const end = pointOnEdge(edge, leg.to)
    points.push(start.point)
    if (forward) {
      for (let s = start.segment + 1; s <= end.segment; s += 1) points.push(edge.points[s])
    } else {
      for (let s = start.segment - 1; s >= end.segment; s -= 1) points.push(edge.points[s])
    }
    points.push(end.point)
  }
  return points
}
