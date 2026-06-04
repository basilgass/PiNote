import { AbstractWidgetShape } from './AbstractWidgetShape'
import type { ShapeOptions } from './Adaptable'
import type { Bounds, CircleGeom, Point, Segment, SnapCandidate } from './GeometryTypes'
import { rotatePoint, rotatedRectAABB } from '../core/selection-rotate'
import { parseContent } from '../math/parse-content'
import { renderParagraphs, wrapLines, drawLines, computeTotalHeight } from '../math/text-layout'
import type { RenderedLine } from '../math/types'

export interface TextConfig {
    x: number
    y: number
    source: string
    fontSize: number
    fontFamily: string
    maxWidth: number
    angle?: number
}

export class TextShape extends AbstractWidgetShape {
    public x: number
    public y: number
    public source: string
    public fontSize: number
    public fontFamily: string
    public maxWidth: number
    public angle: number

    /** Callback déclenché quand le rendu async est terminé (injecté par Engine/NoteCanvas). */
    static redrawCallback: (() => void) | null = null

    private _renderedLines: RenderedLine[] | null = null
    private _renderKey = ''
    private _totalHeight = 0

    constructor(config: TextConfig, options: Partial<ShapeOptions> = {}) {
        super(options)
        this.x          = config.x
        this.y          = config.y
        this.source     = config.source
        this.fontSize   = config.fontSize
        this.fontFamily = config.fontFamily
        this.maxWidth   = config.maxWidth
        this.angle      = config.angle ?? 0

        // Si la config est non triviale (fromJSON), reconstruit _points
        if (this.maxWidth > 0.01) {
            this._points = [
                { x: this.x, y: this.y },
                { x: this.x + this.maxWidth, y: this.y + (this.fontSize * 1.5) },
            ]
        }
    }

    protected _syncFromPoints(): void {
        const pts = this._points
        if (pts.length < 1) return
        this.x = pts[0].x
        this.y = pts[0].y
        if (pts.length >= 2) {
            this.maxWidth = Math.max(10, Math.abs(pts[1].x - pts[0].x))
        } else {
            this.maxWidth = 0
        }
    }

    override scale(factor: number, pivot: Point): void {
        // Agit sur les champs canoniques (pas de _syncFromPoints, qui supposerait la box
        // alignée aux axes et corromprait maxWidth dès que l'objet est tourné).
        this.x = pivot.x + (this.x - pivot.x) * factor
        this.y = pivot.y + (this.y - pivot.y) * factor
        this.maxWidth *= factor
        this.fontSize *= factor
        this.width *= factor
        this.scheduleRender()
    }

    override rotate(angle: number, pivot: Point): void {
        const c = rotatePoint({x: this.x, y: this.y}, angle, pivot)
        this.x = c.x; this.y = c.y
        this.angle += angle
    }

    private _currentRenderKey(): string {
        return `${this.source}|${this.fontSize}|${this.fontFamily}|${this.maxWidth}`
    }

    /** Déclenche le rendu async et rappelle redrawCallback quand c'est prêt. */
    scheduleRender(): void {
        const key = this._currentRenderKey()
        if (key === this._renderKey) return
        this._renderKey    = key
        this._renderedLines = null

        if (!this.source.trim()) return

        const paragraphs = parseContent(this.source)
        renderParagraphs(paragraphs, this.fontSize, this.fontFamily, this.color).then((lines) => {
            const wrapped = wrapLines(lines, this.maxWidth)
            // Vérifier que la requête est toujours valide (source n'a pas changé entre temps)
            if (key !== this._currentRenderKey()) return
            this._renderedLines = wrapped
            this._totalHeight   = computeTotalHeight(wrapped)
            TextShape.redrawCallback?.()
        })
    }

    draw(ctx: CanvasRenderingContext2D): void {
        ctx.save()
        ctx.translate(this.x, this.y)
        ctx.rotate(this.angle)
        ctx.translate(-this.x, -this.y)
        this._drawContent(ctx)
        ctx.restore()
    }

    private _drawContent(ctx: CanvasRenderingContext2D): void {
        if (!this.source.trim()) {
            this._drawPlaceholder(ctx)
            return
        }

        if (this._currentRenderKey() !== this._renderKey || !this._renderedLines) {
            this.scheduleRender()
            this._drawPlaceholder(ctx)
            return
        }

        drawLines(ctx, this._renderedLines, this.x, this.y, this.fontSize, this.fontFamily, this.color, this.maxWidth)
    }

    private _drawPlaceholder(ctx: CanvasRenderingContext2D): void {
        ctx.save()
        ctx.strokeStyle = this.color
        ctx.lineWidth   = 1
        ctx.setLineDash([4, 4])
        const h = this._totalHeight || this.fontSize * 1.5
        ctx.strokeRect(this.x, this.y, this.maxWidth || 120, h)
        ctx.setLineDash([])
        ctx.restore()
    }

    hitTest(x: number, y: number, _tolerance: number): boolean {
        const loc = rotatePoint({x, y}, -this.angle, {x: this.x, y: this.y})
        const h = this._totalHeight || this.fontSize * 1.5
        const w = this.maxWidth || 120
        return loc.x >= this.x && loc.x <= this.x + w && loc.y >= this.y && loc.y <= this.y + h
    }

    translate(dx: number, dy: number): void {
        this.x += dx
        this.y += dy
        for (const p of this._points) { p.x += dx; p.y += dy }
    }

    isEmpty(): boolean {
        return this.source.trim() === ''
    }

    getBounds(): Bounds {
        const h = this._totalHeight || this.fontSize * 1.5
        const w = this.maxWidth || 120
        return rotatedRectAABB(this.x, this.y, w, h, this.angle)
    }

    getSnapPoints(): SnapCandidate[] {
        const h = this._totalHeight || this.fontSize * 1.5
        const w = this.maxWidth || 120
        const pivot = {x: this.x, y: this.y}
        const raw: Array<[number, number, 'endpoint' | 'midpoint']> = [
            [this.x,         this.y,         'endpoint'],
            [this.x + w,     this.y,         'endpoint'],
            [this.x,         this.y + h,     'endpoint'],
            [this.x + w,     this.y + h,     'endpoint'],
            [this.x + w / 2, this.y + h / 2, 'midpoint'],
        ]
        return raw.map(([px, py, type]) => {
            const r = rotatePoint({x: px, y: py}, this.angle, pivot)
            return {x: r.x, y: r.y, type, shapeId: this.id, layer: this.layer}
        })
    }

    getSegments(): Segment[] { return [] }
    getCircles(): CircleGeom[] { return [] }

    toJSON(): any {
        return {
            config: {
                x:          this.x,
                y:          this.y,
                source:     this.source,
                fontSize:   this.fontSize,
                fontFamily: this.fontFamily,
                maxWidth:   this.maxWidth,
                angle:      this.angle,
            },
            options: super.toJSON(),
        }
    }

    hasSufficientSize(): boolean {
        return this.maxWidth >= 20
    }

    getDialogProps(): Record<string, unknown> {
        return {
            initialSource: this.source,
            maxWidth:      this.maxWidth,
            fontSize:      this.fontSize,
            color:         this.color,
        }
    }

    applyConfig(config: unknown): void {
        const { source } = config as { source: string }
        this.source = source
        this.scheduleRender()
    }

    static fromData(config: TextConfig, options: Partial<ShapeOptions>): TextShape {
        const shape = new TextShape(config, options)
        shape.scheduleRender()
        return shape
    }
}
