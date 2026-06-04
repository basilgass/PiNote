import {Adaptable} from "./Adaptable"
import {Bounds, CircleGeom, Point, Segment, SnapCandidate} from "./GeometryTypes"
import {LayerName, ToolType} from "../types"

export interface GroupOptions {
    id: string
    layer?: LayerName | null
    hidden?: boolean
    createdAt?: number
}

/**
 * Conteneur Composite : possède ses enfants et propage le contrat `Adaptable`.
 * L'Engine, le snap, le rendu et la sérialisation le manipulent comme une shape.
 * Sélection de premier niveau : on sélectionne le groupe entier, pas un enfant isolé.
 */
export class Group implements Adaptable {
    id: string
    tool: ToolType = 'select'        // synthétique : un groupe n'est pas créé via un outil
    layer: LayerName | null
    color = '#000000'                // non utilisé pour le rendu (les enfants se dessinent)
    hidden: boolean
    createdAt: number
    readonly canHaveArrows = false
    readonly canBeFilled = false
    children: Adaptable[]

    constructor(children: Adaptable[], options: GroupOptions) {
        this.children = children
        this.id = options.id
        this.layer = options.layer ?? (children[0]?.layer ?? 'MAIN')
        this.hidden = options.hidden ?? false
        this.createdAt = options.createdAt ?? Date.now()
    }

    draw(ctx: CanvasRenderingContext2D): void {
        for (const c of this.children) if (!c.hidden) c.draw(ctx)
    }

    translate(dx: number, dy: number): void {
        for (const c of this.children) c.translate(dx, dy)
    }

    scale(factor: number, pivot: Point): void {
        for (const c of this.children) c.scale(factor, pivot)
    }

    rotate(angle: number, pivot: Point): void {
        for (const c of this.children) c.rotate(angle, pivot)
    }

    getBounds(): Bounds | null {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
        for (const c of this.children) {
            const b = c.getBounds()
            if (!b) continue
            if (b.minX < minX) minX = b.minX
            if (b.minY < minY) minY = b.minY
            if (b.maxX > maxX) maxX = b.maxX
            if (b.maxY > maxY) maxY = b.maxY
        }
        if (!isFinite(minX)) return null
        return {minX, minY, maxX, maxY}
    }

    hitTest(x: number, y: number, tolerance: number): boolean {
        return this.children.some(c => c.hitTest(x, y, tolerance))
    }

    intersectsRect(rect: Bounds): boolean {
        return this.children.some(c => c.intersectsRect(rect))
    }

    getSnapPoints(): SnapCandidate[] {
        return this.children.flatMap(c => c.getSnapPoints())
    }

    getSegments(): Segment[] {
        return this.children.flatMap(c => c.getSegments())
    }

    getCircles(): CircleGeom[] {
        return this.children.flatMap(c => c.getCircles())
    }

    toJSON(): any {
        return {
            type: 'group',
            options: {id: this.id, layer: this.layer, hidden: this.hidden, createdAt: this.createdAt},
            children: this.children.map(c => c.toJSON()),
        }
    }
}
