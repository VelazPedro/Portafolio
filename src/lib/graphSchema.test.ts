import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { portfolioConfig } from '../../config/portfolio.config'
import { graphIntegrityIssues, portfolioGraphSchema } from './graphSchema'
import type { EdgeReasonKind, PortfolioGraph } from './types'

const graphJsonPath = path.resolve(__dirname, '../../public/data/graph.json')

function loadGraphJson(): unknown {
  return JSON.parse(readFileSync(graphJsonPath, 'utf-8'))
}

function minimalGraph(edges: PortfolioGraph['edges'], ids = ['a', 'b', 'c']): unknown {
  const raw = loadGraphJson() as PortfolioGraph
  const template = raw.nodes[0]
  if (!template) throw new Error('graph.json sin nodos')
  return {
    generatedAt: raw.generatedAt,
    nodes: ids.map((id) => ({ ...template, id, repo: { ...template.repo, name: id } })),
    edges,
  }
}

const maxWeightByKind: Record<EdgeReasonKind, number> = {
  lenguaje: portfolioConfig.edgeWeights.lenguaje,
  dependencias: portfolioConfig.edgeWeights.dependencias,
  topics: portfolioConfig.edgeWeights.topics,
  dominio: portfolioConfig.edgeWeights.dominio,
  'mencion-cruzada': portfolioConfig.edgeWeights.mencionCruzada,
}

describe('public/data/graph.json', () => {
  it('valida contra el schema de Zod (incluida la integridad referencial)', () => {
    const result = portfolioGraphSchema.safeParse(loadGraphJson())
    expect(result.success ? [] : result.error.issues).toEqual([])
  })

  it('cada razón de arista pesa a lo sumo lo que permite la config y el total es su suma', () => {
    const graph = portfolioGraphSchema.parse(loadGraphJson())
    for (const edge of graph.edges) {
      for (const reason of edge.reasons) {
        expect(reason.weight).toBeGreaterThanOrEqual(0)
        expect(reason.weight).toBeLessThanOrEqual(maxWeightByKind[reason.kind] + 1e-9)
      }
      const sum = edge.reasons.reduce((s, r) => s + r.weight, 0)
      expect(edge.weight).toBeCloseTo(sum, 2)
    }
  })
})

describe('graphIntegrityIssues', () => {
  const reason = { kind: 'lenguaje' as const, weight: 0.2, detail: 'x' }

  it('acepta un grafo bien formado', () => {
    const graph = minimalGraph([{ source: 'a', target: 'b', weight: 0.2, reasons: [reason] }]) as PortfolioGraph
    expect(graphIntegrityIssues(graph)).toEqual([])
  })

  it('detecta aristas colgantes, self-loops, duplicadas (en cualquier sentido) e ids repetidos', () => {
    const graph = minimalGraph(
      [
        { source: 'a', target: 'b', weight: 0.2, reasons: [reason] },
        { source: 'b', target: 'a', weight: 0.2, reasons: [reason] },
        { source: 'a', target: 'a', weight: 0.2, reasons: [reason] },
        { source: 'a', target: 'zzz', weight: 0.2, reasons: [reason] },
      ],
      ['a', 'b', 'b'],
    ) as PortfolioGraph
    const issues = graphIntegrityIssues(graph).join('\n')
    expect(issues).toMatch(/id de nodo duplicado: b/)
    expect(issues).toMatch(/arista duplicada: a—b/)
    expect(issues).toMatch(/self-loop: a/)
    expect(issues).toMatch(/nodo inexistente: zzz/)
  })

  it('el schema rechaza un grafo con aristas colgantes', () => {
    const graph = minimalGraph([{ source: 'a', target: 'nope', weight: 0.2, reasons: [reason] }])
    expect(portfolioGraphSchema.safeParse(graph).success).toBe(false)
  })

  it('el schema rechaza pesos negativos o no finitos', () => {
    const bad = minimalGraph([{ source: 'a', target: 'b', weight: Number.NaN, reasons: [reason] }])
    expect(portfolioGraphSchema.safeParse(bad).success).toBe(false)
    const negative = minimalGraph([{ source: 'a', target: 'b', weight: -1, reasons: [reason] }])
    expect(portfolioGraphSchema.safeParse(negative).success).toBe(false)
  })
})
