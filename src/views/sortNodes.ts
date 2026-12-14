import type { GraphNode } from '@/lib/types'
import { dominantLanguage } from '@/lib/graphUtils'

export type SortKey = 'name' | 'language' | 'domain' | 'status' | 'commits' | 'createdAt'

function time(iso: string): number {
  const t = new Date(iso).getTime()
  return Number.isNaN(t) ? 0 : t
}

function compare(a: GraphNode, b: GraphNode, key: SortKey): number {
  switch (key) {
    case 'name':
      return a.repo.name.localeCompare(b.repo.name)
    case 'language':
      return (dominantLanguage(a) ?? '').localeCompare(dominantLanguage(b) ?? '')
    case 'domain':
      return a.summary.domain.localeCompare(b.summary.domain)
    case 'status':
      return a.analysis.status.localeCompare(b.analysis.status)
    case 'commits':
      return a.repo.commitCount - b.repo.commitCount
    case 'createdAt':
      return time(a.repo.createdAt) - time(b.repo.createdAt)
  }
}

/** Ordena sin mutar; desempata por nombre para que el orden sea estable. */
export function sortNodes(nodes: readonly GraphNode[], key: SortKey, asc: boolean): GraphNode[] {
  return [...nodes].sort((a, b) => {
    const cmp = compare(a, b, key)
    if (cmp !== 0) return asc ? cmp : -cmp
    return a.repo.name.localeCompare(b.repo.name)
  })
}

export function formatMonth(iso: string, month: 'short' | 'long'): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('es-AR', { year: 'numeric', month })
}
