import { describe, expect, it } from 'vitest'
import type { PortfolioGraph } from '@/lib/types'
import { makeNode } from './testFixtures'
import { defaultFilters } from '@/lib/graphUtils'
import {
  countActiveFilters,
  filterGraph,
  findNode,
  nextTab,
  parseGraph,
  selectionAfterFilterChange,
} from './appLogic'

const graph: PortfolioGraph = {
  generatedAt: '2024-01-01T00:00:00Z',
  nodes: [makeNode('a', { lang: 'TypeScript' }), makeNode('b', { lang: 'Python', status: 'pausado' }), makeNode('c', { lang: 'TypeScript' })],
  edges: [
    { source: 'a', target: 'b', weight: 1, reasons: [] },
    { source: 'a', target: 'c', weight: 1, reasons: [] },
  ],
}

describe('parseGraph', () => {
  it('acepta un grafo bien formado', () => {
    const r = parseGraph(JSON.parse(JSON.stringify(graph)))
    expect(r.ok).toBe(true)
  })
  it('rechaza formas inválidas con mensaje legible', () => {
    expect(parseGraph(null)).toEqual({ ok: false, error: 'graph.json no es un objeto' })
    expect(parseGraph([])).toEqual({ ok: false, error: 'graph.json no es un objeto' })
    expect(parseGraph({ edges: [] })).toEqual({ ok: false, error: 'graph.json no tiene "nodes"' })
    expect(parseGraph({ nodes: [] })).toEqual({ ok: false, error: 'graph.json no tiene "edges"' })
    expect(parseGraph({ nodes: [{ id: 1 }], edges: [] })).toEqual({ ok: false, error: 'nodo 0 inválido' })
    expect(parseGraph({ nodes: [], edges: [{ source: 'a' }] })).toEqual({ ok: false, error: 'arista 0 inválida' })
  })
  it('acepta un grafo vacío (lo maneja la UI como estado vacío)', () => {
    expect(parseGraph({ generatedAt: '', nodes: [], edges: [] }).ok).toBe(true)
  })
})

describe('filterGraph', () => {
  it('quita aristas cuyo extremo queda filtrado', () => {
    const r = filterGraph(graph, { ...defaultFilters, language: 'TypeScript' })
    expect(r.nodes.map((n) => n.id)).toEqual(['a', 'c'])
    expect(r.edges).toEqual([{ source: 'a', target: 'c', weight: 1, reasons: [] }])
  })
  it('sin filtros devuelve todo', () => {
    const r = filterGraph(graph, defaultFilters)
    expect(r.nodes).toHaveLength(3)
    expect(r.edges).toHaveLength(2)
  })
})

describe('selectionAfterFilterChange', () => {
  it('mantiene la selección si el nodo sigue visible', () => {
    expect(selectionAfterFilterChange(graph, 'a', { ...defaultFilters, onlyActive: true })).toBe('a')
  })
  it('cierra el panel si el nodo queda oculto', () => {
    expect(selectionAfterFilterChange(graph, 'b', { ...defaultFilters, onlyActive: true })).toBeNull()
  })
  it('limpia ids que no existen y respeta null', () => {
    expect(selectionAfterFilterChange(graph, 'zzz', defaultFilters)).toBeNull()
    expect(selectionAfterFilterChange(graph, null, defaultFilters)).toBeNull()
  })
})

describe('countActiveFilters', () => {
  it('cuenta cada filtro distinto del default, ignorando búsqueda en blanco', () => {
    expect(countActiveFilters(defaultFilters)).toBe(0)
    expect(countActiveFilters({ ...defaultFilters, search: '   ' })).toBe(0)
    expect(countActiveFilters({ ...defaultFilters, search: 'x', year: 2024, onlyActive: true })).toBe(3)
  })
})

describe('findNode', () => {
  it('busca por id', () => {
    expect(findNode(graph, 'c')?.id).toBe('c')
    expect(findNode(graph, null)).toBeNull()
    expect(findNode(graph, 'nope')).toBeNull()
  })
})

describe('nextTab', () => {
  it('cicla con flechas y salta con Home/End', () => {
    expect(nextTab('grafo', 'ArrowRight')).toBe('timeline')
    expect(nextTab('lista', 'ArrowRight')).toBe('grafo')
    expect(nextTab('grafo', 'ArrowLeft')).toBe('lista')
    expect(nextTab('timeline', 'Home')).toBe('grafo')
    expect(nextTab('grafo', 'End')).toBe('lista')
    expect(nextTab('grafo', 'a')).toBeNull()
  })
})
