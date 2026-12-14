/**
 * Lógica pura de la física y la interacción del grafo, separada del
 * componente de React para poder probarla con d3-force directamente.
 */
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Force,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force'
import { edgesAmongNodes } from '@/lib/graphUtils'
import type { GraphEdge, GraphNode, PortfolioGraph } from '@/lib/types'

export const PHYSICS = {
  /** Repulsión entre nodos (default de d3: -30, deja los nodos pegados). */
  chargeStrength: -260,
  /** Largo de reposo de los enlaces (default de d3: 30). */
  linkDistance: 150,
  /** Margen extra alrededor del radio dibujado para que los nodos no se pisen. */
  collidePadding: 8,
  /**
   * Gravedad suave hacia el origen. forceCenter solo traslada el centroide:
   * sin esto un nodo huérfano (sin aristas) es empujado por la repulsión
   * hasta que se acaba alpha y queda lejísimos, y zoomToFit achica todo.
   */
  gravity: 0.06,
  /**
   * Con el default de d3 (0.0228) alpha tarda ~300 ticks en llegar a 0.001;
   * con un cooldown de 150 el motor se cortaba con alpha ≈ 0.03 y los nodos
   * todavía en movimiento. 0.045 llega a alphaMin en ~150 ticks.
   */
  alphaDecay: 0.045,
  alphaMin: 0.001,
  /** Techo de seguridad: normalmente el motor para antes, por alphaMin. */
  cooldownTicks: 300,
} as const

export interface PhysicsNode extends SimulationNodeDatum {
  id: string
  size: number
}

export type PhysicsForce = Force<PhysicsNode, SimulationLinkDatum<PhysicsNode>>

/** Acceso mínimo a las fuerzas de una simulación (d3 directo o react-force-graph). */
export interface ForceHost {
  getForce(name: string): unknown
  setForce(name: string, force: PhysicsForce | null): void
}

function hasMethod<K extends string>(value: unknown, key: K): value is Record<K, (v: number) => unknown> {
  // Las fuerzas de d3 son funciones con métodos colgados, no objetos planos.
  if ((typeof value !== 'object' && typeof value !== 'function') || value === null) return false
  return typeof (value as Record<string, unknown>)[key] === 'function'
}

// Radio en unidades de mundo usado TANTO para el dibujo como para el área de
// click y para la colisión: si divergen, clickear cerca del borde falla en
// silencio o los nodos se solapan visualmente.
export function nodeRadius(node: Pick<GraphNode, 'size'>): number {
  return Math.max(10, Math.sqrt(node.size) * 4.6)
}

/**
 * Ajusta las fuerzas existentes (link, charge) y agrega collide + gravedad.
 * El link force no se reemplaza: react-force-graph le carga los enlaces en
 * cada cambio de datos, así que uno nuevo quedaría vacío hasta el próximo.
 */
export function configureForces(host: ForceHost): void {
  const link = host.getForce('link')
  if (hasMethod(link, 'distance')) link.distance(PHYSICS.linkDistance)
  const charge = host.getForce('charge')
  if (hasMethod(charge, 'strength')) charge.strength(PHYSICS.chargeStrength)
  host.setForce('collide', forceCollide<PhysicsNode>((n) => nodeRadius(n) + PHYSICS.collidePadding))
  host.setForce('x', forceX<PhysicsNode>(0).strength(PHYSICS.gravity))
  host.setForce('y', forceY<PhysicsNode>(0).strength(PHYSICS.gravity))
}

export type Point = { x: number; y: number }

/**
 * Layout para prefers-reduced-motion: corre la MISMA física de forma
 * sincrónica hasta que se asienta y devuelve las posiciones finales, para
 * dibujar el grafo directamente quieto (sin animación) pero con la misma
 * forma que el modo animado. Determinista (d3 usa un PRNG con semilla fija).
 */
export function computeStaticLayout(nodes: readonly GraphNode[], edges: readonly GraphEdge[]): Map<string, Point> {
  const simNodes: PhysicsNode[] = nodes.map((n) => ({ id: n.id, size: n.size }))
  const links = edgesAmongNodes(
    simNodes.map((n) => n.id),
    edges,
  ).map((e) => ({ source: e.source, target: e.target }))
  const sim = forceSimulation<PhysicsNode>(simNodes)
    .force('link', forceLink<PhysicsNode, SimulationLinkDatum<PhysicsNode>>(links).id((n) => n.id))
    .force('charge', forceManyBody<PhysicsNode>())
    .force('center', forceCenter<PhysicsNode>())
    .alphaDecay(PHYSICS.alphaDecay)
    .alphaMin(PHYSICS.alphaMin)
    .stop()
  configureForces({
    getForce: (name) => sim.force(name),
    setForce: (name, force) => {
      sim.force(name, force)
    },
  })
  for (let i = 0; i < 1000 && sim.alpha() >= PHYSICS.alphaMin; i++) sim.tick()

  const positions = new Map<string, Point>()
  for (const n of simNodes) positions.set(n.id, { x: n.x ?? 0, y: n.y ?? 0 })
  return positions
}

export type RenderNode = GraphNode & { x?: number; y?: number; fx?: number; fy?: number; vx?: number; vy?: number }

export interface PreparedGraphData {
  nodes: RenderNode[]
  links: GraphEdge[]
  /** true si algún nodo queda libre y la física lo va a mover (hay que esperar a que se asiente). */
  hasFreeNodes: boolean
}

interface PrepareOptions {
  /** Layout estático (reduced motion): todos los nodos fijos ahí. */
  staticLayout?: ReadonlyMap<string, Point> | null
  /** Posiciones asentadas del grafo completo: los nodos conocidos se anclan ahí al filtrar. */
  anchors?: ReadonlyMap<string, Point> | null
  /** Nodos de la render anterior (vivos): un nodo nuevo arranca donde estaba. */
  previous?: ReadonlyArray<{ id: string; x?: number; y?: number }>
}

/**
 * Arma el graphData que recibe react-force-graph. Clona todo porque la
 * librería muta nodos (x/y/vx/vy) y aristas (source/target → objetos).
 */
export function prepareGraphData(graph: Pick<PortfolioGraph, 'nodes' | 'edges'>, options: PrepareOptions): PreparedGraphData {
  const prevById = new Map((options.previous ?? []).map((n) => [n.id, n]))
  let hasFreeNodes = false
  const nodes: RenderNode[] = graph.nodes.map((n) => {
    const fixed = options.staticLayout?.get(n.id) ?? options.anchors?.get(n.id)
    if (fixed) return { ...n, x: fixed.x, y: fixed.y, fx: fixed.x, fy: fixed.y }
    hasFreeNodes = true
    const prev = prevById.get(n.id)
    return prev?.x !== undefined && prev.y !== undefined ? { ...n, x: prev.x, y: prev.y } : { ...n }
  })
  const links = edgesAmongNodes(
    nodes.map((n) => n.id),
    graph.edges,
  )
  return { nodes, links, hasFreeNodes }
}

/** Hit-test geométrico (sin leer píxeles del canvas): el nodo más cercano que contiene el punto. */
export function findNodeAt<T extends { size: number; x?: number; y?: number }>(nodes: readonly T[], x: number, y: number): T | null {
  let closest: T | null = null
  let closestDist = Infinity
  for (const node of nodes) {
    if (node.x === undefined || node.y === undefined) continue
    const dist = Math.hypot(x - node.x, y - node.y)
    if (dist <= nodeRadius(node) && dist < closestDist) {
      closestDist = dist
      closest = node
    }
  }
  return closest
}

/**
 * ¿El pan de d3-zoom debe arrancar con este gesto? No si empieza sobre un
 * nodo (eso es nuestro arrastre), salvo que sea un pinch con 2+ dedos.
 */
export function shouldCanvasHandleGesture({ touchCount, overNode }: { touchCount: number; overNode: boolean }): boolean {
  if (touchCount >= 2) return true
  return !overNode
}
