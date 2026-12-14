import { useMemo, useState } from 'react'
import type { GraphNode } from '@/lib/types'
import { dominantLanguage } from '@/lib/graphUtils'
import { formatMonth, sortNodes, type SortKey } from './sortNodes'

interface Props {
  nodes: GraphNode[]
  selectedId: string | null
  onSelectNode: (node: GraphNode) => void
}

const STATUS_STYLES: Record<string, string> = {
  activo: 'bg-emerald-400/15 text-emerald-300',
  pausado: 'bg-amber-400/15 text-amber-300',
  'archivado-de-facto': 'bg-gray-400/15 text-gray-300',
}

export function ListView({ nodes, selectedId, onSelectNode }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('createdAt')
  const [sortAsc, setSortAsc] = useState(false)

  const sorted = useMemo(() => sortNodes(nodes, sortKey, sortAsc), [nodes, sortKey, sortAsc])

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) setSortAsc((v) => !v)
    else {
      setSortKey(key)
      setSortAsc(true)
    }
  }

  // Columnas secundarias se ocultan en pantallas angostas (mobile-first); la
  // tabla igual puede scrollear en horizontal dentro de su contenedor.
  const headers: { key: SortKey; label: string; className?: string }[] = [
    { key: 'name', label: 'Nombre' },
    { key: 'domain', label: 'Dominio', className: 'hidden md:table-cell' },
    { key: 'language', label: 'Lenguaje', className: 'hidden sm:table-cell' },
    { key: 'status', label: 'Estado' },
    { key: 'commits', label: 'Commits', className: 'hidden sm:table-cell text-right' },
    { key: 'createdAt', label: 'Creado', className: 'hidden lg:table-cell' },
  ]

  if (sorted.length === 0) {
    return <p className="p-8 text-gray-400">Sin proyectos que coincidan con los filtros.</p>
  }

  return (
    <div className="view-safe-bottom h-full overflow-y-auto p-3 sm:p-4 md:p-8">
      <div className="mx-auto max-w-6xl overflow-x-auto rounded-lg border border-white/10">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">Lista de proyectos, equivalente accesible del grafo</caption>
          <thead>
            <tr className="bg-white/[0.03] text-left text-gray-400">
              {headers.map((h) => (
                <th
                  key={h.key}
                  scope="col"
                  aria-sort={sortKey === h.key ? (sortAsc ? 'ascending' : 'descending') : 'none'}
                  className={`px-3 py-3 font-mono text-xs font-medium uppercase tracking-wide sm:px-4 ${h.className ?? ''}`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(h.key)}
                    className="inline-flex items-center gap-1 rounded uppercase hover:text-accent"
                  >
                    {h.label}
                    <span aria-hidden="true" className="text-[11px] text-gray-300">
                      {sortKey === h.key ? (sortAsc ? '↑' : '↓') : ''}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {sorted.map((node) => (
              <tr
                key={node.id}
                className={`transition-colors hover:bg-white/[0.04] ${node.id === selectedId ? 'bg-accent/10' : 'bg-surface'}`}
              >
                <td className="w-full max-w-0 px-3 py-3 sm:px-4">
                  <button
                    type="button"
                    onClick={() => onSelectNode(node)}
                    aria-pressed={node.id === selectedId}
                    className="max-w-full break-words rounded text-left font-semibold text-gray-100 hover:text-accent"
                  >
                    {node.repo.name}
                  </button>
                  <p className="mt-0.5 truncate text-xs text-gray-400">{node.summary.pitch}</p>
                </td>
                <td className="hidden px-4 py-3 text-gray-300 md:table-cell">{node.summary.domain}</td>
                <td className="hidden px-4 py-3 text-gray-300 sm:table-cell">{dominantLanguage(node) ?? '—'}</td>
                <td className="px-3 py-3 sm:px-4">
                  <span className={`whitespace-nowrap rounded px-2 py-0.5 font-mono text-xs ${STATUS_STYLES[node.analysis.status] ?? 'bg-white/5 text-gray-400'}`}>
                    {node.analysis.status}
                  </span>
                </td>
                <td className="hidden px-4 py-3 text-right font-mono text-gray-300 sm:table-cell">{node.repo.commitCount}</td>
                <td className="hidden whitespace-nowrap px-4 py-3 font-mono text-gray-300 lg:table-cell">
                  <time dateTime={node.repo.createdAt}>{formatMonth(node.repo.createdAt, 'short')}</time>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
