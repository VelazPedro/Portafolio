import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from 'react'
import ForceGraph2DImpl from 'react-force-graph-2d'
import type { GraphEdge, GraphNode, PortfolioGraph } from '@/lib/types'
import {
  PHYSICS,
  computeStaticLayout,
  configureForces,
  findNodeAt,
  nodeRadius,
  prepareGraphData,
  shouldCanvasHandleGesture,
  type PhysicsForce,
  type RenderNode,
} from './graphPhysics'

interface FGMethods {
  zoomToFit(durationMs?: number, padding?: number): void
  centerAt(x?: number, y?: number, durationMs?: number): void
  /** Getter con un argumento; setter (reemplaza/agrega la fuerza) con dos. */
  d3Force(name: string, force?: PhysicsForce | null): unknown
  d3ReheatSimulation(): void
  screen2GraphCoords(x: number, y: number): { x: number; y: number }
}

type FGNodeRendered = RenderNode
type FGLinkRendered = Omit<GraphEdge, 'source' | 'target'> & {
  source: string | GraphNode
  target: string | GraphNode
}

interface TypedForceGraphProps {
  ref?: Ref<FGMethods>
  graphData: { nodes: GraphNode[]; links: GraphEdge[] }
  backgroundColor?: string
  nodeId?: string
  nodeVal?: (node: GraphNode) => number
  nodeCanvasObject?: (node: FGNodeRendered, ctx: CanvasRenderingContext2D, globalScale: number) => void
  nodePointerAreaPaint?: (node: FGNodeRendered, color: string, ctx: CanvasRenderingContext2D, globalScale: number) => void
  linkWidth?: (link: FGLinkRendered) => number
  linkColor?: (link: FGLinkRendered) => string
  linkDirectionalParticles?: (link: FGLinkRendered) => number
  linkDirectionalParticleWidth?: number
  linkDirectionalParticleColor?: () => string
  linkDirectionalParticleSpeed?: number
  onNodeHover?: (node: GraphNode | null) => void
  onNodeClick?: (node: GraphNode) => void
  onEngineStop?: () => void
  onBackgroundClick?: (event: MouseEvent) => void
  nodeLabel?: (node: GraphNode) => string
  linkLabel?: (link: FGLinkRendered) => string
  cooldownTicks?: number
  warmupTicks?: number
  d3AlphaDecay?: number
  d3AlphaMin?: number
  minZoom?: number
  maxZoom?: number
  // d3-zoom le pasa el evento nativo: mouse, touch o wheel.
  enablePanInteraction?: boolean | ((event: MouseEvent | TouchEvent) => boolean)
  enableZoomInteraction?: boolean | ((event: MouseEvent | TouchEvent) => boolean)
  width?: number
  height?: number
}

const ForceGraph2D = ForceGraph2DImpl as unknown as ComponentType<TypedForceGraphProps>

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReduced(mq.matches)
    const listener = (e: MediaQueryListEvent) => setReduced(e.matches)
    mq.addEventListener('change', listener)
    return () => mq.removeEventListener('change', listener)
  }, [])
  return reduced
}

function hexToHsl(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h /= 6
  }
  return [h * 360, s * 100, l * 100]
}

function hslToHex(h: number, s: number, l: number): string {
  const sN = s / 100
  const lN = l / 100
  const c = (1 - Math.abs(2 * lN - 1)) * sN
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = lN - c / 2
  let r = 0
  let g = 0
  let b = 0
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const R = Math.round((r + m) * 255)
  const G = Math.round((g + m) * 255)
  const B = Math.round((b + m) * 255)
  return `#${((1 << 24) + (R << 16) + (G << 8) + B).toString(16).slice(1)}`
}

/** Sube saturación y ajusta luminosidad para un color más vívido, preservando el matiz. */
function vivid(hex: string, lightness = 58): string {
  const [h, s] = hexToHsl(hex)
  return hslToHex(h, Math.max(s, 80), lightness)
}

// nodeRadius (graphPhysics.ts) es el radio compartido por dibujo, área de
// click, hit-test propio y fuerza de colisión: no duplicarlo acá.

interface Props {
  graph: PortfolioGraph
  selectedId: string | null
  onSelectNode: (node: GraphNode) => void
  onBackgroundClick?: () => void
}

export function ForceGraph({ graph, selectedId, onSelectNode, onBackgroundClick }: Props) {
  const fgRef = useRef<FGMethods | null>(null)
  // El <ForceGraph2D> se monta recién cuando `size` está medido (ver más
  // abajo), o sea DESPUÉS del primer useLayoutEffect de este componente. Un
  // useRef solo no avisa cuándo aparece la instancia, así que el effect que
  // configura las fuerzas de d3 se ejecutaba con fgRef.current === null y
  // salía sin hacer nada: el grafo se asentaba con los valores por defecto de
  // d3-force (charge -30, link distance 30) en vez de los nuestros. Recién al
  // cambiar un filtro el effect volvía a correr, ya con instancia, y aplicaba
  // charge -260 / distance 260 de golpe — eso era el "reset rompe los nodos y
  // extiende las conexiones" (el layout pasaba a ser ~8x más grande, y el
  // zoomToFit alejaba la cámara para cubrirlo, achicando los nodos en
  // pantalla). Este state es lo que hace que el effect vuelva a correr apenas
  // la instancia existe, para que la configuración sea la misma desde el
  // primer asentamiento.
  const [fgMounted, setFgMounted] = useState(false)
  const setFgRef = useCallback((instance: FGMethods | null) => {
    fgRef.current = instance
    setFgMounted(instance !== null)
  }, [])
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const reducedMotion = usePrefersReducedMotion()

  // Reduced motion: la misma física, resuelta de forma sincrónica (sin
  // animar), y todos los nodos fijos en esas posiciones.
  const staticLayout = useMemo(
    () => (reducedMotion ? computeStaticLayout(graph.nodes, graph.edges) : null),
    [reducedMotion, graph.nodes, graph.edges],
  )

  // react-force-graph muta los objetos que recibe (les agrega x/y/vx/vy a los
  // nodos, y reemplaza edge.source/target de string a referencia de nodo).
  // Si le pasáramos las referencias originales del estado de React, esa
  // mutación corrompería graph.edges para siempre (source/target dejarían de
  // ser strings comparables). Por eso se clona todo acá.
  //
  // prevNodesRef guarda el array de nodos EN VIVO (los mismos objetos que la
  // simulación va mutando con x/y en cada tick), para los nodos nuevos que
  // nunca estuvieron en el layout inicial completo.
  //
  // initialPositionsRef guarda una FOTO de las posiciones ya asentadas la
  // primera vez que el grafo completo (sin filtrar) terminó de acomodarse
  // (se llena en handleEngineStop más abajo). El problema no era solo
  // "sugerir" un x/y de arranque: react-force-graph vuelve a poner
  // alpha=1 (recalienta la física) en CADA cambio de datos (ver `update()`
  // en force-graph.mjs), así que aunque el nodo arrancara en su posición
  // vieja, la física lo podía volver a mover igual durante ese re-asentado
  // — sobre todo con menos nodos filtrados (menos competencia por
  // repulsión = equilibrio más disperso), y al volver a "reset" ese
  // desplazamiento quedaba pegado. La única forma de garantizar la MISMA
  // forma siempre es no dejar que la física los toque: los nodos que ya
  // conocemos de la foto inicial se fijan con fx/fy a esa posición (fx/fy
  // hace que d3-force los trate como anclados, ignora fuerzas sobre ellos).
  // Solo un nodo nuevo (nunca visto en el grafo completo) entraría libre.
  // Arrastrar un nodo a mano lo desancla igual que antes (ver drag más abajo).
  const prevNodesRef = useRef<FGNodeRendered[]>([])
  const initialPositionsRef = useRef<Map<string, { x: number; y: number }> | null>(null)

  // prepareGraphData además filtra aristas a nodos visibles y descarta
  // colgantes/self-loops/duplicadas: react-force-graph tira "node not found"
  // con una arista a un nodo que no está en graphData.
  const graphData = useMemo(() => {
    const data = prepareGraphData(graph, {
      staticLayout,
      anchors: initialPositionsRef.current,
      previous: prevNodesRef.current,
    })
    prevNodesRef.current = data.nodes
    return data
  }, [graph, staticLayout])

  const activeId = focusedId ?? hoveredId ?? selectedId

  const neighborIds = useMemo(() => {
    if (!activeId) return null
    const ids = new Set<string>([activeId])
    for (const edge of graph.edges) {
      if (edge.source === activeId) ids.add(edge.target)
      if (edge.target === activeId) ids.add(edge.source)
    }
    return ids
  }, [activeId, graph.edges])

  const nodeCanvasObject = useCallback(
    (node: FGNodeRendered, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const x = node.x ?? 0
      const y = node.y ?? 0
      const dimmed = neighborIds !== null && !neighborIds.has(node.id)
      const isActive = node.id === activeId
      const radius = nodeRadius(node)
      const fillColor = vivid(node.color, 58)
      const borderColor = vivid(node.color, 78)

      ctx.save()
      ctx.globalAlpha = dimmed ? 0.18 : 1

      if (!dimmed) {
        ctx.shadowColor = fillColor
        ctx.shadowBlur = isActive ? 28 : 16
      }

      ctx.beginPath()
      ctx.arc(x, y, radius, 0, 2 * Math.PI)
      ctx.fillStyle = fillColor
      ctx.fill()

      ctx.shadowBlur = 0
      ctx.lineWidth = isActive ? 4 : 2.5
      ctx.strokeStyle = isActive ? '#ffffff' : borderColor
      if (node.dashedBorder) ctx.setLineDash([4, 3])
      ctx.stroke()
      ctx.setLineDash([])
      ctx.restore()

      if (globalScale > 1.1 || isActive) {
        ctx.font = `${13 / globalScale}px "Space Grotesk", system-ui, sans-serif`
        ctx.fillStyle = isActive ? '#ffffff' : '#e5e7eb'
        ctx.textAlign = 'center'
        ctx.globalAlpha = dimmed ? 0.18 : 1
        ctx.fillText(node.repo.name, x, y + radius + 12 / globalScale)
        ctx.globalAlpha = 1
      }
    },
    [neighborIds, activeId],
  )

  // Dibuja el área de click con el mismo radio que el círculo visible
  // (ver comentario en nodeRadius). Sin esto, react-force-graph-2d usa su
  // propio radio por defecto para detectar clicks, que no coincide con lo
  // que se ve en pantalla.
  const nodePointerAreaPaint = useCallback((node: FGNodeRendered, color: string, ctx: CanvasRenderingContext2D) => {
    const x = node.x ?? 0
    const y = node.y ?? 0
    ctx.beginPath()
    ctx.arc(x, y, nodeRadius(node), 0, 2 * Math.PI)
    ctx.fillStyle = color
    ctx.fill()
  }, [])

  const isLinkActive = useCallback(
    (link: FGLinkRendered) => {
      if (!neighborIds) return true
      const sourceId = typeof link.source === 'object' ? link.source.id : link.source
      const targetId = typeof link.target === 'object' ? link.target.id : link.target
      return neighborIds.has(sourceId) && neighborIds.has(targetId)
    },
    [neighborIds],
  )

  const linkColor = useCallback(
    (link: FGLinkRendered) => (isLinkActive(link) ? 'rgba(94, 234, 212, 0.9)' : 'rgba(180, 195, 215, 0.55)'),
    [isLinkActive],
  )

  const hasFittedRef = useRef(false)
  const nodeIdsKey = graph.nodes.map((n) => n.id).join(',')

  // El grafo tarda ~150 ticks animados (unos 2-3s en pantalla) en asentarse
  // la primera vez, y durante toda esa ventana los nodos se siguen moviendo.
  // Un click hecho en ese lapso apunta a donde el nodo ESTABA, no a donde
  // termina, y se percibe como "el grafo no responde al click" — react-force-graph
  // no expone ningún método para saltar ese asentamiento de forma sincrónica
  // (tickFrame/isEngineRunning existen en la librería pero el wrapper de React
  // no los reenvía). La solución robusta es no dejar clickear nada hasta que
  // onEngineStop confirme que la simulación realmente terminó: `ready` gatea
  // pointer-events sobre el propio grafo, así nunca hay ventana para clickear
  // un nodo en movimiento. No sacar este gate sin reemplazarlo por algo
  // equivalente.
  const [ready, setReady] = useState(false)

  useLayoutEffect(() => {
    hasFittedRef.current = false
    setReady(false)
  }, [nodeIdsKey])

  // Con pocos nodos, la repulsión/distancia por defecto de d3-force los deja
  // pegados o superpuestos, así que se separan a mano y se reinicia la
  // simulación con esa fuerza. useLayoutEffect (no useEffect) para que corra
  // antes del primer tick real (que llega recién en el siguiente frame).
  //
  // Depende de graphData (no solo de los ids): todo graphData nuevo debe
  // arrancar con nuestras fuerzas y la simulación recalentada.
  useLayoutEffect(() => {
    if (reducedMotion) return
    const fg = fgRef.current
    if (!fg) return
    configureForces({
      getForce: (name) => fg.d3Force(name),
      setForce: (name, force) => {
        fg.d3Force(name, force)
      },
    })
    fg.d3ReheatSimulation()
  }, [graphData, reducedMotion, fgMounted])

  const handleEngineStop = useCallback(() => {
    setReady(true)

    // graphData fija (fx/fy) los nodos ya conocidos a su posición ancla
    // SOLO para que la física no los mueva mientras el grafo se está
    // reacomodando por un cambio de filtro (ver comentario en graphData).
    // Si se dejaran fijos para siempre, el día que el usuario arrastra UNO
    // se vuelve el único cuerpo libre en una estructura rígida: toda la
    // tensión de sus fuerzas (charge + link contra vecinos inmóviles) se
    // concentra en ese nodo solo y lo dispara/oscila — "las físicas rotas".
    // Por eso, apenas termina de asentarse (acá, en cada engine stop, no
    // solo el primero), se liberan todos para que el grafo vuelva a ser una
    // simulación libre normal hasta el próximo cambio de filtro.
    // El nodo que se está arrastrando no se suelta: si el motor para en medio
    // del arrastre, perdería fx/fy y derivaría entre dos pointermove.
    const draggingId = dragRef.current?.node.id
    for (const node of prevNodesRef.current) {
      if (!staticLayout?.has(node.id) && node.id !== draggingId) {
        node.fx = undefined
        node.fy = undefined
      }
    }

    if (hasFittedRef.current) return
    hasFittedRef.current = true
    fgRef.current?.zoomToFit(reducedMotion ? 0 : 400, 80)
    // Solo la primerísima vez que un asentamiento termina en toda la vida
    // del componente (que, al montar, siempre es con el grafo completo sin
    // filtrar) se guarda la foto de posiciones. hasFittedRef se resetea en
    // cada cambio de filtro para volver a hacer zoomToFit, pero esta foto NO
    // se debe pisar con layouts de subconjuntos filtrados (más espaciados
    // por tener menos nodos compitiendo por repulsión) — si no, "reset"
    // volvería a un layout intermedio en vez de al original.
    // En reduced motion las posiciones vienen del layout estático, no de un
    // asentamiento animado: no se toman como anclas del modo animado.
    if (!initialPositionsRef.current && !staticLayout) {
      const snapshot = new Map<string, { x: number; y: number }>()
      for (const node of prevNodesRef.current) {
        if (node.x !== undefined && node.y !== undefined) snapshot.set(node.id, { x: node.x, y: node.y })
      }
      initialPositionsRef.current = snapshot
    }
  }, [staticLayout, reducedMotion])

  // Si ningún nodo visible está libre (reduced motion, o un filtro que solo
  // deja nodos ya anclados), nada se va a mover: no hace falta esperar al
  // engine stop para habilitar el click.
  const interactive = reducedMotion || ready || !graphData.hasFreeNodes

  // Detección de click/hover/arrastre propia, independiente del picking
  // interno de react-force-graph-2d (que lee píxeles de un canvas oculto
  // —shadow canvas— para saber qué nodo tocaste, y el drag nativo depende
  // de ese mismo mecanismo). Algunos navegadores/extensiones de privacidad
  // bloquean o alteran esa lectura como medida anti-fingerprinting: el
  // dibujo se ve perfecto pero ningún click ni arrastre funciona nunca, sin
  // ningún error visible. screen2GraphCoords es pura transformación de
  // zoom/pan (sin leer píxeles), así que este cálculo funciona siempre.
  // onNodeClick/onNodeHover de la librería quedan igual como respaldo, pero
  // esta es la vía que de verdad hay que sostener.
  const containerRef = useRef<HTMLDivElement | null>(null)

  // react-force-graph-2d no trae ResizeObserver propio: si no le pasamos
  // width/height, usa window.innerWidth/innerHeight fijados una sola vez al
  // montar (ver adjustCanvasSize/resetTransform en force-graph.mjs). El
  // header ocupa espacio arriba del contenedor, así que esas dimensiones ya
  // arrancan desalineadas del tamaño real; y como resetTransform() lee
  // devicePixelRatio fresco en cada frame pero el canvas interno queda con
  // el tamaño de memoria viejo, cualquier cambio de zoom del navegador
  // (que sí cambia window.innerWidth/innerHeight y devicePixelRatio) deja
  // la matriz de transformación del canvas completamente desincronizada del
  // buffer real. Mientras tanto nuestro propio hit-test (findNodeAtPoint)
  // usa el rect en vivo del contenedor, así que ese desfase es justo lo que
  // rompe arrastre/click bajo zoom. Medimos el contenedor nosotros mismos y
  // se lo pasamos explícito para que la librería nunca use su default.
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)

  useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return
    const measure = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height })
      }
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Al abrir/cerrar el panel o rotar el móvil cambia el tamaño del
  // contenedor: re-encuadrar para que el grafo no quede cortado o perdido.
  useEffect(() => {
    if (!size || !hasFittedRef.current) return
    const id = window.setTimeout(() => fgRef.current?.zoomToFit(reducedMotion ? 0 : 300, 80), 120)
    return () => window.clearTimeout(id)
  }, [size, reducedMotion])

  const findNodeAtPoint = useCallback(
    (clientX: number, clientY: number): FGNodeRendered | null => {
      const fg = fgRef.current
      const el = containerRef.current
      if (!fg || !el) return null
      const rect = el.getBoundingClientRect()
      const { x: gx, y: gy } = fg.screen2GraphCoords(clientX - rect.left, clientY - rect.top)
      return findNodeAt(graphData.nodes, gx, gy)
    },
    [graphData],
  )

  // La detección de click/arrastre propia (más abajo) hace stopPropagation()
  // sobre el evento pointerdown de React, lo cual alcanza para frenar el pan
  // con mouse. Pero en touch, d3-zoom (dentro de la librería) escucha
  // 'touchstart' nativo por su cuenta — un evento aparte del pointerdown, que
  // nuestro stopPropagation no toca — así que arrastrar un nodo con el dedo
  // también paneaba la cámara al mismo tiempo. enablePanInteraction es el
  // gancho que expone la librería para bloquear el pan en el origen: recibe
  // el evento nativo (mouse o touch) y devuelve false si el gesto arrancó
  // sobre un nodo.
  //
  // Solo se filtra el PAN: d3-zoom consulta enableZoomInteraction únicamente
  // para 'wheel', así que filtrarlo con el mismo hit-test hacía que la rueda
  // no hiciera zoom con el cursor sobre un nodo. Y un pinch con 2 dedos se
  // deja pasar aunque un dedo caiga sobre un nodo.
  const allowPan = useCallback(
    (native: MouseEvent | TouchEvent) => {
      let point: { x: number; y: number } | null
      let touchCount = 0
      if ('touches' in native) {
        touchCount = native.touches.length
        const touch = native.touches[0] ?? native.changedTouches[0]
        point = touch ? { x: touch.clientX, y: touch.clientY } : null
      } else {
        point = { x: native.clientX, y: native.clientY }
      }
      const overNode = point !== null && findNodeAtPoint(point.x, point.y) !== null
      return shouldCanvasHandleGesture({ touchCount, overNode })
    },
    [findNodeAtPoint],
  )

  // Pointerdown sobre un nodo empieza el arrastre; si el puntero nunca se
  // mueve más que DRAG_TOLERANCE_PX se interpreta como click/tap al soltar
  // (mismo criterio que usa la librería internamente). Se usan Pointer Events
  // (no Mouse Events) para que mouse, touch y pen compartan el mismo camino:
  // en celular no hay mousedown/mousemove reales, así que con solo mouse
  // events el arrastre y el tap sobre nodos no respondían nunca al tacto.
  // pointermove/pointerup van en window, no en el contenedor, porque el
  // puntero puede salirse del área del grafo en medio del arrastre.
  const dragRef = useRef<
    { node: FGNodeRendered; startClientX: number; startClientY: number; moved: boolean; pointerId: number } | null
  >(null)
  const DRAG_TOLERANCE_PX = 4
  // Reheat de la simulación durante el arrastre, espaciado en el tiempo: sin
  // esto habría que elegir entre no reactivar nunca la física (nodos vecinos
  // quedan estáticos mientras arrastrás) o reactivarla una sola vez al
  // empezar (cooldownTicks se agota si mantenés apretado más de ~2-3s y el
  // resto de nodos se congela hasta que soltás). Reenganchar cada cierto
  // intervalo mientras el mouse sigue en movimiento mantiene la simulación
  // viva todo lo que dure el arrastre.
  const lastReheatAtRef = useRef(0)
  const reducedMotionRef = useRef(reducedMotion)
  reducedMotionRef.current = reducedMotion
  const REHEAT_INTERVAL_MS = 400

  const handleContainerPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (dragRef.current) return
      if (e.pointerType === 'touch') return
      const node = findNodeAtPoint(e.clientX, e.clientY)
      setHoveredId(node ? node.id : null)
    },
    [findNodeAtPoint],
  )

  // onPointerDownCapture (no onPointerDown): react-force-graph-2d ata su
  // propio pan/zoom (d3-zoom) directamente al <canvas>, un descendiente de
  // este div. Un handler en fase de "bubble" corre DESPUÉS de que el canvas
  // ya recibió el evento y arrancó su propio pan — preventDefault() no lo
  // frena porque es un listener nativo distinto en otro elemento.
  // stopPropagation() en fase de CAPTURA (de afuera hacia adentro) sí lo
  // frena, porque corre antes de que el evento llegue al canvas. Sin esto,
  // arrastrar un nodo también paneaba/pellizcaba toda la cámara al mismo
  // tiempo (mismo delta aplicado dos veces: al nodo y a la vista).
  const handleContainerPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!interactive) return
      if (dragRef.current) return // ya hay un puntero arrastrando (pinch-zoom con 2 dedos no debe pisarlo)
      const node = findNodeAtPoint(e.clientX, e.clientY)
      if (!node) return
      e.preventDefault()
      e.stopPropagation()
      dragRef.current = { node, startClientX: e.clientX, startClientY: e.clientY, moved: false, pointerId: e.pointerId }
    },
    [findNodeAtPoint, interactive],
  )

  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current
      const fg = fgRef.current
      const el = containerRef.current
      if (!drag || !fg || !el || e.pointerId !== drag.pointerId) return
      const dx = e.clientX - drag.startClientX
      const dy = e.clientY - drag.startClientY
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < DRAG_TOLERANCE_PX) return
        drag.moved = true
        if (reducedMotionRef.current) {
          // Sin física animada: solo se mueve el nodo arrastrado (ver abajo).
        } else {
        // Reactiva la simulación para que los nodos conectados reaccionen al
        // arrastre (si no, quedan estáticos: "las físicas no funcionan").
        // No se toca `ready` acá: el hit-test propio (findNodeAtPoint) lee
        // las posiciones mutadas en vivo, no una copia vieja, así que no hay
        // riesgo de clickear "donde el nodo estaba" como en el asentamiento
        // inicial — bloquear la interacción acá solo generaba el cartel
        // "acomodando nodos" en cada arrastre, por mínimo que fuera.
        fg.d3ReheatSimulation()
        lastReheatAtRef.current = performance.now()
        }
      } else if (!reducedMotionRef.current) {
        // Sin este re-reheat periódico, cooldownTicks se agota si el drag
        // dura más de unos segundos: el motor para por completo y el resto
        // de nodos queda congelado (no siguen al nodo arrastrado) hasta soltar.
        const now = performance.now()
        if (now - lastReheatAtRef.current > REHEAT_INTERVAL_MS) {
          fg.d3ReheatSimulation()
          lastReheatAtRef.current = now
        }
      }
      const rect = el.getBoundingClientRect()
      const { x, y } = fg.screen2GraphCoords(e.clientX - rect.left, e.clientY - rect.top)
      drag.node.x = x
      drag.node.y = y
      drag.node.fx = x
      drag.node.fy = y
      // En reduced motion el motor está parado (cooldownTicks 0) y con
      // autoPauseRedraw el canvas no se redibuja solo: un "reheat" hace un
      // único frame sin ticks de física (todos los nodos están fijos).
      if (reducedMotionRef.current) fg.d3ReheatSimulation()
      setHoveredId(drag.node.id)
    }

    const handleWindowPointerUp = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || e.pointerId !== drag.pointerId) return
      dragRef.current = null
      if (!drag.moved) {
        onSelectNode(drag.node)
        return
      }
      // En reduced motion no hay física que lo devuelva a su lugar: el nodo
      // queda fijo donde se soltó (y no se recalienta nada).
      if (reducedMotionRef.current) return
      // Soltar el nodo: fx/fy lo tenían fijo (d3-force ignora la física
      // mientras están seteados). Sin este reset, todo nodo arrastrado queda
      // pegado en su lugar para siempre y pierde movilidad.
      drag.node.fx = undefined
      drag.node.fy = undefined
      fgRef.current?.d3ReheatSimulation()
    }

    // pointercancel: el sistema operativo/navegador puede interrumpir un
    // touch en curso (gesto de sistema, cambio de app, scroll del navegador
    // tomando el control). Sin escucharlo, ese dedo queda "atrapado" en
    // dragRef para siempre y el nodo se ve congelado en su última posición.
    window.addEventListener('pointermove', handleWindowPointerMove)
    window.addEventListener('pointerup', handleWindowPointerUp)
    window.addEventListener('pointercancel', handleWindowPointerUp)
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove)
      window.removeEventListener('pointerup', handleWindowPointerUp)
      window.removeEventListener('pointercancel', handleWindowPointerUp)
    }
  }, [onSelectNode])

  const nodeButtonsRef = useRef<Array<HTMLButtonElement | null>>([])

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault()
      const next = (index + 1) % graph.nodes.length
      nodeButtonsRef.current[next]?.focus()
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault()
      const prev = (index - 1 + graph.nodes.length) % graph.nodes.length
      nodeButtonsRef.current[prev]?.focus()
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      const node = graph.nodes[index]
      if (node) onSelectNode(node)
    }
  }

  return (
    <div className="relative h-full w-full">
      <div
        ref={containerRef}
        className={`h-full w-full ${interactive ? '' : 'pointer-events-none'}`}
        style={{ cursor: hoveredId ? 'pointer' : 'default', touchAction: 'none' }}
        onPointerDownCapture={handleContainerPointerDown}
        onPointerMove={handleContainerPointerMove}
        onPointerLeave={() => setHoveredId(null)}
      >
        {size && (
        <ForceGraph2D
          ref={setFgRef}
          width={size.width}
          height={size.height}
          graphData={graphData}
          backgroundColor="#0b0d10"
          nodeId="id"
          nodeVal={(node) => node.size}
          nodeCanvasObject={nodeCanvasObject}
          nodePointerAreaPaint={nodePointerAreaPaint}
          linkWidth={(link) => (isLinkActive(link) ? 5 : 3)}
          linkColor={linkColor}
          linkDirectionalParticles={(link) => (!reducedMotion && isLinkActive(link) ? 3 : 0)}
          linkDirectionalParticleWidth={3}
          linkDirectionalParticleColor={() => '#5eead4'}
          linkDirectionalParticleSpeed={0.004}
          onNodeHover={(node) => setHoveredId(node ? node.id : null)}
          onNodeClick={(node) => onSelectNode(node)}
          onEngineStop={handleEngineStop}
          onBackgroundClick={onBackgroundClick ? () => onBackgroundClick() : undefined}
          nodeLabel={() => ''}
          linkLabel={() => ''}
          cooldownTicks={reducedMotion ? 0 : PHYSICS.cooldownTicks}
          warmupTicks={0}
          d3AlphaDecay={PHYSICS.alphaDecay}
          d3AlphaMin={PHYSICS.alphaMin}
          minZoom={0.3}
          maxZoom={8}
          enablePanInteraction={allowPan}
          enableZoomInteraction
        />
        )}
      </div>

      {!interactive && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded bg-surface/80 px-2 py-1 font-mono text-[10px] text-gray-400">
          acomodando nodos…
        </div>
      )}

      {/* Navegación por teclado: lista accesible oculta visualmente, equivalente a recorrer el grafo con Tab/flechas */}
      <ul className="sr-only" aria-label="Navegación por teclado entre proyectos del grafo">
        {graph.nodes.map((node, i) => (
          <li key={node.id}>
            <button
              ref={(el) => {
                nodeButtonsRef.current[i] = el
              }}
              type="button"
              onFocus={() => {
                setFocusedId(node.id)
                // Llevar la cámara al nodo enfocado con teclado (posición viva de la simulación).
                const live = graphData.nodes.find((n) => n.id === node.id)
                if (live?.x !== undefined && live.y !== undefined) {
                  fgRef.current?.centerAt(live.x, live.y, reducedMotion ? 0 : 400)
                }
              }}
              onBlur={() => setFocusedId((curr) => (curr === node.id ? null : curr))}
              onKeyDown={(e) => handleKeyDown(e, i)}
              onClick={() => onSelectNode(node)}
            >
              {node.repo.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
