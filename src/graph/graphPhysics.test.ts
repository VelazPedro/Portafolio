import { readFileSync } from 'node:fs'
import path from 'node:path'
import { forceCenter, forceLink, forceManyBody, forceSimulation, type SimulationNodeDatum } from 'd3-force'
import { describe, expect, it } from 'vitest'
import { portfolioGraphSchema } from '@/lib/graphSchema'
import type { GraphEdge, GraphNode, PortfolioGraph } from '@/lib/types'
import {
  PHYSICS,
  computeStaticLayout,
  configureForces,
  findNodeAt,
  nodeRadius,
  prepareGraphData,
  shouldCanvasHandleGesture,
} from './graphPhysics'

const graph: PortfolioGraph = portfolioGraphSchema.parse(
  JSON.parse(readFileSync(path.resolve(__dirname, '../../public/data/graph.json'), 'utf-8')),
)

type SimNode = GraphNode & SimulationNodeDatum
type SimLink = { source: string | SimNode; target: string | SimNode }

/** Reproduce la simulación que arma react-force-graph (link + charge + center) y le aplica nuestra config. */
function librarySimulation(nodes: SimNode[], links: SimLink[]) {
  const sim = forceSimulation<SimNode, SimLink>(nodes)
    .force('link', forceLink<SimNode, SimLink>(links).id((n) => n.id))
    .force('charge', forceManyBody())
    .force('center', forceCenter())
    .alphaDecay(PHYSICS.alphaDecay)
    .alphaMin(PHYSICS.alphaMin)
    .stop()
  configureForces({
    getForce: (name) => sim.force(name),
    setForce: (name, force) => {
      sim.force(name, force)
    },
  })
  return sim
}

function runToRest(sim: ReturnType<typeof librarySimulation>): number {
  let ticks = 0
  while (sim.alpha() >= PHYSICS.alphaMin && ticks < 10_000) {
    sim.tick()
    ticks++
  }
  return ticks
}

function cloneNodes(nodes: GraphNode[]): SimNode[] {
  return nodes.map((n) => ({ ...n }))
}

function maxDistanceFromCentroid(nodes: SimNode[]): number {
  const cx = nodes.reduce((s, n) => s + (n.x ?? 0), 0) / nodes.length
  const cy = nodes.reduce((s, n) => s + (n.y ?? 0), 0) / nodes.length
  return Math.max(...nodes.map((n) => Math.hypot((n.x ?? 0) - cx, (n.y ?? 0) - cy)))
}

describe('configureForces sobre una simulación d3 como la de react-force-graph', () => {
  it('converge dentro del cooldown: alpha bajo el umbral, sin NaN, en un radio acotado y sin vibrar', () => {
    const nodes = cloneNodes(graph.nodes)
    const sim = librarySimulation(nodes, graph.edges.map((e) => ({ source: e.source, target: e.target })))
    const ticks = runToRest(sim)

    expect(ticks).toBeLessThanOrEqual(PHYSICS.cooldownTicks)
    for (const n of nodes) {
      expect(Number.isFinite(n.x)).toBe(true)
      expect(Number.isFinite(n.y)).toBe(true)
      expect(Math.hypot(n.vx ?? 0, n.vy ?? 0)).toBeLessThan(0.5)
    }
    expect(maxDistanceFromCentroid(nodes)).toBeLessThan(800)
  })

  it('aplica charge y distancia de enlace propias (no los defaults de d3: -30 / 30)', () => {
    const nodes = cloneNodes(graph.nodes.slice(0, 2))
    const [a, b] = nodes
    if (!a || !b) throw new Error('faltan nodos')
    const sim = librarySimulation(nodes, [{ source: a.id, target: b.id }])
    runToRest(sim)
    const dist = Math.hypot((a.x ?? 0) - (b.x ?? 0), (a.y ?? 0) - (b.y ?? 0))
    expect(dist).toBeGreaterThan(PHYSICS.linkDistance * 0.8)
  })

  it('un nodo sin aristas no sale disparado: la gravedad lo mantiene cerca', () => {
    const nodes = cloneNodes(graph.nodes)
    const sim = librarySimulation(nodes, []) // todos huérfanos: solo repulsión
    runToRest(sim)
    expect(maxDistanceFromCentroid(nodes)).toBeLessThan(800)
  })

  it('los nodos no se superponen (collide)', () => {
    const nodes = cloneNodes(graph.nodes)
    const sim = librarySimulation(nodes, graph.edges.map((e) => ({ source: e.source, target: e.target })))
    runToRest(sim)
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const p = nodes[i]
        const q = nodes[j]
        if (!p || !q) continue
        const d = Math.hypot((p.x ?? 0) - (q.x ?? 0), (p.y ?? 0) - (q.y ?? 0))
        expect(d).toBeGreaterThanOrEqual((nodeRadius(p) + nodeRadius(q)) * 0.9)
      }
    }
  })
})

describe('computeStaticLayout (prefers-reduced-motion)', () => {
  it('da una posición finita a cada nodo, en un radio razonable', () => {
    const layout = computeStaticLayout(graph.nodes, graph.edges)
    expect([...layout.keys()].sort()).toEqual(graph.nodes.map((n) => n.id).sort())
    for (const { x, y } of layout.values()) {
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true)
      expect(Math.hypot(x, y)).toBeLessThan(800)
    }
  })

  it('es determinista: el mismo grafo da el mismo layout', () => {
    expect(computeStaticLayout(graph.nodes, graph.edges)).toEqual(computeStaticLayout(graph.nodes, graph.edges))
  })

  it('pone los nodos conectados más cerca que el promedio', () => {
    const layout = computeStaticLayout(graph.nodes, graph.edges)
    const dist = (a: string, b: string) => {
      const p = layout.get(a)
      const q = layout.get(b)
      if (!p || !q) throw new Error('falta posición')
      return Math.hypot(p.x - q.x, p.y - q.y)
    }
    const ids = graph.nodes.map((n) => n.id)
    const all: number[] = []
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) all.push(dist(ids[i] ?? '', ids[j] ?? ''))
    const avgAll = all.reduce((s, d) => s + d, 0) / all.length
    const linked = graph.edges.map((e) => dist(e.source, e.target))
    const avgLinked = linked.reduce((s, d) => s + d, 0) / linked.length
    expect(avgLinked).toBeLessThan(avgAll)
  })

  it('tolera un grafo vacío y aristas colgantes', () => {
    expect(computeStaticLayout([], []).size).toBe(0)
    const [first] = graph.nodes
    if (!first) throw new Error('sin nodos')
    const dangling: GraphEdge = { source: first.id, target: 'no-existe', weight: 0.3, reasons: [] }
    expect(computeStaticLayout([first], [dangling]).size).toBe(1)
  })
})

describe('prepareGraphData', () => {
  const ids = graph.nodes.map((n) => n.id)

  it('clona nodos y aristas (la librería los muta) y filtra aristas a nodos visibles', () => {
    const subset = { ...graph, nodes: graph.nodes.slice(0, 3) }
    const data = prepareGraphData(subset, {})
    expect(data.nodes[0]).not.toBe(subset.nodes[0])
    const visible = new Set(subset.nodes.map((n) => n.id))
    for (const link of data.links) {
      expect(visible.has(link.source) && visible.has(link.target)).toBe(true)
    }
    const [cloned] = data.nodes
    if (cloned) cloned.x = 123
    expect(subset.nodes[0]?.x).toBeUndefined()
  })

  it('con layout estático fija todos los nodos (fx/fy) y no deja ninguno libre', () => {
    const staticLayout = computeStaticLayout(graph.nodes, graph.edges)
    const data = prepareGraphData(graph, { staticLayout })
    expect(data.hasFreeNodes).toBe(false)
    for (const n of data.nodes) {
      expect(n.fx).toBe(staticLayout.get(n.id)?.x)
      expect(n.fy).toBe(staticLayout.get(n.id)?.y)
    }
  })

  it('ancla los nodos conocidos y deja libres (con la última posición) a los nuevos', () => {
    const anchors = new Map([[ids[0] ?? '', { x: 10, y: 20 }]])
    const previous = [{ id: ids[1] ?? '', x: 5, y: 6 }]
    const data = prepareGraphData(graph, { anchors, previous })
    const first = data.nodes.find((n) => n.id === ids[0])
    const second = data.nodes.find((n) => n.id === ids[1])
    expect(first).toMatchObject({ x: 10, y: 20, fx: 10, fy: 20 })
    expect(second).toMatchObject({ x: 5, y: 6 })
    expect(second?.fx).toBeUndefined()
    expect(data.hasFreeNodes).toBe(true)
  })

  it('si todos los nodos visibles están anclados, no hay nodos libres que esperar', () => {
    const anchors = new Map(ids.map((id, i) => [id, { x: i, y: i }]))
    expect(prepareGraphData(graph, { anchors }).hasFreeNodes).toBe(false)
  })
})

describe('findNodeAt', () => {
  const nodes = [
    { id: 'a', size: 4, x: 0, y: 0 },
    { id: 'b', size: 4, x: 15, y: 0 },
    { id: 'c', size: 4 },
  ]

  it('devuelve el nodo más cercano cuyo radio contiene el punto', () => {
    expect(findNodeAt(nodes, 2, 0)?.id).toBe('a')
    expect(findNodeAt(nodes, 9, 0)?.id).toBe('b')
  })

  it('devuelve null fuera de todo nodo e ignora nodos sin posición', () => {
    expect(findNodeAt(nodes, 200, 200)).toBeNull()
  })
})

describe('shouldCanvasHandleGesture', () => {
  it('un gesto de un dedo/mouse que arranca sobre un nodo es nuestro (drag), no pan', () => {
    expect(shouldCanvasHandleGesture({ touchCount: 1, overNode: true })).toBe(false)
    expect(shouldCanvasHandleGesture({ touchCount: 0, overNode: true })).toBe(false)
  })

  it('sobre el fondo, o con dos dedos (pinch-zoom), lo maneja el canvas', () => {
    expect(shouldCanvasHandleGesture({ touchCount: 0, overNode: false })).toBe(true)
    expect(shouldCanvasHandleGesture({ touchCount: 2, overNode: true })).toBe(true)
  })
})
