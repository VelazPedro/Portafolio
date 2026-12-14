import type { GraphNode, PortfolioGraph } from '@/lib/types'
import { defaultFilters, edgesAmongNodes, nodeMatchesFilters, type GraphFilters } from '@/lib/graphUtils'

export type Tab = 'grafo' | 'timeline' | 'lista'
export const TABS = ['grafo', 'timeline', 'lista'] as const satisfies readonly Tab[]

export type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; graph: PortfolioGraph }

export type ParseResult = { ok: true; graph: PortfolioGraph } | { ok: false; error: string }

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/**
 * Validación estructural mínima de graph.json. No reemplaza al schema de zod
 * (que vive en lib/ y no se usa en runtime para no sumar peso al bundle), pero
 * evita que un JSON truncado o con otra forma rompa la app con un TypeError
 * en medio del render en vez de mostrar un error legible.
 */
export function parseGraph(data: unknown): ParseResult {
  if (!isRecord(data)) return { ok: false, error: 'graph.json no es un objeto' }
  const { nodes, edges } = data
  if (!Array.isArray(nodes)) return { ok: false, error: 'graph.json no tiene "nodes"' }
  if (!Array.isArray(edges)) return { ok: false, error: 'graph.json no tiene "edges"' }
  for (const [i, n] of nodes.entries()) {
    if (!isRecord(n) || typeof n.id !== 'string' || !isRecord(n.repo) || !isRecord(n.analysis) || !isRecord(n.summary)) {
      return { ok: false, error: `nodo ${i} inválido` }
    }
  }
  for (const [i, e] of edges.entries()) {
    if (!isRecord(e) || typeof e.source !== 'string' || typeof e.target !== 'string') {
      return { ok: false, error: `arista ${i} inválida` }
    }
  }
  return { ok: true, graph: data as unknown as PortfolioGraph }
}

/** Nodos que pasan los filtros y aristas válidas cuyos dos extremos sobreviven. */
export function filterGraph(graph: PortfolioGraph, filters: GraphFilters): PortfolioGraph {
  const nodes = graph.nodes.filter((n) => nodeMatchesFilters(n, filters))
  const edges = edgesAmongNodes(
    nodes.map((n) => n.id),
    graph.edges,
  )
  return { generatedAt: graph.generatedAt, nodes, edges }
}

/**
 * Al cambiar filtros, si el nodo seleccionado deja de ser visible se cierra
 * el panel: si no, quedaba abierto el detalle de un proyecto que ya no está
 * en el grafo/timeline/lista (y el grafo resaltaba un id inexistente).
 */
export function selectionAfterFilterChange(
  graph: PortfolioGraph,
  selectedId: string | null,
  filters: GraphFilters,
): string | null {
  if (!selectedId) return null
  const node = graph.nodes.find((n) => n.id === selectedId)
  return node && nodeMatchesFilters(node, filters) ? selectedId : null
}

export function countActiveFilters(filters: GraphFilters): number {
  let count = 0
  if (filters.search.trim() !== defaultFilters.search) count++
  if (filters.language !== defaultFilters.language) count++
  if (filters.domain !== defaultFilters.domain) count++
  if (filters.year !== defaultFilters.year) count++
  if (filters.status !== defaultFilters.status) count++
  if (filters.onlyActive !== defaultFilters.onlyActive) count++
  return count
}

export function findNode(graph: PortfolioGraph, id: string | null): GraphNode | null {
  if (!id) return null
  return graph.nodes.find((n) => n.id === id) ?? null
}

/** Siguiente pestaña para navegación con flechas en el tablist. */
export function nextTab(current: Tab, key: string): Tab | null {
  const i = TABS.indexOf(current)
  if (key === 'ArrowRight') return TABS[(i + 1) % TABS.length] ?? null
  if (key === 'ArrowLeft') return TABS[(i - 1 + TABS.length) % TABS.length] ?? null
  if (key === 'Home') return TABS[0]
  if (key === 'End') return TABS[TABS.length - 1] ?? null
  return null
}
