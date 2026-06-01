# Phase 0 — Fondations modèle (`scale` + `intersectsRect`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ajouter au contrat des shapes deux capacités géométriques pures — `scale(factor, pivot)` (mise à l'échelle uniforme) et `intersectsRect(rect)` (test « qui touche » pour le futur marquee) — implémentées et testées unitairement sur toutes les shapes, sans aucun changement d'UI.

**Architecture :** `scale`/`intersectsRect` rejoignent l'interface `Adaptable`. Un `scale` par défaut dans `AbstractPointShape` met `_points` à l'échelle autour du pivot puis appelle `_syncFromPoints()` — ce qui couvre automatiquement Segment, Line, Circle, Arc, Rectangle, Polygon et GraphShape (la mise à l'échelle uniforme préserve les directions, donc rayons et angles se recalculent correctement). `Stroke` (hors contrat point-based) reçoit son propre `scale`. `intersectsRect` a une implémentation par défaut dans `AbstractShape` (rejet par bounds + test segments) ; `Circle`, `Arc` et `Line` l'overrident pour leur géométrie courbe/infinie.

**Tech Stack :** TypeScript, Vitest (tests purs, environnement node), pas de DOM.

**Référence design :** `.claude/docs/specs/2026-06-01-selection-multiple-design.md` (§3 intersection, §4 scale).

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/shapes/rect-intersect.ts` | Helpers géométriques purs : point/rect, segment/rect, disque/rect | **Créer** |
| `src/shapes/Adaptable.ts` | Ajoute `scale` + `intersectsRect` au contrat | Modifier |
| `src/shapes/AbstractShape.ts` | `abstract scale` + `intersectsRect` par défaut | Modifier |
| `src/shapes/AbstractPointShape.ts` | `scale` par défaut (points + width + resync) | Modifier |
| `src/shapes/Stroke.ts` | `scale` + `intersectsRect` propres | Modifier |
| `src/shapes/Circle.ts` | override `intersectsRect` (disque) | Modifier |
| `src/shapes/Arc.ts` | override `intersectsRect` (polyligne échantillonnée) | Modifier |
| `src/shapes/Line.ts` | override `intersectsRect` (droite/demi-droite infinie) | Modifier |
| `src/shapes/TextShape.ts` | override `scale` (ajoute `fontSize`) | Modifier |
| `tests/shapes/rect-intersect.test.ts` | Tests des helpers | **Créer** |
| `tests/shapes/scale.test.ts` | Tests de `scale` par shape | **Créer** |
| `tests/shapes/intersects-rect.test.ts` | Tests de `intersectsRect` par shape | **Créer** |

**Note build-green :** la Task 2 ajoute la méthode abstraite `scale` à `AbstractShape` ET ses deux implémentations de base (`AbstractPointShape`, `Stroke`) dans le même commit, pour que le projet compile à tout moment (toutes les shapes concrètes héritent de l'une ou l'autre).

---

## Task 1: Helpers géométriques d'intersection

**Files:**
- Create: `src/shapes/rect-intersect.ts`
- Test: `tests/shapes/rect-intersect.test.ts`

- [ ] **Step 1: Écrire les tests qui échouent**

```typescript
// tests/shapes/rect-intersect.test.ts
import {describe, it, expect} from 'vitest'
import {pointInRect, segmentIntersectsRect, circleIntersectsRect} from '../../src/shapes/rect-intersect'
import type {Bounds} from '../../src/shapes/GeometryTypes'

const rect: Bounds = {minX: 0, minY: 0, maxX: 10, maxY: 10}

describe('pointInRect', () => {
  it('détecte un point intérieur', () => {
    expect(pointInRect(5, 5, rect)).toBe(true)
  })
  it('rejette un point extérieur', () => {
    expect(pointInRect(20, 5, rect)).toBe(false)
  })
})

describe('segmentIntersectsRect', () => {
  it('vrai quand une extrémité est dedans', () => {
    expect(segmentIntersectsRect(5, 5, 50, 50, rect)).toBe(true)
  })
  it('vrai quand le segment traverse sans extrémité dedans', () => {
    expect(segmentIntersectsRect(-5, 5, 50, 5, rect)).toBe(true)
  })
  it('faux quand le segment est entièrement à côté', () => {
    expect(segmentIntersectsRect(20, 0, 20, 10, rect)).toBe(false)
  })
})

describe('circleIntersectsRect', () => {
  it('vrai quand le disque recouvre le rect', () => {
    expect(circleIntersectsRect(5, 5, 2, rect)).toBe(true)
  })
  it('vrai quand le cercle déborde mais touche un coin', () => {
    expect(circleIntersectsRect(-2, -2, 4, rect)).toBe(true)
  })
  it('faux quand le disque est loin', () => {
    expect(circleIntersectsRect(50, 50, 5, rect)).toBe(false)
  })
})
```

- [ ] **Step 2: Lancer les tests pour vérifier qu'ils échouent**

Run: `npx vitest run tests/shapes/rect-intersect.test.ts`
Expected: FAIL — `Failed to resolve import "../../src/shapes/rect-intersect"`.

- [ ] **Step 3: Écrire l'implémentation**

```typescript
// src/shapes/rect-intersect.ts
import type {Bounds} from './GeometryTypes'

/** Le point (x, y) est-il dans le rectangle axis-aligned (bords inclus) ? */
export function pointInRect(x: number, y: number, r: Bounds): boolean {
    return x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY
}

/** Orientation signée du triplet (a, b, c). > 0 : c à gauche de a→b. */
function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
    return (by - ay) * (cx - bx) - (bx - ax) * (cy - by)
}

/** Les segments [p1,p2] et [p3,p4] se croisent-ils (cas propre, sans gestion colinéaire) ? */
function segSeg(
    p1x: number, p1y: number, p2x: number, p2y: number,
    p3x: number, p3y: number, p4x: number, p4y: number
): boolean {
    const d1 = orient(p3x, p3y, p4x, p4y, p1x, p1y)
    const d2 = orient(p3x, p3y, p4x, p4y, p2x, p2y)
    const d3 = orient(p1x, p1y, p2x, p2y, p3x, p3y)
    const d4 = orient(p1x, p1y, p2x, p2y, p4x, p4y)
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
           ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
}

/**
 * Le segment [a, b] touche-t-il le rectangle axis-aligned ?
 * Vrai si une extrémité est dedans, ou si le segment croise l'une des 4 arêtes.
 */
export function segmentIntersectsRect(
    ax: number, ay: number, bx: number, by: number, r: Bounds
): boolean {
    if (pointInRect(ax, ay, r) || pointInRect(bx, by, r)) return true
    const {minX, minY, maxX, maxY} = r
    return (
        segSeg(ax, ay, bx, by, minX, minY, maxX, minY) ||
        segSeg(ax, ay, bx, by, maxX, minY, maxX, maxY) ||
        segSeg(ax, ay, bx, by, maxX, maxY, minX, maxY) ||
        segSeg(ax, ay, bx, by, minX, maxY, minX, minY)
    )
}

/** Le disque (centre, rayon) recouvre-t-il le rectangle (point le plus proche ≤ rayon) ? */
export function circleIntersectsRect(cx: number, cy: number, radius: number, r: Bounds): boolean {
    const nearestX = Math.max(r.minX, Math.min(cx, r.maxX))
    const nearestY = Math.max(r.minY, Math.min(cy, r.maxY))
    const dx = cx - nearestX, dy = cy - nearestY
    return dx * dx + dy * dy <= radius * radius
}
```

- [ ] **Step 4: Lancer les tests pour vérifier qu'ils passent**

Run: `npx vitest run tests/shapes/rect-intersect.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add src/shapes/rect-intersect.ts tests/shapes/rect-intersect.test.ts
git commit -m "feat(shapes): helpers d'intersection point/segment/disque vs rectangle

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 2: Contrat `scale`/`intersectsRect` + bases (`AbstractShape`, `AbstractPointShape`, `Stroke`)

**Files:**
- Modify: `src/shapes/Adaptable.ts:28-49`
- Modify: `src/shapes/AbstractShape.ts`
- Modify: `src/shapes/AbstractPointShape.ts`
- Modify: `src/shapes/Stroke.ts`
- Test: `tests/shapes/scale.test.ts`, `tests/shapes/intersects-rect.test.ts`

- [ ] **Step 1: Écrire les tests qui échouent**

```typescript
// tests/shapes/scale.test.ts
import {describe, it, expect} from 'vitest'
import {Segment} from '../../src/shapes/Segment'
import {Stroke} from '../../src/shapes/Stroke'

describe('Segment.scale (défaut point-based)', () => {
  it('met les extrémités et la largeur à l\'échelle autour du pivot', () => {
    const s = new Segment({x1: 0, y1: 0, x2: 10, y2: 0})
    s.width = 2
    s.scale(2, {x: 0, y: 0})
    expect(s.x1).toBeCloseTo(0)
    expect(s.x2).toBeCloseTo(20)
    expect(s.width).toBeCloseTo(4)
  })
  it('met à l\'échelle autour d\'un pivot non nul', () => {
    const s = new Segment({x1: 10, y1: 10, x2: 20, y2: 10})
    s.scale(0.5, {x: 10, y: 10})
    expect(s.x1).toBeCloseTo(10)
    expect(s.x2).toBeCloseTo(15)
  })
})

describe('Stroke.scale', () => {
  it('met les points et la largeur à l\'échelle', () => {
    const s = new Stroke({tool: 'pen', points: [
      {x: 0, y: 0, t: 0, pressure: 0},
      {x: 10, y: 0, t: 1, pressure: 0},
    ]})
    s.width = 3
    s.scale(2, {x: 0, y: 0})
    expect(s.points[1].x).toBeCloseTo(20)
    expect(s.width).toBeCloseTo(6)
  })
})
```

```typescript
// tests/shapes/intersects-rect.test.ts
import {describe, it, expect} from 'vitest'
import {Segment} from '../../src/shapes/Segment'
import {Stroke} from '../../src/shapes/Stroke'
import type {Bounds} from '../../src/shapes/GeometryTypes'

const rect: Bounds = {minX: 0, minY: 0, maxX: 10, maxY: 10}

describe('Segment.intersectsRect (défaut)', () => {
  it('vrai quand le segment traverse le rect', () => {
    const s = new Segment({x1: -5, y1: 5, x2: 50, y2: 5})
    expect(s.intersectsRect(rect)).toBe(true)
  })
  it('faux quand le segment est à côté', () => {
    const s = new Segment({x1: 20, y1: 0, x2: 20, y2: 10})
    expect(s.intersectsRect(rect)).toBe(false)
  })
})

describe('Stroke.intersectsRect', () => {
  it('vrai dès qu\'un point du tracé est dans le rect', () => {
    const s = new Stroke({tool: 'pen', points: [
      {x: -50, y: -50, t: 0, pressure: 0},
      {x: 5, y: 5, t: 1, pressure: 0},
    ]})
    expect(s.intersectsRect(rect)).toBe(true)
  })
  it('faux quand tout le tracé est en dehors', () => {
    const s = new Stroke({tool: 'pen', points: [
      {x: 50, y: 50, t: 0, pressure: 0},
      {x: 60, y: 60, t: 1, pressure: 0},
    ]})
    expect(s.intersectsRect(rect)).toBe(false)
  })
})
```

- [ ] **Step 2: Lancer les tests pour vérifier qu'ils échouent**

Run: `npx vitest run tests/shapes/scale.test.ts tests/shapes/intersects-rect.test.ts`
Expected: FAIL — `scale` / `intersectsRect` n'existent pas (TypeError ou erreur de compilation).

- [ ] **Step 3: Ajouter les deux méthodes à l'interface `Adaptable`**

Dans `src/shapes/Adaptable.ts`, dans l'interface `Adaptable` (après `hitTest`, ligne ~48) :

```typescript
    hidden: boolean
    translate(dx: number, dy: number): void
    hitTest(x: number, y: number, tolerance: number): boolean
    /** Met la shape à l'échelle uniforme `factor` autour du point `pivot`. */
    scale(factor: number, pivot: Point): void
    /** La shape touche-t-elle le rectangle (intersection, pas inclusion) ? */
    intersectsRect(rect: Bounds): boolean
```

(`Point` et `Bounds` sont déjà importés en haut de ce fichier.)

- [ ] **Step 4: `AbstractShape` — `abstract scale` + `intersectsRect` par défaut**

Dans `src/shapes/AbstractShape.ts` :

Ajouter l'import en tête (après les imports existants) :
```typescript
import {Bounds, CircleGeom, Point, Segment, SnapCandidate} from "./GeometryTypes"
import {segmentIntersectsRect} from "./rect-intersect"
```
(la ligne d'import depuis `./GeometryTypes` existe déjà — ajouter `Point` à la liste, et ajouter la ligne `rect-intersect`.)

Après `abstract translate(dx, dy)` / `abstract hitTest(...)` (ligne ~109), ajouter la déclaration abstraite :
```typescript
    abstract scale(factor: number, pivot: Point): void
```

Ajouter la méthode concrète par défaut (par exemple juste avant `rasterize()`, ligne ~129) :
```typescript
    /**
     * Test « qui touche » par défaut : rejet rapide par bounds, puis test
     * de chaque segment géométrique contre le rectangle. Les shapes sans
     * segments mais dont les bounds recouvrent le rect renvoient true (cas
     * grossier ; Circle/Arc overrident pour leur courbe).
     */
    intersectsRect(rect: Bounds): boolean {
        const b = this.getBounds()
        if (!b) return false
        if (b.maxX < rect.minX || b.minX > rect.maxX || b.maxY < rect.minY || b.minY > rect.maxY) return false
        const segs = this.getSegments()
        if (segs.length === 0) return true
        for (const s of segs) {
            if (segmentIntersectsRect(s.a.x, s.a.y, s.b.x, s.b.y, rect)) return true
        }
        return false
    }
```

- [ ] **Step 5: `AbstractPointShape` — `scale` par défaut**

Dans `src/shapes/AbstractPointShape.ts`, ajouter la méthode (après `finalize`, ligne ~39) :
```typescript
    scale(factor: number, pivot: Point): void {
        for (const p of this._points) {
            p.x = pivot.x + (p.x - pivot.x) * factor
            p.y = pivot.y + (p.y - pivot.y) * factor
        }
        this.width *= factor
        this._syncFromPoints()
    }
```
(`Point` est déjà importé dans ce fichier ; `this.width` est hérité d'`AbstractShape`.)

- [ ] **Step 6: `Stroke` — `scale` + `intersectsRect` propres**

Dans `src/shapes/Stroke.ts` :

Ajouter `Point` et le helper aux imports :
```typescript
import {Bounds, CircleGeom, Point, Segment, SnapCandidate} from "./GeometryTypes"
import {pointInRect, segmentIntersectsRect} from "./rect-intersect"
```

Ajouter les deux méthodes (par exemple après `translate`, ligne ~57) :
```typescript
    scale(factor: number, pivot: Point): void {
        for (const p of this.points) {
            p.x = pivot.x + (p.x - pivot.x) * factor
            p.y = pivot.y + (p.y - pivot.y) * factor
        }
        this.width *= factor
        this._cachedPts = null
    }

    intersectsRect(rect: Bounds): boolean {
        if (this.points.length === 0) return false
        const b = this.getBounds()
        if (!b) return false
        if (b.maxX < rect.minX || b.minX > rect.maxX || b.maxY < rect.minY || b.minY > rect.maxY) return false
        if (this.points.length === 1) return pointInRect(this.points[0].x, this.points[0].y, rect)
        for (let i = 0; i < this.points.length - 1; i++) {
            const p = this.points[i], q = this.points[i + 1]
            if (segmentIntersectsRect(p.x, p.y, q.x, q.y, rect)) return true
        }
        return false
    }
```

- [ ] **Step 7: Lancer les tests pour vérifier qu'ils passent**

Run: `npx vitest run tests/shapes/scale.test.ts tests/shapes/intersects-rect.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 8: Vérifier la compilation TypeScript globale**

Run: `npx vue-tsc --noEmit -p tsconfig.json` (ou `npm run build`)
Expected: aucune erreur « non-abstract class does not implement scale ». Si une shape concrète manque `scale`, c'est qu'elle n'étend ni `AbstractPointShape` ni `Stroke` — investiguer.

- [ ] **Step 9: Commit**

```bash
git add src/shapes/Adaptable.ts src/shapes/AbstractShape.ts src/shapes/AbstractPointShape.ts src/shapes/Stroke.ts tests/shapes/scale.test.ts tests/shapes/intersects-rect.test.ts
git commit -m "feat(shapes): contrat scale + intersectsRect (bases AbstractShape/PointShape/Stroke)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 3: `Circle` — override `intersectsRect` (disque)

**Files:**
- Modify: `src/shapes/Circle.ts`
- Test: `tests/shapes/scale.test.ts`, `tests/shapes/intersects-rect.test.ts`

- [ ] **Step 1: Ajouter les tests qui échouent**

Ajouter à `tests/shapes/scale.test.ts` :
```typescript
import {Circle} from '../../src/shapes/Circle'

describe('Circle.scale (défaut point-based)', () => {
  it('met centre et rayon à l\'échelle', () => {
    const c = new Circle({cx: 10, cy: 0, radius: 5})
    c.scale(2, {x: 0, y: 0})
    expect(c.cx).toBeCloseTo(20)
    expect(c.radius).toBeCloseTo(10)
  })
})
```

Ajouter à `tests/shapes/intersects-rect.test.ts` :
```typescript
import {Circle} from '../../src/shapes/Circle'

describe('Circle.intersectsRect (disque)', () => {
  it('vrai quand le disque recouvre le rect', () => {
    const c = new Circle({cx: 5, cy: 5, radius: 2})
    expect(c.intersectsRect(rect)).toBe(true)
  })
  it('faux quand le rect est hors du disque (coin éloigné)', () => {
    const c = new Circle({cx: -20, cy: -20, radius: 5})
    expect(c.intersectsRect(rect)).toBe(false)
  })
})
```

- [ ] **Step 2: Lancer pour vérifier l'échec**

Run: `npx vitest run tests/shapes/intersects-rect.test.ts -t Circle`
Expected: FAIL — le défaut (segments vides → true via bounds) renvoie true à tort pour le cas « coin éloigné ».

- [ ] **Step 3: Override `intersectsRect` dans `Circle`**

Ajouter l'import du helper en tête de `src/shapes/Circle.ts` :
```typescript
import {circleIntersectsRect} from "./rect-intersect"
```

Ajouter la méthode (après `getBounds()`, ligne ~204) :
```typescript
    override intersectsRect(rect: Bounds): boolean {
        if (this.radius < 1e-6) return false
        return circleIntersectsRect(this.cx, this.cy, this.radius, rect)
    }
```

- [ ] **Step 4: Lancer pour vérifier le succès**

Run: `npx vitest run tests/shapes/scale.test.ts tests/shapes/intersects-rect.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shapes/Circle.ts tests/shapes/scale.test.ts tests/shapes/intersects-rect.test.ts
git commit -m "feat(shapes): Circle.intersectsRect (recouvrement disque)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 4: `Line` — override `intersectsRect` (droite/demi-droite infinie)

**Files:**
- Modify: `src/shapes/Line.ts`
- Test: `tests/shapes/intersects-rect.test.ts`

- [ ] **Step 1: Ajouter les tests qui échouent**

Ajouter à `tests/shapes/intersects-rect.test.ts` :
```typescript
import {Line} from '../../src/shapes/Line'

describe('Line.intersectsRect (droite infinie)', () => {
  it('vrai même quand le rect est au-delà des 2 points définissant la droite', () => {
    // Droite horizontale y=5 définie par 2 points loin à gauche du rect.
    const l = new Line({x1: -100, y1: 5, x2: -90, y2: 5})
    expect(l.intersectsRect(rect)).toBe(true)
  })
  it('faux quand la droite passe à côté du rect', () => {
    const l = new Line({x1: -100, y1: 50, x2: -90, y2: 50})
    expect(l.intersectsRect(rect)).toBe(false)
  })
})
```

- [ ] **Step 2: Lancer pour vérifier l'échec**

Run: `npx vitest run tests/shapes/intersects-rect.test.ts -t Line`
Expected: FAIL — le défaut (segment fini entre les 2 points + rejet par bounds) renvoie false au premier cas.

- [ ] **Step 3: Override `intersectsRect` dans `Line`**

Ajouter la méthode (après `getBounds()`, ligne ~186 de `src/shapes/Line.ts`) :
```typescript
    override intersectsRect(rect: Bounds): boolean {
        const dx = this.x2 - this.x1, dy = this.y2 - this.y1
        if (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12) return false
        // Distance signée de chaque coin à la droite (x1,y1)→(x2,y2).
        const side = (px: number, py: number) => dy * (px - this.x1) - dx * (py - this.y1)
        const corners: Array<[number, number]> = [
            [rect.minX, rect.minY], [rect.maxX, rect.minY],
            [rect.maxX, rect.maxY], [rect.minX, rect.maxY],
        ]
        const s = corners.map(([px, py]) => side(px, py))
        const hasPos = s.some(v => v > 1e-9)
        const hasNeg = s.some(v => v < -1e-9)
        const crosses = (hasPos && hasNeg) || s.some(v => Math.abs(v) <= 1e-9)
        if (!crosses) return false
        if (this.mode === 'ray') {
            // Demi-droite : exiger qu'au moins un coin soit du côté t ≥ 0.
            const len2 = dx * dx + dy * dy
            return corners.some(([px, py]) =>
                ((px - this.x1) * dx + (py - this.y1) * dy) / len2 >= -1e-9)
        }
        return true
    }
```

- [ ] **Step 4: Lancer pour vérifier le succès**

Run: `npx vitest run tests/shapes/intersects-rect.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shapes/Line.ts tests/shapes/intersects-rect.test.ts
git commit -m "feat(shapes): Line.intersectsRect (droite/demi-droite infinie vs rect)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 5: `Arc` — override `intersectsRect` (polyligne échantillonnée)

**Files:**
- Modify: `src/shapes/Arc.ts`
- Test: `tests/shapes/scale.test.ts`, `tests/shapes/intersects-rect.test.ts`

- [ ] **Step 1: Ajouter les tests qui échouent**

Ajouter à `tests/shapes/scale.test.ts` :
```typescript
import {Arc} from '../../src/shapes/Arc'

describe('Arc.scale (défaut point-based)', () => {
  it('met le rayon à l\'échelle et préserve les angles', () => {
    const a = new Arc({cx: 0, cy: 0, radius: 10, startAngle: 0, endAngle: Math.PI / 2, sector: false})
    a.scale(2, {x: 0, y: 0})
    expect(a.radius).toBeCloseTo(20)
    expect(a.startAngle).toBeCloseTo(0)
    expect(a.endAngle).toBeCloseTo(Math.PI / 2)
  })
})
```

Ajouter à `tests/shapes/intersects-rect.test.ts` :
```typescript
import {Arc} from '../../src/shapes/Arc'

describe('Arc.intersectsRect', () => {
  it('vrai quand l\'arc traverse le rect', () => {
    // Quart de cercle rayon 8 centré à l'origine : passe par (8,0)..(0,8), traverse le rect 0..10.
    const a = new Arc({cx: 0, cy: 0, radius: 8, startAngle: 0, endAngle: Math.PI / 2, sector: false})
    expect(a.intersectsRect(rect)).toBe(true)
  })
  it('faux quand l\'arc est loin du rect', () => {
    const a = new Arc({cx: 100, cy: 100, radius: 8, startAngle: 0, endAngle: Math.PI / 2, sector: false})
    expect(a.intersectsRect(rect)).toBe(false)
  })
})
```

- [ ] **Step 2: Lancer pour vérifier l'échec**

Run: `npx vitest run tests/shapes/intersects-rect.test.ts -t Arc`
Expected: FAIL si le défaut d'`AbstractShape` ne reflète pas la courbe (selon ce que renvoie `Arc.getSegments()`).

- [ ] **Step 3: Override `intersectsRect` dans `Arc`**

Ajouter les imports du helper en tête de `src/shapes/Arc.ts` :
```typescript
import {pointInRect, segmentIntersectsRect} from "./rect-intersect"
```

Ajouter la méthode (après `getBounds()`) :
```typescript
    override intersectsRect(rect: Bounds): boolean {
        const pts = this.rasterize(4)
        if (pts.length === 0) return false
        if (pts.length === 1) return pointInRect(pts[0].x, pts[0].y, rect)
        for (let i = 0; i < pts.length - 1; i++) {
            if (segmentIntersectsRect(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, rect)) return true
        }
        return false
    }
```
(`rasterize()` échantillonne déjà la courbe de l'arc — voir `Arc.rasterize` / `AbstractShape.rasterize`.)

- [ ] **Step 4: Lancer pour vérifier le succès**

Run: `npx vitest run tests/shapes/scale.test.ts tests/shapes/intersects-rect.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shapes/Arc.ts tests/shapes/scale.test.ts tests/shapes/intersects-rect.test.ts
git commit -m "feat(shapes): Arc.intersectsRect (polyligne échantillonnée)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 6: Widgets — `TextShape.scale` (fontSize) + régression `GraphShape`

**Files:**
- Modify: `src/shapes/TextShape.ts`
- Test: `tests/shapes/scale.test.ts`

- [ ] **Step 1: Ajouter les tests qui échouent**

Ajouter à `tests/shapes/scale.test.ts` :
```typescript
import {TextShape} from '../../src/shapes/TextShape'
import {GraphShape} from '../../src/shapes/GraphShape'

describe('TextShape.scale', () => {
  it('met fontSize et la largeur de la box à l\'échelle', () => {
    const t = new TextShape({x: 0, y: 0, source: 'hi', fontSize: 16, fontFamily: 'sans-serif', maxWidth: 100})
    t.scale(2, {x: 0, y: 0})
    expect(t.fontSize).toBeCloseTo(32)
    expect(t.maxWidth).toBeCloseTo(200)
    expect(t.x).toBeCloseTo(0)
  })
})

describe('GraphShape.scale (défaut point-based)', () => {
  it('met la box du graphe à l\'échelle (via getBounds)', () => {
    const g = new GraphShape({
      x: 0, y: 0, width: 100, height: 80,
      xMin: -5, xMax: 5, yMin: -5, yMax: 5,
      orthonormal: false, showGrid: true, labelMode: 'all', functions: [],
    })
    g.scale(2, {x: 0, y: 0})
    const b = g.getBounds()!
    expect(b.maxX - b.minX).toBeCloseTo(200)
    expect(b.maxY - b.minY).toBeCloseTo(160)
  })
})
```

- [ ] **Step 2: Lancer pour vérifier l'échec**

Run: `npx vitest run tests/shapes/scale.test.ts -t TextShape`
Expected: FAIL — `fontSize` vaut encore 16 (le défaut hérité ne met à l'échelle que `_points`/`width`, pas `fontSize`).

- [ ] **Step 3: Override `scale` dans `TextShape`**

Ajouter l'import `Point` en tête de `src/shapes/TextShape.ts` :
```typescript
import type {Bounds, CircleGeom, Point, Segment, SnapCandidate} from './GeometryTypes'
```
(la ligne d'import depuis `./GeometryTypes` existe déjà — ajouter `Point`.)

Ajouter la méthode (après `_syncFromPoints()`, ligne ~60) :
```typescript
    override scale(factor: number, pivot: Point): void {
        super.scale(factor, pivot)   // met _points + width à l'échelle, resync x/y/maxWidth
        this.fontSize *= factor
        this.scheduleRender()
    }
```

- [ ] **Step 4: Lancer pour vérifier le succès**

Run: `npx vitest run tests/shapes/scale.test.ts`
Expected: PASS (tous les `describe` de scale, y compris GraphShape qui passe sans override).

- [ ] **Step 5: Commit**

```bash
git add src/shapes/TextShape.ts tests/shapes/scale.test.ts
git commit -m "feat(shapes): TextShape.scale met fontSize à l'échelle (GraphShape via défaut)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 7: Régression Rectangle/Polygon + suite complète + doc

**Files:**
- Test: `tests/shapes/scale.test.ts`, `tests/shapes/intersects-rect.test.ts`
- Modify: `.claude/docs/pinote.md` (note de contrat)

- [ ] **Step 1: Lire les signatures de constructeur**

Read: `src/shapes/Rectangle.ts` et `src/shapes/Polygon.ts` — relever la forme exacte du `config` passé au constructeur (Rectangle : arête + largeur ; Polygon : liste de points). Ces deux shapes héritent du `scale` et de l'`intersectsRect` par défaut ; il s'agit de verrouiller leur comportement par un test, pas de modifier le code source.

- [ ] **Step 2: Ajouter les tests de régression**

Ajouter à `tests/shapes/scale.test.ts` un `describe` par shape, en utilisant la signature relevée à l'étape 1. Schéma (adapter au constructeur réel) :
```typescript
import {Rectangle} from '../../src/shapes/Rectangle'
import {Polygon} from '../../src/shapes/Polygon'

describe('Rectangle.scale (défaut)', () => {
  it('double la taille de la box autour de l\'origine', () => {
    const r = /* new Rectangle({...}) selon la signature relevée */
    const before = r.getBounds()!
    r.scale(2, {x: 0, y: 0})
    const after = r.getBounds()!
    expect(after.maxX - after.minX).toBeCloseTo((before.maxX - before.minX) * 2)
  })
})

describe('Polygon.scale (défaut)', () => {
  it('double la taille de la box autour de l\'origine', () => {
    const p = /* new Polygon({...}) selon la signature relevée */
    const before = p.getBounds()!
    p.scale(2, {x: 0, y: 0})
    const after = p.getBounds()!
    expect(after.maxX - after.minX).toBeCloseTo((before.maxX - before.minX) * 2)
  })
})
```
Ajouter un test `intersectsRect` analogue pour chacun (un cas vrai « traverse », un cas faux « à côté »).

- [ ] **Step 3: Lancer toute la suite shapes**

Run: `npx vitest run tests/shapes/`
Expected: PASS — l'intégralité des tests scale + intersectsRect + helpers.

- [ ] **Step 4: Documenter le nouveau contrat**

Dans `.claude/docs/pinote.md`, §7 « Interface `Adaptable` », ajouter les deux méthodes à la liste du contrat :
```
scale(factor, pivot)        — mise à l'échelle uniforme autour d'un pivot
intersectsRect(rect)        — test « qui touche » (intersection, pas inclusion)
```
Et une note : « `scale` par défaut dans `AbstractPointShape` (points + width + `_syncFromPoints`) ; `Stroke` a le sien. `intersectsRect` par défaut dans `AbstractShape` (bounds + segments) ; `Circle` (disque), `Arc` (polyligne échantillonnée) et `Line` (droite infinie) overrident. »

- [ ] **Step 5: Commit**

```bash
git add tests/shapes/scale.test.ts tests/shapes/intersects-rect.test.ts .claude/docs/pinote.md
git commit -m "test(shapes): régression scale/intersectsRect Rectangle+Polygon + doc contrat

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Auto-revue (effectuée)

**1. Couverture de la spec :**
- §3 intersection « qui touche » → `intersectsRect` sur toutes les shapes (Tasks 1-7). ✓
- §4 `scale(factor, pivot)` sur toutes les shapes, `width × factor`, `fontSize × factor` pour le texte → Tasks 2,3,5,6,7. ✓
- `Group` (§1) : hors Phase 0 (créé en Phase 5) — `Group.scale`/`intersectsRect` propageront aux enfants. Noté, pas un manque ici.

**2. Placeholders :** le seul gabarit à compléter est en Task 7 step 2 (constructeurs Rectangle/Polygon), précédé d'un step de lecture explicite — assumé, car les signatures n'ont pas été lues lors de la rédaction. Tous les autres steps contiennent du code complet.

**3. Cohérence des types :** signatures uniformes `scale(factor: number, pivot: Point): void` et `intersectsRect(rect: Bounds): boolean` partout (interface, AbstractShape abstrait, AbstractPointShape, Stroke, overrides). Helpers : `pointInRect`, `segmentIntersectsRect`, `circleIntersectsRect` — noms identiques entre définition (Task 1) et usages (Tasks 2-5).

## Hors-scope (phases suivantes)

- État de sélection multiple, marquee, overlay, barre flottante, panneau Propriétés (Phases 1-4).
- `Group` composite + sérialisation (Phase 5).
- Poignées de redimensionnement reliant le geste à `scale` (Phase 6).
- Panneau Navigation (Phase 7).
