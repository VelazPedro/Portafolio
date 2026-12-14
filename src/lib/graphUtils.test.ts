import { describe, expect, it } from 'vitest'
import { edgesAmongNodes } from './graphUtils'
import type { GraphEdge } from './types'

const reason = { kind: 'lenguaje' as const, weight: 0.3, detail: '' }
const e = (source: string, target: string, weight = 0.3): GraphEdge => ({ source, target, weight, reasons: [reason] })

describe('edgesAmongNodes', () => {
  it('deja solo las aristas cuyos dos extremos están visibles', () => {
    const edges = [e('a', 'b'), e('b', 'c'), e('c', 'd')]
    expect(edgesAmongNodes(['a', 'b', 'c'], edges)).toEqual([e('a', 'b'), e('b', 'c')])
  })

  it('descarta self-loops, duplicadas (en cualquier sentido) y pesos no positivos', () => {
    const edges = [e('a', 'b'), e('b', 'a'), e('a', 'a'), e('b', 'c', 0), e('a', 'c', Number.NaN)]
    expect(edgesAmongNodes(['a', 'b', 'c'], edges)).toEqual([e('a', 'b')])
  })

  it('no muta las aristas recibidas', () => {
    const edges = [e('a', 'b')]
    const out = edgesAmongNodes(['a', 'b'], edges)
    expect(out[0]).not.toBe(edges[0])
  })
})
