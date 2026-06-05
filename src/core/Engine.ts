import {Layer} from "@core/Layer"
import {BackgroundMode, BackgroundState, LayerName, PageFormat, ToolType} from "../types"
import {
    Adaptable,
    isPointBased,
    isStrokeBased,
    PointBasedShape,
    ShapePatch,
    StrokeBasedShape
} from "../shapes/Adaptable"
import {AbstractShape} from "../shapes/AbstractShape"
import {AbstractWidgetShape} from "../shapes/AbstractWidgetShape"
import {Stroke} from "../shapes/Stroke"
import {Group} from "../shapes/Group"
import {Bounds, Point} from "../shapes/GeometryTypes"
import {SnapManager} from "../snap/SnapManager"
import {type SnapGeometry, SnapWorkerClient} from "../snap/SnapWorkerClient"
import {ShapeFactory, ShapeStartConfig} from "@core/ShapeFactory"
import {pickShapesInRect, unionBounds} from "@core/selection-pick"
import {scaleFactorFrom, type PivotMode, type ResizeHandle} from "@core/selection-scale"
import {snapRotation} from "@core/selection-rotate"
import {
  boxFromBounds, boxCorners, boxCenter, oppositeCorner, boxAABB, hitBoxCorner,
  translateBox, scaleBox, rotateBox, type SelectionBox,
} from "@core/selection-box"
import {collectLeaves} from "@core/selection-props"
import {reorder, type ZOrderOp} from "@core/z-order"
import {drawGrid, drawHex, drawRuled} from "@core/helper"
import {SnapRenderer} from "../snap/visual/SnapRenderer"
import type {SnapResult} from "../snap/SnapResult"
import type {IDrawingContext} from "./DrawingContext"
import {HoldIndicatorRenderer} from "./HoldIndicatorRenderer"
import {TextShape} from "../shapes/TextShape"

interface PersistedState {
    title?: string
    background?: BackgroundState
    pageFormat?: PageFormat
    shapes?: unknown[]
}

function isPageFormat(value: unknown): value is PageFormat {
    return value === 'none' || value === 'a4-portrait' || value === 'a4-landscape'
}

function isPersistedState(value: unknown): value is PersistedState {
    if (value === null || typeof value !== 'object') return false
    const v = value as Record<string, unknown>
    if (v.title !== undefined && typeof v.title !== 'string') return false
    if (v.shapes !== undefined && !Array.isArray(v.shapes)) return false
    if (v.background !== undefined && !isBackgroundState(v.background)) return false
    if (v.pageFormat !== undefined && !isPageFormat(v.pageFormat)) return false
    return true
}

function isBackgroundState(value: unknown): value is BackgroundState {
    if (value === null || typeof value !== 'object') return false
    const v = value as Record<string, unknown>
    return typeof v.mode === 'string'
        && (v.mode === 'none' || v.mode === 'grid' || v.mode === 'ruled' || v.mode === 'hex')
}

type SnapResolution = { x: number; y: number; snapResult: SnapResult | null }

/** Entrée d'historique pour undo/redo. */
type HistoryEntry =
    | { type: 'add'; shape: Adaptable }
    | { type: 'erase'; before: Adaptable[]; after: Adaptable[] }
    | { type: 'bulk'; before: Adaptable[]; after: Adaptable[]; selBefore: string[]; selAfter: string[] }
    | { type: 'move'; ids: string[]; dx: number; dy: number }
    | { type: 'scale'; ids: string[]; factor: number; pivot: Point }
    | { type: 'rotate'; ids: string[]; angle: number; pivot: Point }
    | { type: 'props'; changes: { shape: Adaptable; before: Record<string, any>; after: Record<string, any> }[]; ids: string[] }

export class Engine {
    public bezier = false // toggle global
    private _title = ''

    private static NO_SNAP_TOOLS = new Set<ToolType>(['pen', 'highlighter', 'text'])
    private static HOVER_SNAP_EXCLUDED = new Set<ToolType>([...Engine.NO_SNAP_TOOLS, 'eraser', 'move', 'select'])

    /** Délai max (ms) au-delà duquel un résultat de hover snap caché est considéré périmé. */
    private static SNAP_FRESHNESS_MS = 200
    /** Durée (ms) du fade-out du tempLayer après commit d'une shape sans layer, et du hold pending. */
    private static HOLD_DEFAULT_MS = 500
    private static TEMP_FADE_MS = 500

    /** Tolérances et tailles (en pixels écran) utilisées pour le hit-test et les overlays. */
    private static readonly HIT = {
        POINT_TOLERANCE_PX: 14,    // 1er/dernier point d'une shape en cours
        HANDLE_TOLERANCE_PX: 14,   // handles move/duplicate/delete
        SHAPE_TOLERANCE_PX: 6,     // findShapeAt
        SELECTION_PAD_PX: 8,       // padding bounding box sélection
        HANDLE_RADIUS_PX: 7,       // rayon des cercles handles
        HANDLE_GAP_PX: 20,         // espacement entre handles
        ROTATE_SNAP_PX: 60,        // rayon écran du disque d'accrochage angulaire
    } as const

    /** Palette centralisée pour les overlays (sélection, indicateurs, points validés). */
    private static readonly COLORS = {
        SELECTION: '#3b82f6',          // bounding box + handles move/duplicate
        SELECTION_DELETE: '#ef4444',          // handle delete
        MARQUEE_FILL: 'rgba(59, 130, 246, 0.12)',   // remplissage du rectangle de sélection
        REFERENCE_BORDER: '#aaaaaa',          // bordure du PDF de référence
        POINT_VALIDATED: '#888',             // points déjà commit
        POINT_FIRST_RING: '#22c55e',          // anneau 1er point (closable)
        POINT_LAST_RING: '#f97316',          // anneau dernier point (open path)
        GRID_PREVIEW: '#00A8FF',          // overlay temporaire de la grille de snap
        HOLD_PENDING: 'rgba(0, 120, 255, 0.85)',
        HOLD_PENDING_BG: 'rgba(0, 120, 255, 0.20)',
        HOLD_ADJUSTING: 'rgba(0, 180, 80, 0.95)',
        EXPORT_BG: 'white',
        PAGE_BORDER: '#c0c0c0',               // bordure du cadre de page (guide A4)
        PAGE_SHADOW: 'rgba(0, 0, 0, 0.18)',   // ombre portée du cadre de page
    } as const

    /** Dimensions A4 en pixels CSS @ 96 DPI (210 × 297 mm). Indépendant du devicePixelRatio. */
    private static readonly A4 = {W: 794, H: 1123} as const

    private container: HTMLDivElement
    private overlay!: Layer
    private _tempLayer!: Layer
    private _layers: Record<LayerName, Layer>
    private _shapes: Adaptable[] = []
    private _currentShape: Adaptable | null = null
    private _drawState: 'idle' | 'drawing-points' | 'drawing-stroke' = 'idle'
    /** Point en cours de preview (curseur entre 2 commits). Commit au pointerup. */
    private _pendingPoint: Point | null = null
    private _strokeStartTime = 0
    private _background: BackgroundState = {
        mode: 'none',
        grid: {size: 80, color: '#777777', lineWidth: 1},
        ruled: {spacing: 40, color: '#777777', lineWidth: 1},
        hex: {size: 40, color: '#777777', lineWidth: 1, orientation: 'pointy'},
    }
    private _pageId = 'default'
    private _pageFormat: PageFormat = 'none'
    private _onSaveCallback?: () => void
    private _snapManager: SnapManager = new SnapManager({snapRadius: 10})
    private _snapWorkerClient: SnapWorkerClient
    private _geometryDirty = true
    private _cachedGeometry: SnapGeometry = {points: [], segments: [], circles: []}
    private snapRenderer: SnapRenderer
    private holdRenderer: HoldIndicatorRenderer
    private _resizeObserver: ResizeObserver
    private _viewTransform = {x: 0, y: 0, scale: 1}
    private _referenceBitmap: ImageBitmap | null = null
    private _history: HistoryEntry[] = []
    private _redoStack: HistoryEntry[] = []
    /** Sélection multiple : ids d'éléments de premier niveau de `_shapes` (ordre d'insertion). */
    private _selection = new Set<string>()
    /** Session de gomme en cours : snapshot du _shapes array au début. */
    private _eraseSession: { before: Adaptable[]; layer: LayerName | null } | null = null
    /** Session de déplacement de la sélection en cours : ids + delta total accumulé (pour l'undo). */
    private _moveSession: { ids: string[]; dx: number; dy: number } | null = null
    /** Session de redimensionnement en cours : ids + pivot fixe + coin saisi + facteur cumulé (pour l'undo). */
    private _scaleSession: { ids: string[]; pivot: Point; startCorner: Point; factor: number } | null = null
    /** Session de rotation en cours : ids + pivot fixe + angle initial du coin saisi + angle cumulé + dernier curseur (pour le visuel). */
    private _rotateSession: { ids: string[]; pivot: Point; startAngle: number; angle: number; lastX: number; lastY: number } | null = null
    /** Boîte de sélection orientée courante (OBB). Recalculée en AABB au changement de sélection. */
    private _selectionBox: SelectionBox | null = null
    /** Clé de l'ensemble sélectionné pour détecter un vrai changement de sélection. */
    private _selectionBoxKey: string | null = null
    private _snapGridEnabled = false
    private _snapGridSize = 80
    private _gridPreviewTimer: ReturnType<typeof setTimeout> | null = null
    private _tempFadeTimer: ReturnType<typeof requestAnimationFrame> | null = null

    // --- Hold indicator (long-press tactile sur 1er point) ---
    private _holdState: 'idle' | 'pending' | 'adjusting' = 'idle'
    private _holdAnchor: Point = {x: 0, y: 0}
    private _holdStartTime = 0
    private _holdDuration = Engine.HOLD_DEFAULT_MS
    private _holdRafId: number | null = null
    private _lastHoverSnap: { reqX: number; reqY: number; result: SnapResult | null; ts: number } | null = null

    constructor(container: HTMLDivElement, defaultBackground?: BackgroundState) {
        this.container = container
        this.container.style.position = 'relative'

        this._layers = {
            BACKGROUND: new Layer(this.container, {name: 'BACKGROUND', zIndex: 1}),
            REFERENCE: new Layer(this.container, {name: 'REFERENCE', zIndex: 2}),
            OVERLAY: new Layer(this.container, {name: 'OVERLAY', zIndex: 3}),
            MAIN: new Layer(this.container, {name: 'MAIN', zIndex: 4}),
            LAYER: new Layer(this.container, {name: 'LAYER', zIndex: 5}),
        }

        this._tempLayer = new Layer(this.container, {name: 'TEMP', zIndex: 6})
        this.overlay = new Layer(this.container, {name: 'overlay', zIndex: 99})

        this.snapRenderer = new SnapRenderer(this.overlay.ctx)
        this.holdRenderer = new HoldIndicatorRenderer(this.overlay.ctx, {
            pending: Engine.COLORS.HOLD_PENDING,
            pendingBg: Engine.COLORS.HOLD_PENDING_BG,
            adjusting: Engine.COLORS.HOLD_ADJUSTING,
        })
        this._snapWorkerClient = new SnapWorkerClient()

        if (defaultBackground) this._applyBackground(defaultBackground)

        this._resizeObserver = new ResizeObserver(() => this.resize())
        this._resizeObserver.observe(this.container)

        // Injecte le callback de re-render pour les TextShapes async
        TextShape.redrawCallback = () => this.draw()

        // Grid snap désactivé par défaut
        this._snapManager.setStrategyEnabled('grid', false)
    }

    get snapGridEnabled(): boolean {
        return this._snapGridEnabled
    }

    set snapGridEnabled(enabled: boolean) {
        this._snapGridEnabled = enabled
        this._snapManager.setStrategyEnabled('grid', enabled)
    }

    get snapGridSize(): number {
        return this._snapGridSize
    }

    set snapGridSize(size: number) {
        this._snapGridSize = size
        this._snapManager.setGridSize(size)
    }

    get snapManager(): SnapManager {
        return this._snapManager
    }

    private get _storageKey(): string {
        return 'pi_note_draft_' + this._pageId
    }

    setPageId(id: string) {
        this._pageId = id
    }

    set onSave(cb: () => void) {
        this._onSaveCallback = cb
    }

    setViewTransform(x: number, y: number, scale: number) {
        this._viewTransform = {x, y, scale}
    }

    get shapes(): readonly Adaptable[] {
        return this._shapes
    }

    get currentShape(): Adaptable | null {
        return this._currentShape
    }

    get layers(): Layer[] {
        return Object.values(this._layers)
    }

    get mode(): BackgroundMode {
        return this._background.mode
    }

    set mode(value: BackgroundMode) {
        this._background.mode = value
    }

    get title(): string {
        return this._title
    }

    set title(value: string) {
        this._title = value
        this._safeSave()
    }

    get backgroundState(): BackgroundState {
        return {...this._background}
    }

    get pageFormat(): PageFormat {
        return this._pageFormat
    }

    /** Définit le format de page (guide de mise en page), redessine et persiste. */
    setPageFormat(format: PageFormat) {
        this._pageFormat = format
        this.draw()
        this._safeSave()
    }

    /** Bounding box du cadre de page en coordonnées monde, ou null si aucun format actif. */
    getPageBounds(): Bounds | null {
        if (this._pageFormat === 'none') return null
        const portrait = this._pageFormat === 'a4-portrait'
        const w = portrait ? Engine.A4.W : Engine.A4.H
        const h = portrait ? Engine.A4.H : Engine.A4.W
        return {minX: 0, minY: 0, maxX: w, maxY: h}
    }

    // --- Shape creation (FSM unifiée, contrat point-based) ---

    /** Crée la shape courante et met l'engine en état de dessin. Ne stage aucun point. */
    beginDraw(config: ShapeStartConfig): Adaptable {
        this._cancelTempFade()
        const shape = ShapeFactory.create(config)
        this._currentShape = shape
        this._pendingPoint = null

        if (isStrokeBased(shape)) {
            this._drawState = 'drawing-stroke'
            this._strokeStartTime = Date.now()
            // Propage le toggle bezier global sur le Stroke en cours
            if (shape instanceof Stroke) shape.bezier = this.bezier
        } else {
            this._drawState = 'drawing-points'
        }
        return shape
    }

    /**
     * pointerdown sur le canvas pendant un dessin.
     * - Stroke : ajoute le point initial.
     * - Point-based : si clic sur 1er/dernier point validé (≥ minPoints), finalize.
     *   Sinon : si c'est le 1er point de la shape, commit immédiatement (cas du drag
     *   tablette : down=p0, up=p1). Pour les points suivants, alimente le pending
     *   point ; il sera commit au pointerup.
     */
    pointerDown(x: number, y: number): 'staged' | 'closed' | 'finished' | 'dialog' | 'noop' {
        const shape = this._currentShape
        if (!shape) return 'noop'

        if (this._drawState === 'drawing-stroke' && isStrokeBased(shape)) {
            return this._pointerDownStroke(shape, x, y)
        }
        if (this._drawState === 'drawing-points' && isPointBased(shape)) {
            return this._pointerDownPoints(shape, x, y)
        }
        return 'noop'
    }

    /** pointerDown branche stroke : ajoute simplement un point au tracé. */
    private _pointerDownStroke(shape: StrokeBasedShape, x: number, y: number): 'staged' {
        shape.addPoint({x, y, t: Date.now() - this._strokeStartTime})
        return 'staged'
    }

    /** pointerDown branche point-based : finalize si clic 1er/dernier point, sinon stage. */
    private _pointerDownPoints(shape: PointBasedShape, x: number, y: number): 'staged' | 'closed' | 'finished' | 'dialog' {
        // Hit-test sur les points validés (prime sur snap)
        if (shape.points.length >= shape.minPoints) {
            if (this.isOverFirstPoint(x, y)) {
                shape.finalize(true)
                this._commitCurrentShape()
                return 'closed'
            }
            if (this.isOverLastPoint(x, y)) {
                shape.finalize(false)
                this._commitCurrentShape()
                return 'closed'
            }
        }

        const snapped = this._maybeSnap(x, y, shape)
        const p = {x: snapped.x, y: snapped.y}

        if (shape.points.length === 0) {
            // 1er point : commit immédiat (flux drag tablette : down=p0, up=p1)
            shape.commitPoint(p)
            this._pendingPoint = null
            if (shape.points.length >= shape.maxPoints) {
                return this._finalizePointShape(shape)
            }
        } else {
            // Points suivants : pending, commit au pointerup
            this._pendingPoint = p
            shape.previewWith(shape.points, p)
        }
        this._drawPointPreview(snapped.snapResult)
        return 'staged'
    }

    /** pointermove pendant un dessin. Met à jour la preview (curseur, snap, indicateurs). */
    pointerMove(x: number, y: number): void {
        const shape = this._currentShape
        if (!shape) return

        if (this._drawState === 'drawing-stroke' && isStrokeBased(shape)) {
            const t = Date.now() - this._strokeStartTime
            shape.addPoint({x, y, t, pressure: 0})
            this.overlay.clear()
            this._tempLayer.clear()
            const {x: tx, y: ty, scale} = this._viewTransform
            const ctx = this._tempLayer.ctx
            ctx.save()
            ctx.translate(tx, ty)
            ctx.scale(scale, scale)
            shape.draw(ctx)
            ctx.restore()
            return
        }

        if (this._drawState === 'drawing-points' && isPointBased(shape)) {
            const snapped = this._maybeSnap(x, y, shape)
            this._pendingPoint = {x: snapped.x, y: snapped.y}
            shape.previewWith(shape.points, this._pendingPoint)
            this._drawPointPreview(snapped.snapResult)
        }
    }

    /**
     * pointerup pendant un dessin.
     * - Stroke : finalize le tracé.
     * - Point-based : si un pending point existe, le commit. Si maxPoints est
     *   atteint, finalize. Pour les widgets, retourne 'dialog'.
     */
    pointerUp(_x: number, _y: number): 'continue' | 'finished' | 'dialog' {
        const shape = this._currentShape
        if (!shape) return 'finished'

        if (this._drawState === 'drawing-stroke' && isStrokeBased(shape)) {
            shape.onEnd?.()
            this._commitCurrentShape()
            return 'finished'
        }

        if (this._drawState === 'drawing-points' && isPointBased(shape)) {
            if (this._pendingPoint && shape.points.length < shape.maxPoints) {
                shape.commitPoint(this._pendingPoint)
                this._pendingPoint = null
                if (shape.points.length >= shape.maxPoints) {
                    return this._finalizePointShape(shape)
                }
            }
            this._drawPointPreview(null)
            return 'continue'
        }

        return 'finished'
    }

    /** Finalise une shape point-based qui vient d'atteindre maxPoints. */
    private _finalizePointShape(shape: PointBasedShape): 'finished' | 'dialog' {
        shape.finalize(false)
        if (shape instanceof AbstractWidgetShape) {
            if (!shape.hasSufficientSize()) {
                this.cancelDraw()
                return 'finished'
            }
            return 'dialog'
        }
        this._commitCurrentShape()
        return 'finished'
    }

    // --- Eraser (gomme destructive) ---

    /**
     * Démarre une session de gomme sur le layer donné.
     * Snapshot du _shapes array pour permettre l'undo.
     */
    beginErase(layer: LayerName | null): void {
        this._eraseSession = {
            before: this._shapes.slice(),
            layer,
        }
    }

    /**
     * Applique un coup de gomme circulaire (centre x,y, rayon r) sur le layer actif.
     * Stroke : découpé via eraseInCircle.
     * Autres shapes non-widget : si hitTest, rasterisées en Stroke puis découpées.
     * Widgets (AbstractWidgetShape) : intouchables.
     * Affiche un cercle pointillé sous le curseur sur l'overlay.
     */
    eraseAt(x: number, y: number, r: number): void {
        if (!this._eraseSession) return
        const layer = this._eraseSession.layer

        for (let i = this._shapes.length - 1; i >= 0; i--) {
            const shape = this._shapes[i]
            if (shape.layer !== layer) continue
            if (shape.hidden) continue
            if (shape instanceof AbstractWidgetShape) continue
            if (shape instanceof Group) continue

            if (shape instanceof Stroke) {
                const result = shape.eraseInCircle(x, y, r)
                if (result === null) continue
                this._shapes.splice(i, 1, ...result)
            } else if ((shape as AbstractShape).hitTest(x, y, r)) {
                // Conversion paramétrique → Stroke équivalent, puis découpe.
                const converted = this._rasterizeToStroke(shape as AbstractShape)
                if (!converted) {
                    this._shapes.splice(i, 1)
                    continue
                }
                const result = converted.eraseInCircle(x, y, r)
                if (result === null) {
                    // shape touchée mais aucun point dans le cercle (rare) : remplace par le stroke complet
                    this._shapes.splice(i, 1, converted)
                } else {
                    this._shapes.splice(i, 1, ...result)
                }
            }
        }

        this._markGeometryDirty()
        this.draw()
        this._drawEraseCursor(x, y, r)
    }

    /** Finalise la session de gomme. Push une entrée d'historique si quelque chose a changé. */
    endErase(): void {
        const session = this._eraseSession
        this._eraseSession = null
        this.overlay.clear()
        if (!session) return

        const changed = session.before.length !== this._shapes.length
            || session.before.some((s, i) => s !== this._shapes[i])

        if (!changed) return

        this._history.push({
            type: 'erase',
            before: session.before,
            after: this._shapes.slice(),
        })
        this._redoStack = []
        this._safeSave()
    }

    /**
     * Convertit une shape paramétrique en Stroke équivalent par rasterisation.
     * Hérite couleur/largeur/layer/lineStyle. Retourne null si la rasterisation
     * ne produit pas assez de points pour former un Stroke valide.
     */
    private _rasterizeToStroke(shape: AbstractShape): Stroke | null {
        const raw = shape.rasterize(2)
        if (raw.length < 2) return null
        // Simplification (Douglas-Peucker) : retire les points colinéaires
        // pour limiter la taille du JSON sans perte visuelle.
        const points = Stroke.simplify(raw, 0.5)
        return new Stroke(
            { tool: 'pen', bezier: false, points },
            {
                tool: 'pen',
                layer: shape.layer,
                color: shape.color,
                width: shape.width,
                hidden: false,
                lineStyle: shape.lineStyle,
                arrowStart: shape.arrowStart,
                arrowEnd: shape.arrowEnd,
                arrowStyle: shape.arrowStyle,
            }
        )
    }

    private _drawEraseCursor(x: number, y: number, r: number): void {
        const { x: tx, y: ty, scale } = this._viewTransform
        const ctx = this.overlay.ctx
        this.overlay.clear()
        ctx.save()
        ctx.translate(tx, ty)
        ctx.scale(scale, scale)
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)'
        ctx.lineWidth = 1 / scale
        ctx.setLineDash([4 / scale, 4 / scale])
        ctx.stroke()
        ctx.setLineDash([])
        ctx.restore()
    }

    /** Annule le dessin en cours sans finaliser ni sauvegarder. */
    cancelDraw(): void {
        if (!this._currentShape) return
        this._cancelTempFade()
        this._currentShape = null
        this._pendingPoint = null
        this._drawState = 'idle'
        this.overlay.clear()
        this._tempLayer.clear()
    }

    /** Finalise un widget après confirmation du dialog. */
    finalizeWidget(): void {
        if (!this._currentShape) return
        this._commitCurrentShape()
    }

    /** Hit-test sur le 1er point validé. */
    isOverFirstPoint(x: number, y: number): boolean {
        const shape = this._currentShape
        if (!shape || !isPointBased(shape)) return false
        const pts = shape.points
        if (pts.length === 0) return false
        const tol = Engine.HIT.POINT_TOLERANCE_PX / this._viewTransform.scale
        return Math.hypot(x - pts[0].x, y - pts[0].y) <= tol
    }

    /** Hit-test sur le dernier point validé. */
    isOverLastPoint(x: number, y: number): boolean {
        const shape = this._currentShape
        if (!shape || !isPointBased(shape)) return false
        const pts = shape.points
        if (pts.length === 0) return false
        const last = pts[pts.length - 1]
        const tol = Engine.HIT.POINT_TOLERANCE_PX / this._viewTransform.scale
        return Math.hypot(x - last.x, y - last.y) <= tol
    }

    private _maybeSnap(x: number, y: number, shape: Adaptable): SnapResolution {
        if (Engine.NO_SNAP_TOOLS.has(shape.tool)) return {x, y, snapResult: null}
        const snapResult = this.snapManager.snap(x, y, this._shapes, shape.layer)
        return {
            x: snapResult?.x ?? x,
            y: snapResult?.y ?? y,
            snapResult,
        }
    }

    /** Dessine la shape sur tempLayer + indicateurs (snap, points validés) sur overlay. */
    private _drawPointPreview(snapResult: SnapResult | null): void {
        const shape = this._currentShape
        if (!shape) return

        this.overlay.clear()
        this._tempLayer.clear()

        const {x: tx, y: ty, scale} = this._viewTransform

        const tCtx = this._tempLayer.ctx
        tCtx.save()
        tCtx.translate(tx, ty)
        tCtx.scale(scale, scale)
        shape.draw(tCtx)
        tCtx.restore()

        const oCtx = this.overlay.ctx
        oCtx.save()
        oCtx.translate(tx, ty)
        oCtx.scale(scale, scale)
        if (snapResult) this.snapRenderer.draw(snapResult)
        if (isPointBased(shape)) this._drawPointsOverlay(oCtx, shape, scale)
        oCtx.restore()
    }

    /** Dessine les points validés (cercles gris) + anneaux 1er/dernier point si fermable. */
    private _drawPointsOverlay(ctx: CanvasRenderingContext2D, shape: PointBasedShape, scale: number): void {
        const pts = shape.points
        if (pts.length === 0) return
        const r = 4 / scale
        ctx.fillStyle = Engine.COLORS.POINT_VALIDATED
        for (const p of pts) {
            ctx.beginPath()
            ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
            ctx.fill()
        }
        if (pts.length >= shape.minPoints) {
            ctx.lineWidth = 2 / scale
            ctx.beginPath()
            ctx.arc(pts[0].x, pts[0].y, r * 2, 0, Math.PI * 2)
            ctx.strokeStyle = Engine.COLORS.POINT_FIRST_RING
            ctx.stroke()
            if (pts.length > 1) {
                ctx.beginPath()
                ctx.arc(pts[pts.length - 1].x, pts[pts.length - 1].y, r * 2, 0, Math.PI * 2)
                ctx.strokeStyle = Engine.COLORS.POINT_LAST_RING
                ctx.stroke()
            }
        }
    }

    private _commitCurrentShape() {
        const shape = this._currentShape
        if (!shape) return
        this._currentShape = null
        this._pendingPoint = null
        this._drawState = 'idle'
        this.overlay.clear()
        this._tempLayer.clear()

        if ((shape as AbstractShape).isEmpty()) return

        if (shape.layer === null) {
            this._startTempFade(shape)
            return
        }

        this._shapes.push(shape)
        this._history.push({ type: 'add', shape })
        this._redoStack = []
        this._markGeometryDirty()

        const layer = this.getLayer(shape.layer)
        const ctx = layer.ctx
        if (shape.layer !== 'BACKGROUND') {
            const {x: tx, y: ty, scale} = this._viewTransform
            ctx.save()
            ctx.translate(tx, ty)
            ctx.scale(scale, scale)
            shape.draw(ctx)
            ctx.restore()
        } else {
            shape.draw(ctx)
        }

        try {
            this.saveLocal()
        } catch {
            this._shapes.pop()
            this._history.pop()
            this.draw()
        }
    }

    private _startTempFade(shape: Adaptable) {
        this._cancelTempFade()
        const {x: tx, y: ty, scale} = this._viewTransform
        const ctx = this._tempLayer.ctx
        ctx.save()
        ctx.translate(tx, ty)
        ctx.scale(scale, scale)
        shape.draw(ctx)
        ctx.restore()

        const startTime = performance.now()
        const animate = (now: number) => {
            const progress = Math.min((now - startTime) / Engine.TEMP_FADE_MS, 1)
            this._tempLayer.canvas.style.opacity = (1 - progress).toString()
            if (progress < 1) {
                this._tempFadeTimer = requestAnimationFrame(animate)
            } else {
                this._tempFadeTimer = null
                this._tempLayer.clear()
                this._tempLayer.canvas.style.opacity = '1'
            }
        }
        this._tempFadeTimer = requestAnimationFrame(animate)
    }

    private _cancelTempFade() {
        if (this._tempFadeTimer !== null) {
            cancelAnimationFrame(this._tempFadeTimer)
            this._tempFadeTimer = null
            this._tempLayer.clear()
            this._tempLayer.canvas.style.opacity = '1'
        }
    }

    private _buildDrawingContext(): IDrawingContext {
        const self = this
        return {
            get overlayCtx() {
                return self.overlay.ctx
            },
            snap: (x, y, layer) => self._snapManager.snap(x, y, self._shapes, layer),
            getLayer: (name) => self.getLayer(name),
            get viewTransform() {
                return self._viewTransform
            },
            drawSnapIndicator: (result) => {
                self.snapRenderer.draw(result)
            },
            get bezierEnabled() {
                return self.bezier
            },
        }
    }

    // --- Layer management ---
    getLayer(name: LayerName): Layer {
        return this._layers[name] ?? this._layers['MAIN']
    }

    setLayerVisibility(name: LayerName, visible: boolean) {
        const layer = this.getLayer(name)
        layer.visible = visible
        layer.canvas.style.display = visible ? 'block' : 'none'
    }

    setLayerOpacity(name: LayerName, opacity: number) {
        const layer = this.getLayer(name)
        layer.opacity = opacity
        layer.canvas.style.opacity = opacity.toString()
    }

    clearLayer(name: LayerName) {
        this.getLayer(name)?.clear()
    }

    clearAll() {
        for (const layer of Object.values(this._layers)) {
            if (layer.visible && !layer.locked
                && layer.name !== 'BACKGROUND'
                && layer.name !== 'REFERENCE'
                && layer.name !== 'OVERLAY') layer.clear()
        }
        this._tempLayer.clear()
    }

    get referenceBitmap(): ImageBitmap | null {
        return this._referenceBitmap
    }

    setReferenceBitmap(bitmap: ImageBitmap | null) {
        this._referenceBitmap = bitmap
        this._drawReference()
    }

    private _drawReference() {
        const layer = this._layers['REFERENCE']
        layer.clear()
        if (!this._referenceBitmap) return
        const {x: tx, y: ty, scale} = this._viewTransform
        const ctx = layer.ctx
        ctx.save()
        ctx.translate(tx, ty)
        ctx.scale(scale, scale)
        ctx.drawImage(this._referenceBitmap, 0, 0)
        ctx.strokeStyle = Engine.COLORS.REFERENCE_BORDER
        ctx.lineWidth = 1
        ctx.strokeRect(0, 0, this._referenceBitmap.width, this._referenceBitmap.height)
        ctx.restore()
    }

    /**
     * Dessine le cadre de page (guide A4) en coordonnées monde sur la couche REFERENCE.
     * Feuille blanche + ombre portée + bordure fine, sous les shapes. Suit le pan/zoom.
     */
    private _drawPageGuide() {
        const bounds = this.getPageBounds()
        if (!bounds) return
        const ctx = this._layers['REFERENCE'].ctx
        const {x: tx, y: ty, scale} = this._viewTransform
        const w = bounds.maxX - bounds.minX
        const h = bounds.maxY - bounds.minY

        ctx.save()
        ctx.translate(tx, ty)
        ctx.scale(scale, scale)
        // Feuille + ombre portée. shadowBlur/Offset ne subissent PAS la transform canvas
        // (toujours en pixels écran) : on les laisse constants pour une ombre stable au zoom.
        ctx.shadowColor = Engine.COLORS.PAGE_SHADOW
        ctx.shadowBlur = 12
        ctx.shadowOffsetY = 4
        ctx.fillStyle = 'white'
        ctx.fillRect(bounds.minX, bounds.minY, w, h)
        // Bordure (sans ombre)
        ctx.shadowColor = 'transparent'
        ctx.strokeStyle = Engine.COLORS.PAGE_BORDER
        ctx.lineWidth = 1 / scale
        ctx.strokeRect(bounds.minX, bounds.minY, w, h)
        ctx.restore()
    }

    // --- Drawing ---
    // excludeLayer: si fourni, les shapes appartenant à ce layer sont ignorées
    draw(excludeLayer?: LayerName) {
        this._drawReference()
        this._drawPageGuide()
        this.clearAll()
        const byLayer = new Map<LayerName, Adaptable[]>()
        for (const shape of this._shapes) {
            if (!shape.layer) continue
            if (excludeLayer && shape.layer === excludeLayer) continue
            if (shape.hidden) continue
            const arr = byLayer.get(shape.layer)
            if (arr) arr.push(shape)
            else byLayer.set(shape.layer, [shape])
        }
        const {x: tx, y: ty, scale} = this._viewTransform
        for (const [name, shapes] of byLayer) {
            const ctx = this.getLayer(name).ctx
            if (name !== 'BACKGROUND') {
                ctx.save()
                ctx.translate(tx, ty)
                ctx.scale(scale, scale)
            }
            for (const shape of shapes) shape.draw(ctx)
            if (name !== 'BACKGROUND') {
                ctx.restore()
            }
        }
        // Redessine la sélection si pas en cours de dessin
        if (!this._currentShape) this._drawSelectionOverlay()
    }

    resize() {
        for (const layer of [...Object.values(this._layers), this._tempLayer, this.overlay]) {
            layer.resize(this.container)
        }
        // A4: ctx overlay mis à jour après resize (défensif)
        this.snapRenderer.updateCtx(this.overlay.ctx)
        this.holdRenderer.updateCtx(this.overlay.ctx)
        // P3/P4: renderBackground ne call plus draw(), appelé explicitement ici
        this.renderBackground(this._background)
        this.draw()
    }

    // --- Background ---
    setBackground(state: BackgroundState) {
        this._applyBackground(state)
        this.draw()
        this._safeSave()
    }

    private _applyBackground(state: BackgroundState) {
        this._background = {
            mode: state.mode,
            grid: state.grid ?? this._background.grid,
            ruled: state.ruled ?? this._background.ruled,
            hex: state.hex ?? this._background.hex,
        }
        // Synchronise la taille du grid snap avec le fond (nécessaire aussi via loadFromJSONData)
        if (state.mode === 'grid' && state.grid?.size) {
            this._snapGridSize = state.grid.size
            this._snapManager.setGridSize(state.grid.size)
        }
        this.renderBackground(this._background)
    }

    private renderBackground(state: BackgroundState) {
        const layer = this.getLayer('OVERLAY')
        const ctx = layer.ctx
        const w = layer.canvas.width
        const h = layer.canvas.height
        ctx.clearRect(0, 0, w, h)

        switch (state.mode) {
            case 'grid':
                drawGrid(ctx, w, h, state.grid!)
                break
            case 'ruled':
                drawRuled(ctx, w, h, state.ruled!)
                break
            case 'hex':
                drawHex(ctx, w, h, state.hex!)
                break
        }
    }

    // --- LocalStorage ---
    getShapeById(id: string): Adaptable | undefined {
        return this._shapes.find(s => s.id === id)
    }

    updateShapeProps(id: string, patch: ShapePatch): void {
        const shape = this._shapes.find(s => s.id === id)
        if (!shape) return
        Object.assign(shape, patch)
        this.draw()
        this._drawSelectionOverlay()
        this._safeSave()
    }

    /**
     * Applique un patch à toutes les feuilles de la sélection (récursif dans les
     * groupes), annulable en une seule entrée d'historique. No-op si rien ne change.
     */
    updateSelectionProps(patch: ShapePatch): void {
        if (this._selection.size === 0) return
        const leaves = collectLeaves(this._shapes, this._selection)
        const keys = Object.keys(patch) as (keyof ShapePatch)[]
        const changes: { shape: Adaptable; before: Record<string, any>; after: Record<string, any> }[] = []
        for (const shape of leaves) {
            const before: Record<string, any> = {}
            const after: Record<string, any> = {}
            for (const k of keys) {
                const nv = (patch as any)[k]
                if ((shape as any)[k] !== nv) {
                    before[k] = (shape as any)[k]
                    after[k] = nv
                }
            }
            if (Object.keys(after).length > 0) {
                Object.assign(shape, after)
                changes.push({shape, before, after})
            }
        }
        if (changes.length === 0) return
        this._history.push({type: 'props', changes, ids: [...this._selection]})
        this._redoStack = []
        this.draw()
        this._drawSelectionOverlay()
        this._safeSave()
    }

    /** Applique une couleur à toute la sélection (via le chemin générique). Annulable. */
    setSelectionColor(color: string): void {
        this.updateSelectionProps({color})
    }

    /** Affiche/masque toutes les shapes de premier niveau sélectionnées. Non annulable (cf. toggleVisibility). */
    setSelectionHidden(hidden: boolean): void {
        if (this._selection.size === 0) return
        for (const id of this._selection) {
            const shape = this._shapes.find(s => s.id === id)
            if (shape) shape.hidden = hidden
        }
        this.draw()
        this._safeSave()
    }

    /** Feuilles dessinables de la sélection (récursif dans les groupes). */
    selectionLeaves(): Adaptable[] {
        return collectLeaves(this._shapes, this._selection)
    }

    resetState() {
        this._shapes = []
        this._history = []
        this._redoStack = []
        this._selection.clear()
        this._title = ''
        this._pageFormat = 'none'
        this._markGeometryDirty()
        this.overlay.clear()
        this.clearAll()
        this._applyBackground({mode: 'none'})
        this.setReferenceBitmap(null)
    }

    resetAll() {
        this.resetState()
        this._safeSave()
    }

    toJSONData(): PersistedState {
        return {
            title: this._title,
            background: {...this._background},
            pageFormat: this._pageFormat,
            shapes: this._shapes.map(s => s.toJSON()),
        }
    }

    saveLocal() {
        localStorage.setItem(this._storageKey, JSON.stringify(this.toJSONData()))
        this._onSaveCallback?.()
    }

    /** Tente de persister localStorage en avalant les exceptions (quota, mode privé, etc.). */
    private _safeSave(): void {
        try { this.saveLocal() } catch { /* ignore */ }
    }

    loadFromJSONData(parsed: unknown): void {
        // rétrocompatibilité : ancien format = tableau direct
        let shapesData: unknown[]
        let title = ''
        let background: BackgroundState | null = null
        let pageFormat: PageFormat = 'none'

        if (Array.isArray(parsed)) {
            shapesData = parsed
        } else if (isPersistedState(parsed)) {
            shapesData = parsed.shapes ?? []
            title = typeof parsed.title === 'string' ? parsed.title : ''
            if (parsed.background && isBackgroundState(parsed.background)) {
                background = parsed.background
            }
            if (isPageFormat(parsed.pageFormat)) pageFormat = parsed.pageFormat
        } else {
            console.warn('[PiNote] loadFromJSONData: format JSON invalide, état réinitialisé')
            this.resetState()
            return
        }

        this._title = title
        this._pageFormat = pageFormat
        if (background) this._applyBackground(background)

        let skipped = 0
        let droppedEraser = 0
        this._shapes = shapesData.map((s) => {
            // Anciens fichiers : les Stroke tool='eraser' ne sont plus persistés (gomme destructive).
            const opts = (s as { options?: { tool?: string } } | null)?.options
            if (opts?.tool === 'eraser') {
                droppedEraser++
                return null
            }
            const shape = ShapeFactory.fromJSON(s)
            if (!shape) skipped++
            return shape
        }).filter((s): s is Adaptable => s !== null)

        if (skipped > 0) {
            console.warn(`[PiNote] loadFromJSONData: ${skipped} forme(s) ignorée(s) (données invalides ou outil inconnu)`)
        }
        if (droppedEraser > 0) {
            console.info(`[PiNote] loadFromJSONData: ${droppedEraser} ancienne(s) gomme(s) ignorée(s) (format obsolète)`)
        }

        this._history = []
        this._redoStack = []
        this._selection.clear()
        this._markGeometryDirty()
        this.draw()
        this._safeSave()
    }

    loadLocal() {
        const raw = localStorage.getItem(this._storageKey)
        if (!raw) return

        let parsed: unknown
        try {
            parsed = JSON.parse(raw)
        } catch {
            console.warn('[PiNote] loadLocal: données localStorage invalides, ignorées')
            return
        }

        this.loadFromJSONData(parsed)
    }

    exportPNG(): string {
        const ref = this._layers.MAIN.canvas
        const offscreen = document.createElement('canvas')
        offscreen.width = ref.width
        offscreen.height = ref.height
        const ctx = offscreen.getContext('2d')!
        ctx.fillStyle = Engine.COLORS.EXPORT_BG
        ctx.fillRect(0, 0, offscreen.width, offscreen.height)
        // Composite des layers dans l'ordre d'affichage écran (z-index croissant) :
        // BACKGROUND (z1) → REFERENCE (z2) → OVERLAY (z3, fond grid/ruled) → MAIN (z4) → LAYER (z5)
        for (const name of ['BACKGROUND', 'REFERENCE', 'OVERLAY', 'MAIN', 'LAYER'] as LayerName[]) {
            if (this._layers[name].visible) ctx.drawImage(this._layers[name].canvas, 0, 0)
        }
        return offscreen.toDataURL('image/png')
    }

    exportA4(orientation: 'portrait' | 'landscape' | 'auto'): string {
        const mmToPx = (mm: number) => Math.round(mm / 25.4 * 150) // 150 DPI
        const margin = mmToPx(15)

        // Bounding box de toutes les shapes visibles
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
        for (const shape of this._shapes) {
            if (shape.hidden || !shape.layer) continue
            const b = shape.getBounds()
            if (!b) continue
            if (b.minX < minX) minX = b.minX
            if (b.minY < minY) minY = b.minY
            if (b.maxX > maxX) maxX = b.maxX
            if (b.maxY > maxY) maxY = b.maxY
        }
        if (!isFinite(minX)) return this.exportPNG() // fallback si vide

        const contentW = Math.max(maxX - minX, 1)
        const contentH = Math.max(maxY - minY, 1)

        const resolved = orientation === 'auto'
            ? (contentW > contentH ? 'landscape' : 'portrait')
            : orientation
        const isPortrait = resolved === 'portrait'
        const canvasW = mmToPx(isPortrait ? 210 : 297)
        const canvasH = mmToPx(isPortrait ? 297 : 210)

        const scale = Math.min(
            (canvasW - 2 * margin) / contentW,
            (canvasH - 2 * margin) / contentH
        )
        const drawW = contentW * scale
        const drawH = contentH * scale
        const tx = (canvasW - drawW) / 2 - minX * scale
        const ty = (canvasH - drawH) / 2 - minY * scale

        const offscreen = document.createElement('canvas')
        offscreen.width = canvasW
        offscreen.height = canvasH
        const ctx = offscreen.getContext('2d')!

        ctx.fillStyle = Engine.COLORS.EXPORT_BG
        ctx.fillRect(0, 0, canvasW, canvasH)

        // Fond décoratif sur toute la page A4
        if (this._background.mode !== 'none') {
            switch (this._background.mode) {
                case 'grid':
                    drawGrid(ctx, canvasW, canvasH, this._background.grid!)
                    break
                case 'ruled':
                    drawRuled(ctx, canvasW, canvasH, this._background.ruled!)
                    break
                case 'hex':
                    drawHex(ctx, canvasW, canvasH, this._background.hex!)
                    break
            }
        }

        // PDF de référence (sous les shapes), recadré comme les shapes
        ctx.save()
        ctx.translate(tx, ty)
        ctx.scale(scale, scale)
        if (this._referenceBitmap && this._layers.REFERENCE.visible) {
            ctx.drawImage(this._referenceBitmap, 0, 0)
        }
        // Shapes
        for (const layerName of ['BACKGROUND', 'MAIN', 'LAYER'] as LayerName[]) {
            if (!this._layers[layerName].visible) continue
            for (const shape of this._shapes) {
                if (!shape.hidden && shape.layer === layerName) shape.draw(ctx)
            }
        }
        ctx.restore()

        return offscreen.toDataURL('image/png')
    }

    // --- Undo / Redo ---
    get canUndo(): boolean {
        return this._history.length > 0
    }

    get canRedo(): boolean {
        return this._redoStack.length > 0
    }

    undo() {
        if (!this.canUndo) return
        const entry = this._history.pop()!
        if (entry.type === 'add') {
            const idx = this._shapes.indexOf(entry.shape)
            if (idx !== -1) this._shapes.splice(idx, 1)
            this._selection.delete(entry.shape.id)
        } else if (entry.type === 'bulk') {
            this._shapes = entry.before.slice()
            this._selection = new Set(entry.selBefore)   // restaure la sélection d'avant l'action
        } else if (entry.type === 'move') {
            for (const id of entry.ids) {
                const shape = this._shapes.find(s => s.id === id)
                if (shape) shape.translate(-entry.dx, -entry.dy)
            }
            this._selection = new Set(entry.ids)
        } else if (entry.type === 'scale') {
            const inv = 1 / entry.factor
            for (const id of entry.ids) {
                const shape = this._shapes.find(s => s.id === id)
                if (shape) shape.scale(inv, entry.pivot)
            }
            this._selection = new Set(entry.ids)
        } else if (entry.type === 'rotate') {
            for (const id of entry.ids) {
                const shape = this._shapes.find(s => s.id === id)
                if (shape) shape.rotate(-entry.angle, entry.pivot)
            }
            this._selection = new Set(entry.ids)
        } else if (entry.type === 'props') {
            for (const c of entry.changes) Object.assign(c.shape, c.before)
            this._selection = new Set(entry.ids)
        } else {
            this._shapes = entry.before.slice()
            // élague les ids sélectionnés qui ne font plus partie de _shapes
            for (const id of [...this._selection]) {
                if (!this._shapes.some(s => s.id === id)) this._selection.delete(id)
            }
        }
        this._selectionBoxKey = null   // force le recalcul AABB de l'OBB après undo (spec §5)
        this._redoStack.push(entry)
        this._markGeometryDirty()
        this.draw()
        this._safeSave()
    }

    redo() {
        if (!this.canRedo) return
        const entry = this._redoStack.pop()!
        if (entry.type === 'add') {
            this._shapes.push(entry.shape)
        } else if (entry.type === 'bulk') {
            this._shapes = entry.after.slice()
            this._selection = new Set(entry.selAfter)    // restaure la sélection d'après l'action
        } else if (entry.type === 'move') {
            for (const id of entry.ids) {
                const shape = this._shapes.find(s => s.id === id)
                if (shape) shape.translate(entry.dx, entry.dy)
            }
            this._selection = new Set(entry.ids)
        } else if (entry.type === 'scale') {
            for (const id of entry.ids) {
                const shape = this._shapes.find(s => s.id === id)
                if (shape) shape.scale(entry.factor, entry.pivot)
            }
            this._selection = new Set(entry.ids)
        } else if (entry.type === 'rotate') {
            for (const id of entry.ids) {
                const shape = this._shapes.find(s => s.id === id)
                if (shape) shape.rotate(entry.angle, entry.pivot)
            }
            this._selection = new Set(entry.ids)
        } else if (entry.type === 'props') {
            for (const c of entry.changes) Object.assign(c.shape, c.after)
            this._selection = new Set(entry.ids)
        } else {
            this._shapes = entry.after.slice()
        }
        this._selectionBoxKey = null   // force le recalcul AABB de l'OBB après redo (spec §5)
        this._history.push(entry)
        this._markGeometryDirty()
        this.draw()
        this._safeSave()
    }

    // --- Highlight & sélection ---

    /** Sélection unique (compat sidebar / panneau Propriétés). Remplace toute sélection. */
    highlightShape(id: string) {
        this._selection = new Set([id])
        this._drawSelectionOverlay()
    }

    clearHighlight() {
        this._selection.clear()
        this._selectionBox = null
        this._selectionBoxKey = null
        this.overlay.clear()
    }

    /** Remplace la sélection par l'ensemble `ids`. */
    selectMany(ids: string[]) {
        this._selection = new Set(ids)
        this._drawSelectionOverlay()
    }

    /** Ajoute ou retire `id` de la sélection (Shift+clic). */
    toggleSelection(id: string) {
        if (this._selection.has(id)) this._selection.delete(id)
        else this._selection.add(id)
        this._drawSelectionOverlay()
    }

    clearSelection() {
        this._selection.clear()
        this._selectionBox = null
        this._selectionBoxKey = null
        this.overlay.clear()
    }

    isSelected(id: string): boolean {
        return this._selection.has(id)
    }

    /** Bounding box de groupe (union des bounds des éléments sélectionnés), ou null si vide. */
    getSelectionBounds(): Bounds | null {
        return unionBounds(this._shapes, this._selection)
    }

    /** Retourne l'OBB courante, en la (re)calculant en AABB depuis la sélection si absente. */
    private _ensureSelectionBox(): SelectionBox | null {
        if (this._selectionBox) return this._selectionBox
        const b = this.getSelectionBounds()
        this._selectionBox = b ? boxFromBounds(b) : null
        return this._selectionBox
    }

    /** AABB englobante de l'OBB courante (pour la barre flottante / visibilité), ou null. */
    getSelectionBoxAABB(): Bounds | null {
        const box = this._ensureSelectionBox()
        return box ? boxAABB(box) : null
    }

    /** Démarre une session de déplacement (snapshot des ids + accumulateur de delta pour l'undo). */
    beginSelectionMove() {
        this._moveSession = {ids: [...this._selection], dx: 0, dy: 0}
    }

    /** Translate tous les éléments sélectionnés du même vecteur (accumulé dans la session si active). */
    translateSelection(dx: number, dy: number) {
        for (const id of this._selection) {
            const shape = this._shapes.find(s => s.id === id)
            if (shape) shape.translate(dx, dy)
        }
        if (this._selectionBox) this._selectionBox = translateBox(this._selectionBox, dx, dy)
        if (this._moveSession) {
            this._moveSession.dx += dx
            this._moveSession.dy += dy
        }
        this._markGeometryDirty()
        this.draw()
    }

    /** Termine la session de déplacement : pousse une entrée d'historique si déplacement réel. */
    endSelectionMove() {
        const session = this._moveSession
        this._moveSession = null
        if (!session) return
        if (Math.abs(session.dx) < 1e-6 && Math.abs(session.dy) < 1e-6) return
        this._history.push({type: 'move', ids: session.ids, dx: session.dx, dy: session.dy})
        this._redoStack = []
        this._safeSave()
    }

    /** Coin de poignée sous (x,y) en coords monde, ou null. Tolérance HANDLE_TOLERANCE_PX écran. */
    hitSelectionHandle(x: number, y: number): ResizeHandle | null {
        const box = this._ensureSelectionBox()
        if (!box) return null
        const pad = Engine.HIT.SELECTION_PAD_PX / this._viewTransform.scale
        const tol = Engine.HIT.HANDLE_TOLERANCE_PX / this._viewTransform.scale
        return hitBoxCorner(box, {x, y}, pad, tol)
    }

    /** Démarre une session de redimensionnement : capture le pivot fixe, le coin saisi et le facteur cumulé. */
    beginSelectionScale(handle: ResizeHandle, pivotMode: PivotMode) {
        const box = this._ensureSelectionBox()
        if (!box) return
        const pad = Engine.HIT.SELECTION_PAD_PX / this._viewTransform.scale
        const pivot = pivotMode === 'center' ? boxCenter(box) : oppositeCorner(box, handle, pad)
        const startCorner = boxCorners(box, pad)[handle]
        this._scaleSession = {ids: [...this._selection], pivot, startCorner, factor: 1}
    }

    /** Met la sélection à l'échelle pour que le coin saisi suive (x,y). Cumul multiplicatif autour du pivot fixe. */
    updateSelectionScale(x: number, y: number) {
        const s = this._scaleSession
        if (!s) return
        const target = scaleFactorFrom(s.pivot, s.startCorner, {x, y})
        const delta = target / s.factor
        if (Math.abs(delta - 1) < 1e-9) return
        for (const id of s.ids) {
            const shape = this._shapes.find(sh => sh.id === id)
            if (shape) shape.scale(delta, s.pivot)
        }
        if (this._selectionBox) this._selectionBox = scaleBox(this._selectionBox, delta, s.pivot)
        s.factor = target
        this._markGeometryDirty()
        this.draw()
    }

    /** Termine la session de redimensionnement : pousse une entrée d'historique si le facteur a changé. */
    endSelectionScale() {
        const s = this._scaleSession
        this._scaleSession = null
        if (!s) return
        if (Math.abs(s.factor - 1) < 1e-4) return
        this._history.push({type: 'scale', ids: s.ids, factor: s.factor, pivot: s.pivot})
        this._redoStack = []
        this._safeSave()
    }

    /** Démarre une session de rotation : pivot fixe + angle initial du coin saisi. */
    beginSelectionRotate(handle: ResizeHandle, pivotMode: PivotMode) {
        const box = this._ensureSelectionBox()
        if (!box) return
        const pad = Engine.HIT.SELECTION_PAD_PX / this._viewTransform.scale
        const pivot = pivotMode === 'center' ? boxCenter(box) : oppositeCorner(box, handle, pad)
        const corner = boxCorners(box, pad)[handle]
        const startAngle = Math.atan2(corner.y - pivot.y, corner.x - pivot.x)
        this._rotateSession = {ids: [...this._selection], pivot, startAngle, angle: 0, lastX: corner.x, lastY: corner.y}
    }

    /** Tourne la sélection pour que le coin saisi suive (x,y). Accrochage distance-gated. */
    updateSelectionRotate(x: number, y: number) {
        const s = this._rotateSession
        if (!s) return
        s.lastX = x; s.lastY = y
        const raw = Math.atan2(y - s.pivot.y, x - s.pivot.x) - s.startAngle
        const d = Math.hypot(x - s.pivot.x, y - s.pivot.y)
        const rSnap = Engine.HIT.ROTATE_SNAP_PX / this._viewTransform.scale
        const target = snapRotation(raw, d, rSnap)
        const delta = target - s.angle
        if (Math.abs(delta) < 1e-9) { this.draw(); return }
        for (const id of s.ids) {
            const shape = this._shapes.find(sh => sh.id === id)
            if (shape) shape.rotate(delta, s.pivot)
        }
        if (this._selectionBox) this._selectionBox = rotateBox(this._selectionBox, delta, s.pivot)
        s.angle = target
        this._markGeometryDirty()
        this.draw()
    }

    /** Termine la session de rotation : pousse une entrée d'historique si l'angle a changé. */
    endSelectionRotate() {
        const s = this._rotateSession
        this._rotateSession = null
        if (!s) return
        if (Math.abs(s.angle) < 1e-4) return
        this._history.push({type: 'rotate', ids: s.ids, angle: s.angle, pivot: s.pivot})
        this._redoStack = []
        this._safeSave()
    }

    /** Le point (coords monde) est-il dans la bbox de groupe (+ padding visible) ? */
    isOverSelection(x: number, y: number): boolean {
        const b = this.getSelectionBounds()
        if (!b) return false
        const pad = Engine.HIT.SELECTION_PAD_PX / this._viewTransform.scale
        return x >= b.minX - pad && x <= b.maxX + pad && y >= b.minY - pad && y <= b.maxY + pad
    }

    /** Supprime tous les éléments sélectionnés (annulable en une étape). */
    deleteSelection() {
        if (this._selection.size === 0) return
        const before = this._shapes.slice()
        const selBefore = [...this._selection]
        this._shapes = this._shapes.filter(s => !this._selection.has(s.id))
        this._selection.clear()
        this._history.push({type: 'bulk', before, after: this._shapes.slice(), selBefore, selAfter: []})
        this._redoStack = []
        this._markGeometryDirty()
        this.draw()
        this._safeSave()
    }

    /** Duplique tous les éléments sélectionnés (décalés de 15px), puis sélectionne les copies. Annulable. */
    /** Retire récursivement les ids d'un JSON de shape (groupe inclus) pour forcer la régénération à la duplication. */
    private _stripIds(json: any): void {
        if (!json) return
        if (json.options) delete json.options.id
        if (json.type === 'group' && Array.isArray(json.children)) {
            for (const child of json.children) this._stripIds(child)
        }
    }

    duplicateSelection() {
        if (this._selection.size === 0) return
        const before = this._shapes.slice()
        const selBefore = [...this._selection]
        const clones: Adaptable[] = []
        for (const id of this._selection) {
            const shape = this._shapes.find(s => s.id === id)
            if (!shape) continue
            // JSON.parse/stringify garantit une copie profonde (pas de références partagées)
            const json = JSON.parse(JSON.stringify(shape.toJSON()))
            this._stripIds(json)     // force de nouveaux ids (groupe + enfants récursivement)
            if (json.options) json.options.hidden = false
            const clone = ShapeFactory.fromJSON(json)
            if (!clone) continue
            clone.translate(15, 15)
            clones.push(clone)
        }
        if (clones.length === 0) return
        this._shapes.push(...clones)
        this._selection = new Set(clones.map(c => c.id))
        this._history.push({type: 'bulk', before, after: this._shapes.slice(), selBefore, selAfter: clones.map(c => c.id)})
        this._redoStack = []
        this._markGeometryDirty()
        this.draw()
        this._safeSave()
    }

    /** Vrai si au moins un élément sélectionné est un groupe. */
    selectionHasGroup(): boolean {
        return this._shapes.some(s => this._selection.has(s.id) && s instanceof Group)
    }

    /** Regroupe les éléments sélectionnés (≥ 2) en un `Group` ; le groupe devient la sélection. Annulable. */
    groupSelection() {
        if (this._selection.size < 2) return
        const selected = this._shapes.filter(s => this._selection.has(s.id))
        if (selected.length < 2) return
        const before = this._shapes.slice()
        const selBefore = [...this._selection]
        const insertIndex = this._shapes.findIndex(s => this._selection.has(s.id))
        this._shapes = this._shapes.filter(s => !this._selection.has(s.id))
        const group = new Group(selected, {id: ShapeFactory.generateGroupId(), layer: selected[0].layer})
        this._shapes.splice(insertIndex, 0, group)
        this._selection = new Set([group.id])
        this._history.push({type: 'bulk', before, after: this._shapes.slice(), selBefore, selAfter: [group.id]})
        this._redoStack = []
        this._markGeometryDirty()
        this.draw()
        this._safeSave()
    }

    /** Dégroupe les groupes sélectionnés : leurs enfants reprennent la place du groupe (z-order préservé). Annulable. */
    ungroupSelection() {
        const groups = this._shapes.filter(s => this._selection.has(s.id) && s instanceof Group) as Group[]
        if (groups.length === 0) return
        const before = this._shapes.slice()
        const selBefore = [...this._selection]
        const freed = new Set<string>()
        for (const group of groups) {
            const idx = this._shapes.indexOf(group)
            if (idx === -1) continue
            this._shapes.splice(idx, 1, ...group.children)
            for (const c of group.children) freed.add(c.id)
        }
        this._selection = freed
        this._history.push({type: 'bulk', before, after: this._shapes.slice(), selBefore, selAfter: [...freed]})
        this._redoStack = []
        this._markGeometryDirty()
        this.draw()
        this._safeSave()
    }

    /** Réapplique un ordre de premier niveau à `_shapes` à partir d'une liste d'ids (ordre de dessin). */
    private _applyOrder(orderedIds: string[]): boolean {
        const byId = new Map(this._shapes.map(s => [s.id, s]))
        const next = orderedIds.map(id => byId.get(id)).filter((s): s is Adaptable => s !== undefined)
        // Garde-fou : ne réapplique que si c'est une permutation complète (même cardinalité).
        if (next.length !== this._shapes.length) return false
        this._shapes = next
        return true
    }

    /** Réordonne la sélection (z-order) via un bouton. Annulable. */
    reorderSelection(op: ZOrderOp) {
        if (this._selection.size === 0) return
        const ids = this._shapes.map(s => s.id)
        const nextIds = reorder(ids, this._selection, op)
        if (nextIds.every((id, i) => id === ids[i])) return   // no-op
        const before = this._shapes.slice()
        const selBefore = [...this._selection]
        this._applyOrder(nextIds)
        this._history.push({type: 'bulk', before, after: this._shapes.slice(), selBefore, selAfter: selBefore})
        this._redoStack = []
        this._markGeometryDirty()
        this.draw()
        this._safeSave()
    }

    /** Applique un nouvel ordre de premier niveau (glisser dans le navigateur). `orderedIds` en ordre de dessin. Annulable. */
    reorderTopLevel(orderedIds: string[]) {
        const ids = this._shapes.map(s => s.id)
        if (orderedIds.length === ids.length && orderedIds.every((id, i) => id === ids[i])) return // no-op
        const before = this._shapes.slice()
        const selBefore = [...this._selection]
        if (!this._applyOrder(orderedIds)) return
        this._history.push({type: 'bulk', before, after: this._shapes.slice(), selBefore, selAfter: selBefore})
        this._redoStack = []
        this._markGeometryDirty()
        this.draw()
        this._safeSave()
    }

    /**
     * Sélectionne tous les éléments de premier niveau qui touchent `rect`.
     * `additive` (Shift) : fusionne avec la sélection courante au lieu de la remplacer.
     */
    selectInRect(rect: Bounds, additive: boolean) {
        const ids = pickShapesInRect(this._shapes, rect)
        if (additive) for (const id of ids) this._selection.add(id)
        else this._selection = new Set(ids)
        this._drawSelectionOverlay()
    }

    /**
     * Dessine le rectangle de marquee (coords monde) sur l'overlay, ou l'efface
     * et redessine la sélection si `rect` est null.
     */
    drawMarquee(rect: Bounds | null, additive = false) {
        this.overlay.clear()
        if (!rect) {
            this._drawSelectionOverlay()
            return
        }
        const {x: tx, y: ty, scale} = this._viewTransform
        const ctx = this.overlay.ctx
        ctx.save()
        ctx.translate(tx, ty)
        ctx.scale(scale, scale)
        // Aperçu live : ce qui serait sélectionné (+ la sélection existante en mode additif).
        const preview = new Set(pickShapesInRect(this._shapes, rect))
        if (additive) for (const id of this._selection) preview.add(id)
        this._outlineShapes(ctx, preview, scale)
        // Rectangle de marquee par-dessus.
        const w = rect.maxX - rect.minX
        const h = rect.maxY - rect.minY
        ctx.fillStyle = Engine.COLORS.MARQUEE_FILL
        ctx.fillRect(rect.minX, rect.minY, w, h)
        ctx.strokeStyle = Engine.COLORS.SELECTION
        ctx.lineWidth = 1 / scale
        ctx.setLineDash([4 / scale, 3 / scale])
        ctx.strokeRect(rect.minX, rect.minY, w, h)
        ctx.setLineDash([])
        ctx.restore()
    }

    private _drawSelectionOverlay() {
        this.overlay.clear()
        if (this._selection.size === 0) {
            this._selectionBox = null
            this._selectionBoxKey = null
            return
        }
        // Recalcul AABB uniquement si l'ensemble sélectionné a changé ET hors geste actif
        // (sinon la maintenance incrémentale et l'orientation post-rotation seraient écrasées).
        const key = [...this._selection].sort().join(',')
        const inSession = !!(this._scaleSession || this._rotateSession || this._moveSession)
        if (!inSession && key !== this._selectionBoxKey) {
            const b = this.getSelectionBounds()
            this._selectionBox = b ? boxFromBounds(b) : null
            this._selectionBoxKey = key
        }
        if (this._selection.size === 1) {
            this._drawSingleSelection([...this._selection][0])
            return
        }
        // Sélection multiple : contour par objet + bbox de groupe + poignée de déplacement.
        this._drawMultiSelection()
    }

    /** Rendu de la sélection multiple : contours par objet + boîte de groupe orientée + poignées. */
    private _drawMultiSelection() {
        const {x: tx, y: ty, scale} = this._viewTransform
        const ctx = this.overlay.ctx
        ctx.save()
        ctx.translate(tx, ty)
        ctx.scale(scale, scale)
        // Contours individuels (plus fins, pour montrer ce qui est inclus).
        this._outlineShapes(ctx, this._selection, scale)
        // Boîte de groupe orientée (OBB).
        const box = this._selectionBox
        if (box) {
            const pad = Engine.HIT.SELECTION_PAD_PX / scale
            ctx.strokeStyle = Engine.COLORS.SELECTION
            ctx.lineWidth = 1 / scale
            ctx.setLineDash([6 / scale, 4 / scale])
            this._strokeBoxPath(ctx, box, pad)
            ctx.setLineDash([])
            this._drawResizeHandles(ctx, box, scale)
        }
        if (this._rotateSession) this._drawRotationGuide(ctx, scale)
        ctx.restore()
    }

    /** Contour pointillé (bbox + padding) autour de chaque shape de `ids`. Le ctx doit déjà être transformé (pan/zoom). */
    private _outlineShapes(ctx: CanvasRenderingContext2D, ids: Iterable<string>, scale: number) {
        ctx.strokeStyle = Engine.COLORS.SELECTION
        ctx.lineWidth = 1.5 / scale
        ctx.setLineDash([5 / scale, 4 / scale])
        const pad = Engine.HIT.SELECTION_PAD_PX / scale
        for (const id of ids) {
            const shape = this._shapes.find(s => s.id === id) as AbstractShape | undefined
            const bounds = shape?.getBounds()
            if (!bounds) continue
            ctx.strokeRect(
                bounds.minX - pad, bounds.minY - pad,
                bounds.maxX - bounds.minX + pad * 2, bounds.maxY - bounds.minY + pad * 2
            )
        }
        ctx.setLineDash([])
    }

    /** Trace le contour (4 coins tournés) de l'OBB étendue de `pad`. ctx déjà transformé pan/zoom. */
    private _strokeBoxPath(ctx: CanvasRenderingContext2D, box: SelectionBox, pad: number) {
        const c = boxCorners(box, pad)
        ctx.beginPath()
        ctx.moveTo(c.tl.x, c.tl.y)
        ctx.lineTo(c.tr.x, c.tr.y)
        ctx.lineTo(c.br.x, c.br.y)
        ctx.lineTo(c.bl.x, c.bl.y)
        ctx.closePath()
        ctx.stroke()
    }

    /** Dessine 4 poignées carrées blanches aux coins (tournés) de l'OBB (ctx déjà transformé pan/zoom). */
    private _drawResizeHandles(ctx: CanvasRenderingContext2D, box: SelectionBox, scale: number) {
        const pad = Engine.HIT.SELECTION_PAD_PX / scale
        const r = Engine.HIT.HANDLE_RADIUS_PX / scale
        const corners = boxCorners(box, pad)
        ctx.setLineDash([])
        ctx.fillStyle = 'white'
        ctx.strokeStyle = Engine.COLORS.SELECTION
        ctx.lineWidth = 1.5 / scale
        for (const key of ['tl', 'tr', 'bl', 'br'] as ResizeHandle[]) {
            const c = corners[key]
            ctx.beginPath()
            ctx.rect(c.x - r, c.y - r, r * 2, r * 2)
            ctx.fill()
            ctx.stroke()
        }
    }

    /** Disque d'accrochage angulaire (rayon R_snap) + traits tous les 15° + lecture d'angle. ctx déjà transformé pan/zoom. */
    private _drawRotationGuide(ctx: CanvasRenderingContext2D, scale: number) {
        const s = this._rotateSession
        if (!s) return
        const r = Engine.HIT.ROTATE_SNAP_PX / scale
        const px = s.pivot.x, py = s.pivot.y

        ctx.save()
        ctx.setLineDash([])
        // Disque
        ctx.beginPath()
        ctx.arc(px, py, r, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(59, 130, 246, 0.10)'
        ctx.fill()
        ctx.strokeStyle = Engine.COLORS.SELECTION
        ctx.lineWidth = 1 / scale
        ctx.stroke()
        // Traits tous les 15° (accent aux multiples de 90°, demi-accent à 45°)
        for (let i = 0; i < 24; i++) {
            const a = i * Math.PI / 12
            const accent = (i % 6 === 0)
            const half = (i % 6 === 3)
            const inner = accent ? r * 0.68 : half ? r * 0.80 : r * 0.88
            ctx.beginPath()
            ctx.moveTo(px + Math.cos(a) * inner, py + Math.sin(a) * inner)
            ctx.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r)
            ctx.lineWidth = (accent ? 1.6 : 1) / scale
            ctx.stroke()
        }
        // Lecture d'angle près du curseur (sens trigonométrique : Y écran inversé)
        let deg = Math.round(-s.angle * 180 / Math.PI) % 360
        if (deg > 180) deg -= 360
        if (deg < -180) deg += 360
        ctx.fillStyle = Engine.COLORS.SELECTION
        ctx.font = `${14 / scale}px sans-serif`
        ctx.textAlign = 'left'
        ctx.textBaseline = 'bottom'
        ctx.fillText(`${deg}°`, s.lastX + 10 / scale, s.lastY - 10 / scale)
        ctx.restore()
    }

    /** Rendu de la sélection unique : boîte orientée seule (actions via la barre flottante). */
    private _drawSingleSelection(id: string) {
        const shape = this._shapes.find(s => s.id === id) as AbstractShape | undefined
        if (!shape) return
        const box = this._selectionBox
        if (!box) return
        const {x: tx, y: ty, scale} = this._viewTransform
        const ctx = this.overlay.ctx
        ctx.save()
        ctx.translate(tx, ty)
        ctx.scale(scale, scale)
        const pad = Engine.HIT.SELECTION_PAD_PX / scale
        ctx.strokeStyle = Engine.COLORS.SELECTION
        ctx.lineWidth = 1.5 / scale
        ctx.setLineDash([5 / scale, 4 / scale])
        this._strokeBoxPath(ctx, box, pad)
        ctx.setLineDash([])
        this._drawResizeHandles(ctx, box, scale)
        if (this._rotateSession) this._drawRotationGuide(ctx, scale)
        ctx.restore()
    }

    get selectedShapeId(): string | null {
        return this._selection.size === 1 ? [...this._selection][0] : null
    }

    get selectedIds(): string[] {
        return [...this._selection]
    }


    // --- Duplication ---
    duplicateShape(id: string): string | null {
        const shape = this._shapes.find(s => s.id === id)
        if (!shape) return null
        // JSON.parse/stringify garantit une copie profonde (pas de références partagées)
        const json = JSON.parse(JSON.stringify(shape.toJSON()))
        delete json.options.id   // force new ID
        json.options.hidden = false
        const clone = ShapeFactory.fromJSON(json)
        if (!clone) return null
        clone.translate(15, 15)
        this._shapes.push(clone)
        this._history.push({ type: 'add', shape: clone })
        this._redoStack = []
        this._markGeometryDirty()
        this._selection = new Set([clone.id])
        this.draw()
        this._safeSave()
        return clone.id
    }

    // Retourne l'id du shape sous (x,y), du plus récent au plus ancien
    findShapeAt(x: number, y: number): string | null {
        const tolerance = Engine.HIT.SHAPE_TOLERANCE_PX / this._viewTransform.scale
        for (let i = this._shapes.length - 1; i >= 0; i--) {
            const shape = this._shapes[i]
            if (shape.hidden) continue
            if (shape.hitTest(x, y, tolerance)) return shape.id
        }
        return null
    }

    // --- Visibilité ---
    toggleVisibility(id: string) {
        const shape = this._shapes.find(s => s.id === id)
        if (!shape) return
        shape.hidden = !shape.hidden
        this.draw()
        this._safeSave()
    }

    // --- Déplacement ---
    moveShape(id: string, dx: number, dy: number) {
        const shape = this._shapes.find(s => s.id === id)
        if (!shape) return
        shape.translate(dx, dy)
        this._markGeometryDirty()
        this.draw()
    }

    // --- Shape destruction ---
    /** Supprime une shape par id. Annulable via une entrée d'historique `bulk`. */
    destroyById(id: string) {
        const idx = this._shapes.findIndex(s => s.id === id)
        if (idx === -1) return
        const before = this._shapes.slice()
        const selBefore = [...this._selection]
        this._shapes.splice(idx, 1)
        this._selection.delete(id)
        this._history.push({type: 'bulk', before, after: this._shapes.slice(), selBefore, selAfter: [...this._selection]})
        this._redoStack = []
        this._markGeometryDirty()
        this.draw()
        try {
            this.saveLocal()
        } catch {
            // rollback : restaure l'état et retire l'entrée d'historique
            this._shapes = before
            this._selection = new Set(selBefore)
            this._history.pop()
            this._markGeometryDirty()
            this.draw()
        }
    }

    // --- Grid preview ---
    showGridPreview(duration = 1500) {
        if (this._currentShape) return  // pas pendant un dessin
        if (this._gridPreviewTimer) clearTimeout(this._gridPreviewTimer)
        this._renderGridPreview()
        this._gridPreviewTimer = setTimeout(() => {
            this._gridPreviewTimer = null
            this.overlay.clear()
            this._drawSelectionOverlay()
        }, duration)
    }

    private _renderGridPreview() {
        this.overlay.clear()
        const ctx = this.overlay.ctx
        const w = this.overlay.canvas.width
        const h = this.overlay.canvas.height
        const {x: tx, y: ty, scale} = this._viewTransform
        const size = this._snapGridSize * scale
        if (size <= 0) return
        const offsetX = ((tx % size) + size) % size
        const offsetY = ((ty % size) + size) % size

        ctx.save()
        ctx.strokeStyle = Engine.COLORS.GRID_PREVIEW
        ctx.globalAlpha = 0.35
        ctx.lineWidth = 1
        ctx.setLineDash([2, 4])

        for (let x = offsetX; x <= w + size; x += size) {
            ctx.beginPath()
            ctx.moveTo(x, 0)
            ctx.lineTo(x, h)
            ctx.stroke()
        }
        for (let y = offsetY; y <= h + size; y += size) {
            ctx.beginPath()
            ctx.moveTo(0, y)
            ctx.lineTo(w, y)
            ctx.stroke()
        }

        ctx.setLineDash([])
        ctx.restore()
    }

    async syncRemote(url: string): Promise<void> {
        const res = await fetch(url, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(this.toJSONData()),
        })
        if (!res.ok) throw new Error(`[PiNote] syncRemote: ${res.status} ${res.statusText}`)
    }

    // --- Hover snap ---

    private _getGeometry(): SnapGeometry {
        if (this._geometryDirty) {
            this._cachedGeometry = SnapWorkerClient.buildGeometry(this._shapes)
            this._geometryDirty = false
        }
        return this._cachedGeometry
    }

    private _markGeometryDirty() {
        this._geometryDirty = true
    }

    hoverSnap(x: number, y: number, tool: ToolType): void {
        if (Engine.HOVER_SNAP_EXCLUDED.has(tool)) return
        if (this._currentShape) return

        const geometry = this._getGeometry()
        const reqX = x, reqY = y
        this._snapWorkerClient.request(x, y, geometry, {
            snapRadius: this._snapManager.snapRadius,
            gridEnabled: this._snapGridEnabled,
            gridSize: this._snapGridSize,
            activeLayer: null,
        }, (result) => {
            if (this._currentShape) return
            this._lastHoverSnap = {reqX, reqY, result, ts: performance.now()}

            // Si le hold indicator est actif, son RAF possède l'overlay : on déclenche un redraw.
            if (this._holdState !== 'idle') {
                this._scheduleHoldFrame()
                return
            }

            this.overlay.clear()
            if (!result) return
            const {x: tx, y: ty, scale} = this._viewTransform
            const ctx = this.overlay.ctx
            ctx.save()
            ctx.translate(tx, ty)
            ctx.scale(scale, scale)
            this.snapRenderer.draw(result)
            ctx.restore()
        })
    }

    clearHoverSnap(): void {
        if (this._currentShape) return
        if (this._holdState !== 'idle') return
        this.overlay.clear()
        this._drawSelectionOverlay()
    }

    // --- Hold indicator (long-press tactile) ---

    /** Démarre l'indicateur d'anneau qui se remplit pendant durationMs. */
    startHoldIndicator(x: number, y: number, durationMs: number): void {
        this._holdState = 'pending'
        this._holdAnchor = {x, y}
        this._holdStartTime = performance.now()
        this._holdDuration = durationMs
        this._lastHoverSnap = null
        if (this._holdRafId !== null) {
            cancelAnimationFrame(this._holdRafId)
            this._holdRafId = null
        }
        this._scheduleHoldFrame()
    }

    /** Met à jour la position de l'ancre (utilisé pendant la phase 'adjusting'). */
    updateHoldIndicator(x: number, y: number): void {
        if (this._holdState === 'idle') return
        this._holdAnchor = {x, y}
        if (this._holdState === 'adjusting') this._scheduleHoldFrame()
    }

    /** Bascule en phase 'adjusting' : anneau plein, suit le doigt. */
    completeHoldIndicator(): void {
        if (this._holdState === 'idle') return
        this._holdState = 'adjusting'
        this._scheduleHoldFrame()
    }

    /** Arrête l'indicateur, libère l'overlay. Conserve le cache snap pour resolveSnap. */
    clearHoldIndicator(): void {
        if (this._holdState === 'idle') return
        this._holdState = 'idle'
        if (this._holdRafId !== null) {
            cancelAnimationFrame(this._holdRafId)
            this._holdRafId = null
        }
        this.overlay.clear()
        // Si le dernier snap est encore frais, le redessine pour ne pas faire « clignoter »
        // l'indicateur entre la fin du hold et le prochain pointermove.
        const cached = this._lastHoverSnap
        if (cached?.result && performance.now() - cached.ts <= Engine.SNAP_FRESHNESS_MS) {
            const {x: tx, y: ty, scale} = this._viewTransform
            const ctx = this.overlay.ctx
            ctx.save()
            ctx.translate(tx, ty)
            ctx.scale(scale, scale)
            this.snapRenderer.draw(cached.result)
            ctx.restore()
        } else {
            this._drawSelectionOverlay()
        }
    }

    /** Retourne la position snappée si le dernier résultat hover correspond aux coords demandées. */
    resolveSnap(x: number, y: number, tool: ToolType): { x: number; y: number } | null {
        if (Engine.HOVER_SNAP_EXCLUDED.has(tool)) return null
        const cached = this._lastHoverSnap
        if (!cached || !cached.result) return null
        if (performance.now() - cached.ts > Engine.SNAP_FRESHNESS_MS) return null
        if (Math.abs(cached.reqX - x) < 0.5 && Math.abs(cached.reqY - y) < 0.5) {
            return {x: cached.result.x, y: cached.result.y}
        }
        return null
    }

    /** Programme un (unique) frame de redraw du hold indicator. Idempotent. */
    private _scheduleHoldFrame(): void {
        if (this._holdState === 'idle') return
        if (this._holdRafId !== null) return
        this._holdRafId = requestAnimationFrame((now) => this._renderHoldFrame(now))
    }

    private _renderHoldFrame(now: number): void {
        this._holdRafId = null
        if (this._holdState === 'idle') return

        this.overlay.clear()
        const view = this._viewTransform
        const ctx = this.overlay.ctx

        // En mode 'adjusting', dessine d'abord le snap (sous l'anneau)
        if (this._holdState === 'adjusting' && this._lastHoverSnap?.result) {
            ctx.save()
            ctx.translate(view.x, view.y)
            ctx.scale(view.scale, view.scale)
            this.snapRenderer.draw(this._lastHoverSnap.result)
            ctx.restore()
        }

        const progress = this._holdState === 'adjusting'
            ? 1
            : Math.min(1, (now - this._holdStartTime) / this._holdDuration)

        this.holdRenderer.draw({
            phase: this._holdState,
            anchor: this._holdAnchor,
            progress,
        }, view)

        // En 'pending', l'arc se remplit en continu → ré-arme un RAF.
        // En 'adjusting', le rendu ne change qu'à updateHoldIndicator ou nouveau snap → on s'arrête.
        if (this._holdState === 'pending') {
            this._holdRafId = requestAnimationFrame((t) => this._renderHoldFrame(t))
        }
    }

    destroy() {
        if (this._gridPreviewTimer) clearTimeout(this._gridPreviewTimer)
        if (this._holdRafId !== null) cancelAnimationFrame(this._holdRafId)
        this._cancelTempFade()
        this._resizeObserver.disconnect()
        this._snapWorkerClient.destroy()
    }
}
