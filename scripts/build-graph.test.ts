import { describe, expect, it } from 'vitest'
import { nodeSize, selectEdges } from './build-graph'
import type { GraphEdge } from '../src/lib/graphSchema'

function edge(source: string, target: string, weight: number, kinds: GraphEdge['reasons'][number]['kind'][] = ['lenguaje']): GraphEdge {
  return {
    source,
    target,
    weight,
    reasons: weight > 0 ? kinds.map((kind) => ({ kind, weight: weight / kinds.length, detail: '' })) : [],
  }
}

describe('nodeSize', () => {
  it('arranca en 4 sin commits y crece 3 por cada duplicación (redondeado a 1 decimal)', () => {
    expect(nodeSize(0)).toBe(4)
    expect(nodeSize(1)).toBe(7)
    expect(nodeSize(3)).toBe(10)
    expect(nodeSize(2)).toBe(8.8)
  })
})

describe('selectEdges', () => {
  it('conserva las aristas sobre el umbral o con mención cruzada', () => {
    const pairs = [edge('a', 'b', 0.5), edge('b', 'c', 0.1, ['mencion-cruzada']), edge('a', 'c', 0.1)]
    const kept = selectEdges(pairs, ['a', 'b', 'c'], 0.25)
    expect(kept.map((e) => `${e.source}-${e.target}`)).toEqual(['a-b', 'b-c'])
  })

  it('conecta un huérfano con su arista más fuerte aunque esté bajo el umbral', () => {
    const pairs = [edge('a', 'b', 0.5), edge('a', 'c', 0.05), edge('b', 'c', 0.1)]
    const kept = selectEdges(pairs, ['a', 'b', 'c'], 0.25)
    expect(kept.map((e) => `${e.source}-${e.target}`)).toEqual(['a-b', 'b-c'])
  })

  it('no inventa una conexión de peso 0 para un huérfano sin nada en común', () => {
    const pairs = [edge('a', 'b', 0.5), edge('a', 'c', 0), edge('b', 'c', 0)]
    const kept = selectEdges(pairs, ['a', 'b', 'c'], 0.25)
    expect(kept.every((e) => e.weight > 0)).toBe(true)
    expect(kept).toHaveLength(1)
  })
})
