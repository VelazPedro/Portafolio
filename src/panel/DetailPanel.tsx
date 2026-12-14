import { useEffect, useRef, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeSanitize from 'rehype-sanitize'
import type { GraphNode, PortfolioGraph } from '@/lib/types'
import { dominantLanguage, getConnections } from '@/lib/graphUtils'
import { EXTERNAL_REL, linkAttrs } from './externalLink'

interface Props {
  node: GraphNode
  graph: PortfolioGraph
  /** ids visibles con los filtros actuales; las conexiones ocultas se marcan. */
  visibleIds: ReadonlySet<string>
  onClose: () => void
  onSelectNode: (node: GraphNode) => void
}

const markdownComponents: Components = {
  // `node` es el nodo hast que agrega react-markdown: no debe llegar al DOM.
  a: ({ node: _node, href, children, ...rest }) => (
    <a {...rest} href={href} {...linkAttrs(href)}>
      {children}
    </a>
  ),
  img: ({ node: _node, alt, ...rest }) => <img {...rest} alt={alt ?? ''} loading="lazy" decoding="async" />,
}

function Badge({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`rounded px-2 py-0.5 font-mono text-[11px] ${ok ? 'bg-accent/20 text-accent' : 'bg-white/5 text-gray-400'}`}
    >
      {label}: {ok ? 'sí' : 'no'}
    </span>
  )
}

function Section({ title, open = false, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="mb-3 border-t border-white/10 pt-3">
      <summary className="cursor-pointer rounded font-mono text-xs uppercase tracking-wide text-gray-300 hover:text-accent">
        {title}
      </summary>
      {children}
    </details>
  )
}

export function DetailPanel({ node, graph, visibleIds, onClose, onSelectNode }: Props) {
  const asideRef = useRef<HTMLElement | null>(null)
  const headingRef = useRef<HTMLHeadingElement | null>(null)

  // Al abrir: guarda el foco previo y lo devuelve al cerrar (si el elemento
  // sigue en el DOM). Así cerrar con Escape o con el botón no deja el foco
  // perdido en <body> para quien navega con teclado.
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    return () => {
      if (previous && previous.isConnected && previous !== document.body) previous.focus()
    }
  }, [])

  // Cada vez que cambia el nodo (incluido seleccionar una conexión desde el
  // propio panel) se vuelve arriba y se anuncia el nuevo título.
  useEffect(() => {
    asideRef.current?.scrollTo({ top: 0 })
    headingRef.current?.focus({ preventScroll: true })
  }, [node.id])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      // En un campo de texto Escape ya tiene uso nativo (p.ej. limpiar la búsqueda).
      const t = e.target
      if ((t instanceof HTMLInputElement && t.type !== 'checkbox') || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return
      onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const lang = dominantLanguage(node)
  const connections = getConnections(graph, node.id)
  const headingId = `detalle-${node.id}`

  return (
    <aside
      ref={asideRef}
      aria-labelledby={headingId}
      className="panel-sheet relative shrink-0 overflow-y-auto overscroll-contain border-t border-white/10 bg-surface text-sm shadow-2xl md:h-full md:max-h-none md:w-[360px] md:border-l md:border-t-0 lg:w-[420px]"
    >
      {/* Barra superior fija dentro del scroll: el botón de cerrar queda siempre a mano. */}
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-white/10 bg-surface/95 px-4 py-2 backdrop-blur md:px-5">
        <span aria-hidden="true" className="h-1 w-10 rounded-full bg-white/20 md:hidden" />
        <span className="hidden font-mono text-xs text-gray-400 md:inline">detalle</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar detalle (Escape)"
          className="min-h-[44px] min-w-[44px] rounded border border-white/15 px-3 font-mono text-xs text-gray-200 hover:border-accent hover:text-accent md:min-h-0 md:py-1"
        >
          cerrar <span aria-hidden="true">✕</span>
        </button>
      </div>

      <div className="panel-safe-bottom px-4 pt-4 md:px-5">
        <header className="mb-4">
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="break-words font-sans text-xl font-semibold text-gray-100"
          >
            {node.repo.name}
          </h2>
          <p className="mt-1 text-gray-300">{node.summary.pitch}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-xs text-gray-300">
            {lang && <span className="rounded bg-white/5 px-2 py-0.5">{lang}</span>}
            <span className="rounded bg-white/5 px-2 py-0.5">{node.analysis.status}</span>
            <a href={node.repo.url} target="_blank" rel={EXTERNAL_REL} className="rounded text-accent underline-offset-2 hover:underline">
              repo<span className="sr-only"> de {node.repo.name} en GitHub (abre en pestaña nueva)</span>
            </a>
            {node.repo.homepage && /^https?:\/\//i.test(node.repo.homepage) && (
              <a
                href={node.repo.homepage}
                target="_blank"
                rel={EXTERNAL_REL}
                className="rounded text-accent underline-offset-2 hover:underline"
              >
                demo<span className="sr-only"> (abre en pestaña nueva)</span>
              </a>
            )}
          </div>
        </header>

        <Section title="Resumen" open>
          <p className="mt-2 text-gray-300">{node.summary.summary}</p>
          {node.summary.highlights.length > 0 && (
            <ul className="mt-2 list-inside list-disc space-y-1 text-gray-300">
              {node.summary.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          )}
          <p className="mt-2 font-mono text-[11px] text-gray-400">confianza del informe: {node.summary.confidence}</p>
        </Section>

        <Section title="Stack y dependencias">
          <ul className="mt-2 space-y-1 break-words text-gray-300">
            <li title={node.analysis.primaryFramework.evidence}>framework: {node.analysis.primaryFramework.value ?? '—'}</li>
            <li title={node.analysis.runtime.evidence}>runtime: {node.analysis.runtime.value ?? '—'}</li>
            <li title={node.analysis.database.evidence}>DB: {node.analysis.database.value ?? '—'}</li>
            <li title={node.analysis.buildTools.evidence}>build: {node.analysis.buildTools.value.join(', ') || '—'}</li>
            <li title={node.analysis.testTools.evidence}>test: {node.analysis.testTools.value.join(', ') || '—'}</li>
          </ul>
          {node.analysis.dependencies.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1" aria-label="Dependencias">
              {node.analysis.dependencies.slice(0, 20).map((dep) => (
                <li
                  key={`${dep.name}-${dep.type}`}
                  title={`${dep.name}@${dep.version || 's/v'} (${dep.type})`}
                  className="break-all rounded bg-white/5 px-1.5 py-0.5 font-mono text-[11px] text-gray-300"
                >
                  {dep.name}
                </li>
              ))}
            </ul>
          )}
          {node.summary.techNotes.length > 0 && (
            <ul className="mt-2 list-inside list-disc space-y-1 text-gray-400">
              {node.summary.techNotes.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Métricas">
          <ul className="mt-2 space-y-1 text-gray-300">
            <li>commits: {node.repo.commitCount}</li>
            <li>días de vida: {node.analysis.daysAlive}</li>
            <li>último push: hace {node.analysis.daysSinceLastPush} días</li>
            <li>archivos: {node.analysis.fileCount}</li>
            <li>
              stars: {node.repo.stars} · forks: {node.repo.forks}
            </li>
          </ul>
          <div className="mt-2 flex flex-wrap gap-1">
            <Badge ok={node.analysis.hasTests} label="tests" />
            <Badge ok={node.analysis.hasCI} label="CI" />
            <Badge ok={node.analysis.hasDocker} label="Docker" />
            <Badge ok={node.analysis.hasDocs} label="docs" />
          </div>
        </Section>

        <Section title={`Estructura (${node.analysis.topLevelDirs.length} directorios de primer nivel)`}>
          <ul className="mt-2 space-y-1 break-all font-mono text-xs text-gray-300">
            {node.analysis.topLevelDirs.map((dir) => (
              <li key={dir}>/{dir}</li>
            ))}
            {node.analysis.topLevelDirs.length === 0 && <li>sin subdirectorios</li>}
          </ul>
        </Section>

        <Section title={`Conexiones (${connections.length})`}>
          <ul className="mt-2 space-y-2">
            {connections.map((c) => {
              const hidden = !visibleIds.has(c.node.id)
              return (
                <li key={c.node.id}>
                  <button
                    type="button"
                    onClick={() => onSelectNode(c.node)}
                    className="rounded text-left text-accent underline-offset-2 hover:underline"
                  >
                    {c.node.repo.name}
                  </button>
                  <span className="ml-2 font-mono text-[11px] text-gray-400">peso {c.weight.toFixed(2)}</span>
                  {hidden && <span className="ml-2 font-mono text-[11px] text-amber-300">oculto por filtros</span>}
                  <ul className="ml-3 list-inside list-disc text-xs text-gray-400">
                    {c.reasons.map((r) => (
                      <li key={`${r.kind}-${r.detail}`}>{r.detail}</li>
                    ))}
                  </ul>
                </li>
              )
            })}
            {connections.length === 0 && <li className="text-gray-400">sin conexiones por encima del umbral</li>}
          </ul>
        </Section>

        <details className="border-t border-white/10 pb-4 pt-3">
          <summary className="cursor-pointer rounded font-mono text-xs uppercase tracking-wide text-gray-300 hover:text-accent">
            README
          </summary>
          <div className="markdown-body mt-2 text-gray-300">
            {node.repo.readme ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]} components={markdownComponents}>
                {node.repo.readme}
              </ReactMarkdown>
            ) : (
              <p className="text-gray-400">sin README</p>
            )}
          </div>
        </details>
      </div>
    </aside>
  )
}
