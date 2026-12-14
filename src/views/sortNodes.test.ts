import { describe, expect, it } from 'vitest'
import { makeNode } from '@/testFixtures'
import { formatMonth, sortNodes } from './sortNodes'

const nodes = [
  makeNode('beta', { commits: 5, createdAt: '2023-05-01T00:00:00Z', lang: 'Rust' }),
  makeNode('alfa', { commits: 5, createdAt: '2024-05-01T00:00:00Z', lang: 'Go' }),
  makeNode('gamma', { commits: 1, createdAt: 'no-es-fecha' }),
]

describe('sortNodes', () => {
  it('no muta la entrada', () => {
    const copy = [...nodes]
    sortNodes(nodes, 'name', true)
    expect(nodes).toEqual(copy)
  })
  it('ordena por nombre asc/desc', () => {
    expect(sortNodes(nodes, 'name', true).map((n) => n.id)).toEqual(['alfa', 'beta', 'gamma'])
    expect(sortNodes(nodes, 'name', false).map((n) => n.id)).toEqual(['gamma', 'beta', 'alfa'])
  })
  it('desempata por nombre y trata fechas inválidas como 0', () => {
    expect(sortNodes(nodes, 'commits', false).map((n) => n.id)).toEqual(['alfa', 'beta', 'gamma'])
    expect(sortNodes(nodes, 'createdAt', false).map((n) => n.id)).toEqual(['alfa', 'beta', 'gamma'])
  })
  it('nodos sin lenguaje van primero en asc', () => {
    expect(sortNodes(nodes, 'language', true).map((n) => n.id)).toEqual(['gamma', 'alfa', 'beta'])
  })
})

describe('formatMonth', () => {
  it('devuelve — para fechas inválidas', () => {
    expect(formatMonth('xx', 'short')).toBe('—')
    expect(formatMonth('2024-05-15T00:00:00Z', 'long')).toMatch(/2024/)
  })
})
