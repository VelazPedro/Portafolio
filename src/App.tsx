import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ForceGraph } from '@/graph/ForceGraph'
import { DetailPanel } from '@/panel/DetailPanel'
import { FilterBar, type FilterOptions } from '@/filters/FilterBar'
import { ListView } from '@/views/ListView'
import { TimelineView } from '@/views/TimelineView'
import type { GraphNode } from '@/lib/types'
import { defaultFilters, extractFilterOptions, type GraphFilters } from '@/lib/graphUtils'
import {
  TABS,
  countActiveFilters,
  filterGraph,
  findNode,
  nextTab,
  parseGraph,
  selectionAfterFilterChange,
  type LoadState,
  type Tab,
} from '@/appLogic'

const EMPTY_OPTIONS: FilterOptions = { languages: [], domains: [], years: [], statuses: [] }

function StatusScreen({ tone, children }: { tone: 'info' | 'error'; children: ReactNode }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center font-mono text-sm"
    >
      {children}
    </div>
  )
}

function App() {
  const [load, setLoad] = useState<LoadState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filters, setFilters] = useState<GraphFilters>(defaultFilters)
  const [tab, setTab] = useState<Tab>('grafo')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({})

  useEffect(() => {
    const controller = new AbortController()
    setLoad({ status: 'loading' })
    fetch(`${import.meta.env.BASE_URL}data/graph.json`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const parsed = parseGraph(await res.json())
        if (!parsed.ok) throw new Error(parsed.error)
        setLoad({ status: 'ready', graph: parsed.graph })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setLoad({ status: 'error', message: err instanceof Error ? err.message : String(err) })
      })
    return () => controller.abort()
  }, [reloadKey])

  const graph = load.status === 'ready' ? load.graph : null

  const filteredGraph = useMemo(() => (graph ? filterGraph(graph, filters) : null), [graph, filters])
  const visibleIds = useMemo(() => new Set(filteredGraph?.nodes.map((n) => n.id) ?? []), [filteredGraph])
  const selectedNode = useMemo(() => (graph ? findNode(graph, selectedId) : null), [graph, selectedId])
  const options = useMemo(() => (graph ? extractFilterOptions(graph) : EMPTY_OPTIONS), [graph])
  const activeCount = countActiveFilters(filters)

  // Callbacks estables: ForceGraph re-registra sus listeners de window cada
  // vez que cambia onSelectNode, y DetailPanel su listener de Escape con onClose.
  const selectNode = useCallback((n: GraphNode) => setSelectedId(n.id), [])
  const closePanel = useCallback(() => setSelectedId(null), [])

  const changeFilters = useCallback(
    (next: GraphFilters) => {
      setFilters(next)
      if (graph) setSelectedId((curr) => selectionAfterFilterChange(graph, curr, next))
    },
    [graph],
  )

  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const target = nextTab(tab, e.key)
    if (!target) return
    e.preventDefault()
    setTab(target)
    tabRefs.current[target]?.focus()
  }

  if (load.status === 'error') {
    return (
      <StatusScreen tone="error">
        <p className="text-red-300">No se pudo cargar graph.json: {load.message}</p>
        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          className="rounded border border-white/20 px-3 py-2 text-gray-200 hover:border-accent hover:text-accent"
        >
          reintentar
        </button>
      </StatusScreen>
    )
  }

  if (!graph || !filteredGraph) {
    return (
      <StatusScreen tone="info">
        <p className="text-gray-300">cargando grafo…</p>
      </StatusScreen>
    )
  }

  if (graph.nodes.length === 0) {
    return (
      <StatusScreen tone="info">
        <p className="text-gray-300">Todavía no hay proyectos en el grafo.</p>
      </StatusScreen>
    )
  }

  const noMatches = filteredGraph.nodes.length === 0

  return (
    <div className="flex h-full w-full flex-col bg-bg">
      <h1 className="sr-only">Portafolio: repositorios como grafo</h1>

      <header className="safe-top safe-x z-20 shrink-0 border-b border-white/10 bg-surface pb-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            aria-controls="filtros"
            className="min-h-[40px] rounded border border-white/15 px-3 font-mono text-xs text-gray-200 hover:border-accent hover:text-accent md:hidden"
          >
            filtros{activeCount > 0 ? ` (${activeCount})` : ''}
          </button>

          <div className="hidden min-w-0 flex-1 md:block">
            <FilterBar
              id="filtros-desktop"
              filters={filters}
              onChange={changeFilters}
              options={options}
              activeCount={activeCount}
            />
          </div>

          <div
            role="tablist"
            aria-label="Vista"
            className="ml-auto flex shrink-0 gap-1 rounded-lg border border-white/10 bg-bg/60 p-1 font-mono text-xs"
          >
            {TABS.map((t) => (
              <button
                key={t}
                ref={(el) => {
                  tabRefs.current[t] = el
                }}
                id={`tab-${t}`}
                type="button"
                role="tab"
                aria-selected={tab === t}
                aria-controls="vista"
                tabIndex={tab === t ? 0 : -1}
                onClick={() => setTab(t)}
                onKeyDown={onTabKeyDown}
                className={`min-h-[36px] rounded px-3 capitalize ${
                  tab === t ? 'bg-accent/20 text-accent' : 'text-gray-300 hover:text-gray-100'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {filtersOpen && (
          <div className="mt-2 md:hidden">
            <FilterBar id="filtros" filters={filters} onChange={changeFilters} options={options} activeCount={activeCount} />
          </div>
        )}
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <main className="relative min-h-0 min-w-0 flex-1">
          <p className="sr-only" role="status" aria-live="polite">
            {filteredGraph.nodes.length} de {graph.nodes.length} proyectos visibles
          </p>
          <div id="vista" role="tabpanel" aria-labelledby={`tab-${tab}`} className="absolute inset-0">
          {noMatches ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-gray-300">
              <p>Sin proyectos que coincidan con los filtros.</p>
              <button
                type="button"
                onClick={() => changeFilters(defaultFilters)}
                className="rounded border border-white/20 px-3 py-2 font-mono text-xs text-gray-200 hover:border-accent hover:text-accent"
              >
                limpiar filtros
              </button>
            </div>
          ) : (
            <>
              {tab === 'grafo' && <ForceGraph graph={filteredGraph} selectedId={selectedId} onSelectNode={selectNode} onBackgroundClick={closePanel} />}
              {tab === 'timeline' && (
                <TimelineView nodes={filteredGraph.nodes} selectedId={selectedId} onSelectNode={selectNode} />
              )}
              {tab === 'lista' && (
                <ListView nodes={filteredGraph.nodes} selectedId={selectedId} onSelectNode={selectNode} />
              )}
            </>
          )}
          </div>
        </main>

        {selectedNode && (
          <DetailPanel
            node={selectedNode}
            graph={graph}
            visibleIds={visibleIds}
            onClose={closePanel}
            onSelectNode={selectNode}
          />
        )}
      </div>
    </div>
  )
}

export default App
