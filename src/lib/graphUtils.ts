import { edgeKey } from './graphSchema'
import type { GraphEdge, GraphNode, PortfolioGraph } from './types'

/**
 * Aristas seguras para dibujar entre un conjunto de nodos visibles: ambos
 * extremos visibles, sin self-loops, sin duplicados (a—b == b—a) y con peso
 * finito > 0. Devuelve copias: react-force-graph muta las aristas que recibe
 * (reemplaza source/target por referencias a nodos).
 */
export function edgesAmongNodes(nodeIds: Iterable<string>, edges: readonly GraphEdge[]): GraphEdge[] {
  const visible = new Set(nodeIds)
  const seen = new Set<string>()
  const result: GraphEdge[] = []
  for (const edge of edges) {
    if (edge.source === edge.target) continue
    if (!visible.has(edge.source) || !visible.has(edge.target)) continue
    if (!Number.isFinite(edge.weight) || edge.weight <= 0) continue
    const key = edgeKey(edge.source, edge.target)
    if (seen.has(key)) continue
    seen.add(key)
    result.push({ ...edge })
  }
  return result
}

export interface Connection {
  node: GraphNode
  weight: number
  reasons: GraphEdge['reasons']
}

export function getConnections(graph: PortfolioGraph, nodeId: string): Connection[] {
  const byNodeId = new Map(graph.nodes.map((n) => [n.id, n]))
  const connections: Connection[] = []
  for (const edge of graph.edges) {
    if (edge.source === nodeId) {
      const node = byNodeId.get(edge.target)
      if (node) connections.push({ node, weight: edge.weight, reasons: edge.reasons })
    } else if (edge.target === nodeId) {
      const node = byNodeId.get(edge.source)
      if (node) connections.push({ node, weight: edge.weight, reasons: edge.reasons })
    }
  }
  return connections.sort((a, b) => b.weight - a.weight)
}

export interface GraphFilters {
  search: string
  language: string | null
  domain: string | null
  year: number | null
  status: string | null
  onlyActive: boolean
}

export const defaultFilters: GraphFilters = {
  search: '',
  language: null,
  domain: null,
  year: null,
  status: null,
  onlyActive: false,
}

export function dominantLanguage(node: GraphNode): string | null {
  const entries = Object.entries(node.repo.languages)
  if (entries.length === 0) return null
  return entries.sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

export function nodeMatchesFilters(node: GraphNode, filters: GraphFilters): boolean {
  if (filters.onlyActive && node.analysis.status !== 'activo') return false
  if (filters.status && node.analysis.status !== filters.status) return false
  if (filters.domain && node.summary.domain !== filters.domain) return false
  if (filters.language && dominantLanguage(node) !== filters.language) return false
  if (filters.year && new Date(node.repo.createdAt).getFullYear() !== filters.year) return false
  if (filters.search) {
    const q = filters.search.toLowerCase()
    const haystack = [node.repo.name, node.summary.pitch, ...node.summary.keywords].join(' ').toLowerCase()
    if (!haystack.includes(q)) return false
  }
  return true
}

export function extractFilterOptions(graph: PortfolioGraph) {
  const languages = new Set<string>()
  const domains = new Set<string>()
  const years = new Set<number>()
  const statuses = new Set<string>()
  for (const node of graph.nodes) {
    const lang = dominantLanguage(node)
    if (lang) languages.add(lang)
    domains.add(node.summary.domain)
    years.add(new Date(node.repo.createdAt).getFullYear())
    statuses.add(node.analysis.status)
  }
  return {
    languages: [...languages].sort(),
    domains: [...domains].sort(),
    years: [...years].sort((a, b) => b - a),
    statuses: [...statuses].sort(),
  }
}
