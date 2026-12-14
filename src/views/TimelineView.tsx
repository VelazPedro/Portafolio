import { useMemo } from 'react'
import type { GraphNode } from '@/lib/types'
import { dominantLanguage } from '@/lib/graphUtils'
import { formatMonth, sortNodes } from './sortNodes'

interface Props {
  nodes: GraphNode[]
  selectedId: string | null
  onSelectNode: (node: GraphNode) => void
}

export function TimelineView({ nodes, selectedId, onSelectNode }: Props) {
  const sorted = useMemo(() => sortNodes(nodes, 'createdAt', false), [nodes])

  if (sorted.length === 0) {
    return <p className="p-8 text-gray-400">Sin proyectos que coincidan con los filtros.</p>
  }

  return (
    <div className="view-safe-bottom h-full overflow-y-auto px-3 py-6 sm:px-4 md:px-10 md:py-8">
      <ol className="relative mx-auto max-w-3xl border-l border-white/15 pl-6 sm:pl-8" aria-label="Proyectos por fecha de creación">
        {sorted.map((node) => {
          const lang = dominantLanguage(node)
          const selected = node.id === selectedId
          return (
            <li key={node.id} className="relative mb-8 last:mb-0 sm:mb-10">
              <span
                className="absolute -left-[33px] top-5 block h-4 w-4 rounded-full border-2 border-bg sm:-left-[41px]"
                style={{ backgroundColor: node.color }}
                aria-hidden="true"
              />
              <article
                className={`min-w-0 rounded-lg border bg-surface p-4 transition-colors hover:border-accent/50 ${
                  selected ? 'border-accent' : 'border-white/10'
                }`}
              >
                <div className="mb-1 flex flex-wrap items-center gap-2 font-mono text-xs text-gray-400">
                  <time dateTime={node.repo.createdAt}>{formatMonth(node.repo.createdAt, 'long')}</time>
                  <span aria-hidden="true">·</span>
                  <span>{node.analysis.status}</span>
                  {lang && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{lang}</span>
                    </>
                  )}
                </div>
                <h3>
                  <button
                    type="button"
                    onClick={() => onSelectNode(node)}
                    aria-pressed={selected}
                    className="max-w-full break-words rounded text-left font-sans text-lg font-semibold text-gray-100 hover:text-accent"
                  >
                    {node.repo.name}
                  </button>
                </h3>
                <p className="mt-1 break-words text-sm text-gray-300">{node.summary.pitch}</p>
                {node.summary.keywords.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-1" aria-label="Palabras clave">
                    {node.summary.keywords.slice(0, 5).map((kw) => (
                      <li key={kw} className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[11px] text-gray-300">
                        {kw}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
