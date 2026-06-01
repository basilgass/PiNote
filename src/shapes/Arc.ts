import {AbstractShape} from "./AbstractShape"
import {AbstractPointShape} from "./AbstractPointShape"
import {Bounds, CircleGeom, Point, Segment, SnapCandidate} from "./GeometryTypes"
import {ShapeOptions} from "./Adaptable"
import {pointInRect, segmentIntersectsRect} from "./rect-intersect"
import type {StrokePoint} from "../types"

interface Pt { x: number; y: number }

export interface ArcConfig {
    cx: number
    cy: number
    radius: number
    startAngle: number
    endAngle: number
    sector: boolean
}

export class Arc extends AbstractPointShape {
    public cx: number = 0
    public cy: number = 0
    public radius: number = 0
    public startAngle: number = 0
    public endAngle: number = 0
    public sector: boolean

    /** Phase 1 du dessin (centre + p1) : segment pointillé centre → p1. */
    private _segEnd: Point | null = null

    readonly minPoints = 3
    readonly maxPoints = 3
    override readonly canBeFilled = true
    override readonly canHaveArrows = true

    constructor(config: ArcConfig, options: Partial<ShapeOptions> = {}) {
        super(options)
        this.cx = config.cx
        this.cy = config.cy
        this.radius = config.radius
        this.startAngle = config.startAngle
        this.endAngle = config.endAngle
        this.sector = config.sector ?? false

        if (this.radius > 0.01) {
            this._points = [
                { x: this.cx, y: this.cy },
                { x: this.cx + this.radius * Math.cos(this.startAngle), y: this.cy + this.radius * Math.sin(this.startAngle) },
                { x: this.cx + this.radius * Math.cos(this.endAngle), y: this.cy + this.radius * Math.sin(this.endAngle) },
            ]
        }
    }

    protected _syncFromPoints(): void {
        const pts = this._points
        this._segEnd = null

        if (pts.length === 0) {
            this.radius = 0
            return
        }
        this.cx = pts[0].x
        this.cy = pts[0].y

        if (pts.length === 1) {
            this.radius = 0
        } else if (pts.length === 2) {
            this.radius = 0
            this.startAngle = Math.atan2(pts[1].y - this.cy, pts[1].x - this.cx)
            this._segEnd = { x: pts[1].x, y: pts[1].y }
        } else {
            this.startAngle = Math.atan2(pts[1].y - this.cy, pts[1].x - this.cx)
            this.endAngle = Math.atan2(pts[2].y - this.cy, pts[2].x - this.cx)
            this.radius = Math.hypot(pts[2].x - this.cx, pts[2].y - this.cy)
        }
    }

    // Sweep angle going counterclockwise from startAngle to endAngle (0 to 2π)
    private _sweep(): number {
        return ((this.startAngle - this.endAngle) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)
    }

    private _inArcRange(angle: number): boolean {
        const sweep = this._sweep()
        if (sweep < 1e-6) return false
        const d = ((this.startAngle - angle) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)
        return d <= sweep
    }

    draw(ctx: CanvasRenderingContext2D) {
        const scale = Math.abs(ctx.getTransform().a) || 1

        ctx.save()
        ctx.strokeStyle = this.color
        ctx.lineWidth = this.width
        ctx.lineCap = 'round'

        // Phase 1 : segment pointillé centre → p1
        if (this._segEnd !== null) {
            const dash = Math.max(this.width * 2, 5) / scale
            ctx.setLineDash([dash, dash])
            ctx.beginPath()
            ctx.moveTo(this.cx, this.cy)
            ctx.lineTo(this._segEnd.x, this._segEnd.y)
            ctx.stroke()
            ctx.setLineDash([])
            ctx.restore()
            return
        }

        if (this.radius < 0.5) { ctx.restore(); return }

        const isPreview = this._isPreview
        const arrowSize = Math.max(this.width * 5, 14)
        const angleDelta = this.radius > 0 ? arrowSize * 0.8 / this.radius : 0

        const effStart = (!isPreview && this.arrowStart) ? this.startAngle - angleDelta : this.startAngle
        const effEnd   = (!isPreview && this.arrowEnd)   ? this.endAngle   + angleDelta : this.endAngle

        const startPtX = this.cx + this.radius * Math.cos(this.startAngle)
        const startPtY = this.cy + this.radius * Math.sin(this.startAngle)
        const endPtX = this.cx + this.radius * Math.cos(this.endAngle)
        const endPtY = this.cy + this.radius * Math.sin(this.endAngle)

        if (isPreview) {
            const dash = Math.max(this.width * 2, 5) / scale
            ctx.setLineDash([dash, dash])
        } else {
            AbstractShape.applyLineStyle(ctx, this.lineStyle, this.width, scale)
        }

        if (this.fill && !isPreview) {
            ctx.beginPath()
            ctx.moveTo(this.cx, this.cy)
            ctx.arc(this.cx, this.cy, this.radius, this.startAngle, this.endAngle, true)
            ctx.closePath()
            ctx.globalAlpha = this.fillOpacity
            ctx.fillStyle = this.color
            ctx.fill()
            ctx.globalAlpha = 1
        }

        ctx.beginPath()
        ctx.arc(this.cx, this.cy, this.radius, effStart, effEnd, true)
        ctx.stroke()

        if (this.sector) {
            ctx.beginPath()
            ctx.moveTo(this.cx, this.cy)
            ctx.lineTo(startPtX, startPtY)
            ctx.moveTo(this.cx, this.cy)
            ctx.lineTo(endPtX, endPtY)
            ctx.stroke()
        }

        ctx.setLineDash([])

        if (!isPreview) {
            if (this.arrowEnd)
                AbstractShape.drawArrowHead(ctx, endPtX, endPtY,
                    this.endAngle - Math.PI / 2, arrowSize, this.arrowStyle, this.color, this.width)
            if (this.arrowStart)
                AbstractShape.drawArrowHead(ctx, startPtX, startPtY,
                    this.startAngle + Math.PI / 2, arrowSize, this.arrowStyle, this.color, this.width)

            const dotRadius = Math.max(2, this.width * 1.5) / scale
            ctx.beginPath()
            ctx.arc(this.cx, this.cy, dotRadius, 0, Math.PI * 2)
            ctx.fillStyle = this.color
            ctx.fill()
        }

        ctx.restore()
    }

    hitTest(x: number, y: number, tolerance: number): boolean {
        const dist = Math.hypot(x - this.cx, y - this.cy)
        const tol = this.width / 2 + tolerance
        const angle = Math.atan2(y - this.cy, x - this.cx)

        if (Math.abs(dist - this.radius) <= tol && this._inArcRange(angle)) return true

        if (this.sector) {
            const startPtX = this.cx + this.radius * Math.cos(this.startAngle)
            const startPtY = this.cy + this.radius * Math.sin(this.startAngle)
            const endPtX = this.cx + this.radius * Math.cos(this.endAngle)
            const endPtY = this.cy + this.radius * Math.sin(this.endAngle)
            if (AbstractShape.distToSegment(x, y, this.cx, this.cy, startPtX, startPtY) <= tol) return true
            if (AbstractShape.distToSegment(x, y, this.cx, this.cy, endPtX, endPtY) <= tol) return true
        }

        if (this.fill && dist <= this.radius && this._inArcRange(angle)) return true

        return false
    }

    translate(dx: number, dy: number) {
        this.cx += dx
        this.cy += dy
        for (const p of this._points) { p.x += dx; p.y += dy }
    }

    isEmpty(): boolean {
        if (this._points.length < this.minPoints) return true
        return this.radius < 1
    }

    toJSON() {
        return {
            config: {
                cx: this.cx,
                cy: this.cy,
                radius: this.radius,
                startAngle: this.startAngle,
                endAngle: this.endAngle,
                sector: this.sector,
            },
            options: super.toJSON()
        }
    }

    getSnapPoints(): SnapCandidate[] {
        const sweep = this._sweep()
        const midAngle = this.startAngle - sweep / 2
        return [
            { x: this.cx, y: this.cy, type: 'endpoint', shapeId: this.id, layer: this.layer },
            { x: this.cx + this.radius * Math.cos(this.startAngle), y: this.cy + this.radius * Math.sin(this.startAngle), type: 'endpoint', shapeId: this.id, layer: this.layer },
            { x: this.cx + this.radius * Math.cos(this.endAngle), y: this.cy + this.radius * Math.sin(this.endAngle), type: 'endpoint', shapeId: this.id, layer: this.layer },
            { x: this.cx + this.radius * Math.cos(midAngle), y: this.cy + this.radius * Math.sin(midAngle), type: 'midpoint', shapeId: this.id, layer: this.layer },
        ]
    }

    getSegments(): Segment[] {
        return []
    }

    getCircles(): CircleGeom[] {
        return [{ center: { x: this.cx, y: this.cy }, radius: this.radius, layer: this.layer }]
    }

    getBounds(): Bounds {
        if (this.radius < 0.5) return { minX: this.cx, minY: this.cy, maxX: this.cx, maxY: this.cy }

        const pts: Pt[] = [
            { x: this.cx + this.radius * Math.cos(this.startAngle), y: this.cy + this.radius * Math.sin(this.startAngle) },
            { x: this.cx + this.radius * Math.cos(this.endAngle), y: this.cy + this.radius * Math.sin(this.endAngle) },
        ]

        for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2, Math.PI * 3 / 2]) {
            if (this._inArcRange(a)) {
                pts.push({ x: this.cx + this.radius * Math.cos(a), y: this.cy + this.radius * Math.sin(a) })
            }
        }

        if (this.sector) pts.push({ x: this.cx, y: this.cy })

        return {
            minX: Math.min(...pts.map(p => p.x)),
            minY: Math.min(...pts.map(p => p.y)),
            maxX: Math.max(...pts.map(p => p.x)),
            maxY: Math.max(...pts.map(p => p.y)),
        }
    }

    override intersectsRect(rect: Bounds): boolean {
        const pts = this.rasterize(4)
        if (pts.length === 0) return false
        if (pts.length === 1) return pointInRect(pts[0].x, pts[0].y, rect)
        for (let i = 0; i < pts.length - 1; i++) {
            if (segmentIntersectsRect(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, rect)) return true
        }
        return false
    }

    override rasterize(step = 2): StrokePoint[] {
        if (this.radius < 0.5) return []
        const sweep = this._sweep()
        if (sweep < 1e-6) return []
        const arcLen = sweep * this.radius
        const n = Math.max(8, Math.ceil(arcLen / step))
        const pts: StrokePoint[] = []

        if (this.sector) {
            // radius from center to start point
            const sxEnd = this.cx + this.radius * Math.cos(this.startAngle)
            const syEnd = this.cy + this.radius * Math.sin(this.startAngle)
            const radSteps = Math.max(1, Math.ceil(this.radius / step))
            for (let i = 0; i <= radSteps; i++) {
                const t = i / radSteps
                pts.push({x: this.cx + t * (sxEnd - this.cx), y: this.cy + t * (syEnd - this.cy), t: 0, pressure: 0})
            }
        }

        for (let i = 0; i <= n; i++) {
            const a = this.startAngle - sweep * (i / n)
            pts.push({
                x: this.cx + this.radius * Math.cos(a),
                y: this.cy + this.radius * Math.sin(a),
                t: 0,
                pressure: 0,
            })
        }

        if (this.sector) {
            const exEnd = this.cx + this.radius * Math.cos(this.endAngle)
            const eyEnd = this.cy + this.radius * Math.sin(this.endAngle)
            const radSteps = Math.max(1, Math.ceil(this.radius / step))
            for (let i = 1; i <= radSteps; i++) {
                const t = i / radSteps
                pts.push({x: exEnd + t * (this.cx - exEnd), y: eyEnd + t * (this.cy - eyEnd), t: 0, pressure: 0})
            }
        }

        return pts
    }
}
