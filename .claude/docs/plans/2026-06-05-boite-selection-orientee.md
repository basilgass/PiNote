# Boîte de sélection orientée (OBB) — Plan d'implémentation

> **Pour les workers agentiques :** SOUS-SKILL REQUIS : utiliser superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans pour exécuter ce plan tâche par tâche. Les étapes utilisent la syntaxe checkbox (`- [ ]`) pour le suivi.

**Goal :** La boîte de sélection (contour + poignées) tourne avec la sélection (OBB) au lieu de rester alignée aux axes (AABB), et reste orientée après un geste de rotation.

**Architecture :** Nouveau module pur `src/core/selection-box.ts` (type `SelectionBox {cx,cy,hw,hh,angle}` + fonctions pures testables). L'Engine porte un état `_selectionBox` recalculé en AABB **uniquement quand l'ensemble sélectionné change** (détecté par une clé d'ids), maintenu **incrémentalement** pendant les gestes (translate/scale/rotate), et lu par l'overlay (rectangle/poignées tournés) et par la barre flottante (via l'AABB englobante `boxAABB`).

**Tech Stack :** TypeScript, Vitest, Canvas 2D, Vue 3 (Pinia-like store maison `useNoteStore`).

**Référence spec :** `.claude/docs/specs/2026-06-04-oriented-selection-box-design.md`

**Écart assumé vs spec (§2) :** La spec énumère un appel à `_refreshSelectionBox()` dans chaque mutateur de sélection. On le remplace par un mécanisme centralisé et plus robuste dans `_drawSelectionOverlay()` : une **clé de sélection** (`_selectionBoxKey = ids.sort().join(',')`) déclenche le recalcul AABB uniquement quand l'ensemble change ET qu'aucun geste n'est actif. C'est nécessaire car `Engine.draw()` rappelle `_drawSelectionOverlay()` à chaque frame (ligne 883) : un recalcul inconditionnel écraserait la maintenance incrémentale et aplatirait l'OBB juste après une rotation. `undo()`/`redo()` invalident la clé (`_selectionBoxKey = null`) car ils modifient la géométrie sans changer l'ensemble d'ids → recalcul AABB voulu (spec §5).

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/selection-box.ts` | Type `SelectionBox` + fonctions pures (création, coins tournés, pivots, AABB, hit, transformations incrémentales) | **Créer** |
| `tests/core/selection-box.test.ts` | Tests unitaires du module pur | **Créer** |
| `src/core/Engine.ts` | État `_selectionBox`/`_selectionBoxKey`, hit/pivots via OBB, maintenance incrémentale, overlay tourné, AABB pour la barre | **Modifier** |
| `src/store/useNoteStore.ts` | `refreshSelectionBounds` lit `getSelectionBoxAABB()` | **Modifier** |
| `.claude/docs/pinote.md` | Doc archi : overlay de sélection en OBB | **Modifier** (skill `/sync-doc`) |

---

## Task 1 : Module pur `selection-box.ts`

**Files:**
- Create: `src/core/selection-box.ts`
- Test: `tests/core/selection-box.test.ts`

- [ ] **Step 1 : Écrire le test qui échoue**

Créer `tests/core/selection-box.test.ts` :

```ts
import {describe, it, expect} from 'vitest'
import {
  boxFromBounds, boxCorners, boxCenter, oppositeCorner, boxAABB,
  hitBoxCorner, translateBox, scaleBox, rotateBox,
  type SelectionBox,
} from '../../src/core/selection-box'

describe('boxFromBounds', () => {
  it('convertit une AABB en boîte angle=0 centrée', () => {
    const box = boxFromBounds({minX: 0, minY: 0, maxX: 10, maxY: 6})
    expect(box).toEqual({cx: 5, cy: 3, hw: 5, hh: 3, angle: 0})
  })
})

describe('boxCorners', () => {
  it('angle=0, pad=0 : coins = coins de la bbox', () => {
    const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: 0}
    const c = boxCorners(box, 0)
    expect(c.tl).toEqual({x: 0, y: 0})
    expect(c.tr).toEqual({x: 10, y: 0})
    expect(c.bl).toEqual({x: 0, y: 6})
    expect(c.br).toEqual({x: 10, y: 6})
  })

  it('pad élargit le long des axes locaux', () => {
    const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: 0}
    const c = boxCorners(box, 2)
    expect(c.tl).toEqual({x: -2, y: -2})
    expect(c.br).toEqual({x: 12, y: 8})
  })

  it('angle=90° : tourne les coins autour du centre', () => {
    const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: Math.PI / 2}
    const c = boxCorners(box, 0)
    // tl (0,0) tourné de 90° autour de (5,3) -> (8,-2)
    expect(c.tl.x).toBeCloseTo(8)
    expect(c.tl.y).toBeCloseTo(-2)
  })
})

describe('boxCenter', () => {
  it('renvoie le centre', () => {
    expect(boxCenter({cx: 5, cy: 3, hw: 5, hh: 3, angle: 1})).toEqual({x: 5, y: 3})
  })
})

describe('oppositeCorner', () => {
  it('tl -> coin br', () => {
    const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: 0}
    expect(oppositeCorner(box, 'tl', 0)).toEqual({x: 10, y: 6})
  })
})

describe('boxAABB', () => {
  it('angle=0 : AABB = bbox d origine', () => {
    const box = boxFromBounds({minX: 0, minY: 0, maxX: 10, maxY: 6})
    expect(boxAABB(box)).toEqual({minX: 0, minY: 0, maxX: 10, maxY: 6})
  })

  it('angle=90° : extents X/Y échangés', () => {
    const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: Math.PI / 2}
    const a = boxAABB(box)
    expect(a.minX).toBeCloseTo(2)
    expect(a.maxX).toBeCloseTo(8)
    expect(a.minY).toBeCloseTo(-2)
    expect(a.maxY).toBeCloseTo(8)
  })
})

describe('hitBoxCorner', () => {
  const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: 0}
  it('détecte le coin sous le point (dans la tolérance)', () => {
    expect(hitBoxCorner(box, {x: 0.5, y: 0.5}, 0, 2)).toBe('tl')
  })
  it('renvoie null si aucun coin proche', () => {
    expect(hitBoxCorner(box, {x: 5, y: 3}, 0, 2)).toBeNull()
  })
})

describe('translateBox', () => {
  it('déplace le centre, conserve extents/angle', () => {
    const box: SelectionBox = {cx: 5, cy: 3, hw: 5, hh: 3, angle: 0.4}
    expect(translateBox(box, 2, -1)).toEqual({cx: 7, cy: 2, hw: 5, hh: 3, angle: 0.4})
  })
})

describe('scaleBox', () => {
  it('met le centre à l échelle autour du pivot et multiplie les extents', () => {
    const box: SelectionBox = {cx: 10, cy: 0, hw: 5, hh: 3, angle: 0.2}
    const out = scaleBox(box, 2, {x: 0, y: 0})
    expect(out.cx).toBeCloseTo(20)
    expect(out.cy).toBeCloseTo(0)
    expect(out.hw).toBeCloseTo(10)
    expect(out.hh).toBeCloseTo(6)
    expect(out.angle).toBeCloseTo(0.2)
  })
})

describe('rotateBox', () => {
  it('tourne le centre autour du pivot et accumule l angle', () => {
    const box: SelectionBox = {cx: 10, cy: 0, hw: 5, hh: 3, angle: 0}
    const out = rotateBox(box, Math.PI / 2, {x: 0, y: 0})
    expect(out.cx).toBeCloseTo(0)
    expect(out.cy).toBeCloseTo(10)
    expect(out.hw).toBeCloseTo(5)
    expect(out.hh).toBeCloseTo(3)
    expect(out.angle).toBeCloseTo(Math.PI / 2)
  })
})
```

- [ ] **Step 2 : Lancer le test pour vérifier qu'il échoue**

Run : `npx vitest run tests/core/selection-box.test.ts`
Expected : FAIL — `Cannot find module '../../src/core/selection-box'`.

- [ ] **Step 3 : Écrire l'implémentation minimale**

Créer `src/core/selection-box.ts` :

```ts
import type {Bounds, Point} from '../shapes/GeometryTypes'
import {rotatePoint} from './selection-rotate'

/** Boîte de sélection orientée : centre monde, demi-extents locaux, angle (radians). */
export interface SelectionBox {
  cx: number
  cy: number
  hw: number
  hh: number
  angle: number
}

export type BoxHandle = 'tl' | 'tr' | 'bl' | 'br'

/** Signe local de chaque coin sur les axes X/Y locaux. */
const LOCAL: Record<BoxHandle, {sx: number; sy: number}> = {
  tl: {sx: -1, sy: -1},
  tr: {sx: 1, sy: -1},
  bl: {sx: -1, sy: 1},
  br: {sx: 1, sy: 1},
}

const OPPOSITE: Record<BoxHandle, BoxHandle> = {tl: 'br', tr: 'bl', bl: 'tr', br: 'tl'}

const HANDLES: BoxHandle[] = ['tl', 'tr', 'bl', 'br']

/** AABB -> boîte à angle = 0. */
export function boxFromBounds(b: Bounds): SelectionBox {
  return {
    cx: (b.minX + b.maxX) / 2,
    cy: (b.minY + b.maxY) / 2,
    hw: (b.maxX - b.minX) / 2,
    hh: (b.maxY - b.minY) / 2,
    angle: 0,
  }
}

/** Les 4 coins en coords monde, étendus de `pad` le long des axes locaux puis tournés de `angle`. */
export function boxCorners(box: SelectionBox, pad: number): Record<BoxHandle, Point> {
  const center = {x: box.cx, y: box.cy}
  const ex = box.hw + pad
  const ey = box.hh + pad
  const out = {} as Record<BoxHandle, Point>
  for (const k of HANDLES) {
    const {sx, sy} = LOCAL[k]
    out[k] = rotatePoint({x: box.cx + sx * ex, y: box.cy + sy * ey}, box.angle, center)
  }
  return out
}

export function boxCenter(box: SelectionBox): Point {
  return {x: box.cx, y: box.cy}
}

/** Coin diagonalement opposé à `handle` (pivot du resize mode 'corner'). */
export function oppositeCorner(box: SelectionBox, handle: BoxHandle, pad: number): Point {
  return boxCorners(box, pad)[OPPOSITE[handle]]
}

/** AABB englobante des 4 coins (sans pad) : sert à la barre flottante et à la visibilité. */
export function boxAABB(box: SelectionBox): Bounds {
  const c = boxCorners(box, 0)
  const xs = [c.tl.x, c.tr.x, c.bl.x, c.br.x]
  const ys = [c.tl.y, c.tr.y, c.bl.y, c.br.y]
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  }
}

/** Coin sous `p` (distance <= `tol`), ou null. */
export function hitBoxCorner(box: SelectionBox, p: Point, pad: number, tol: number): BoxHandle | null {
  const corners = boxCorners(box, pad)
  for (const k of HANDLES) {
    const c = corners[k]
    if (Math.hypot(p.x - c.x, p.y - c.y) <= tol) return k
  }
  return null
}

export function translateBox(box: SelectionBox, dx: number, dy: number): SelectionBox {
  return {...box, cx: box.cx + dx, cy: box.cy + dy}
}

export function scaleBox(box: SelectionBox, factor: number, pivot: Point): SelectionBox {
  return {
    cx: pivot.x + (box.cx - pivot.x) * factor,
    cy: pivot.y + (box.cy - pivot.y) * factor,
    hw: box.hw * factor,
    hh: box.hh * factor,
    angle: box.angle,
  }
}

export function rotateBox(box: SelectionBox, angle: number, pivot: Point): SelectionBox {
  const c = rotatePoint({x: box.cx, y: box.cy}, angle, pivot)
  return {cx: c.x, cy: c.y, hw: box.hw, hh: box.hh, angle: box.angle + angle}
}
```

- [ ] **Step 4 : Lancer le test pour vérifier qu'il passe**

Run : `npx vitest run tests/core/selection-box.test.ts`
Expected : PASS (tous les `describe`).

- [ ] **Step 5 : Commit**

```bash
git add src/core/selection-box.ts tests/core/selection-box.test.ts
git commit -m "feat(selection-box): module pur OBB (type + fonctions pures)"
```

---

## Task 2 : Engine — état OBB, hit & pivots, maintenance incrémentale

**Files:**
- Modify: `src/core/Engine.ts`

> Cette tâche ne casse pas le rendu (l'overlay reste AABB jusqu'à la Task 3). Elle bascule le **modèle** (état + hit + pivots + maintenance) sur l'OBB. Vérification par build TypeScript + tests existants verts.

- [ ] **Step 1 : Importer le module OBB**

Sous l'import existant `selection-scale` (ligne ~20) ajouter :

```ts
import {
  boxFromBounds, boxCorners, boxCenter, oppositeCorner, boxAABB, hitBoxCorner,
  translateBox, scaleBox, rotateBox, type SelectionBox,
} from "@core/selection-box"
```

> On garde `ResizeHandle` (de `selection-scale`) comme type de poignée public des méthodes Engine : il est structurellement identique à `BoxHandle` (mêmes littéraux `'tl'|'tr'|'bl'|'br'`), donc assignable aux fonctions `boxCorners`/`oppositeCorner`/`hitBoxCorner` sans changer la signature exposée à `NoteCanvas.vue`.

- [ ] **Step 2 : Ajouter les champs d'état**

Juste après `private _scaleSession: ... = null` (ligne ~152) ajouter :

```ts
    /** Boîte de sélection orientée courante (OBB). Recalculée en AABB au changement de sélection. */
    private _selectionBox: SelectionBox | null = null
    /** Clé de l'ensemble sélectionné pour détecter un vrai changement de sélection. */
    private _selectionBoxKey: string | null = null
```

- [ ] **Step 3 : Ajouter le helper `_ensureSelectionBox`**

Juste au-dessus de `getSelectionBounds()` (ligne ~1311) ajouter :

```ts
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
```

- [ ] **Step 4 : Recalcul / maintenance dans `_drawSelectionOverlay`**

Remplacer le corps de `_drawSelectionOverlay()` (lignes ~1625-1634) :

```ts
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
        this._drawMultiSelection()
    }
```

- [ ] **Step 5 : Maintenance incrémentale dans `translateSelection`**

Dans `translateSelection` (ligne ~1321), après la boucle `for (const id ...)` et avant `if (this._moveSession)`, ajouter :

```ts
        if (this._selectionBox) this._selectionBox = translateBox(this._selectionBox, dx, dy)
```

- [ ] **Step 6 : Hit-test via l'OBB**

Remplacer le corps de `hitSelectionHandle` (lignes ~1346-1357) :

```ts
    hitSelectionHandle(x: number, y: number): ResizeHandle | null {
        const box = this._ensureSelectionBox()
        if (!box) return null
        const pad = Engine.HIT.SELECTION_PAD_PX / this._viewTransform.scale
        const tol = Engine.HIT.HANDLE_TOLERANCE_PX / this._viewTransform.scale
        return hitBoxCorner(box, {x, y}, pad, tol)
    }
```

- [ ] **Step 7 : Pivots de scale via l'OBB + maintenance**

Remplacer `beginSelectionScale` (lignes ~1360-1367) :

```ts
    beginSelectionScale(handle: ResizeHandle, pivotMode: PivotMode) {
        const box = this._ensureSelectionBox()
        if (!box) return
        const pad = Engine.HIT.SELECTION_PAD_PX / this._viewTransform.scale
        const pivot = pivotMode === 'center' ? boxCenter(box) : oppositeCorner(box, handle, pad)
        const startCorner = boxCorners(box, pad)[handle]
        this._scaleSession = {ids: [...this._selection], pivot, startCorner, factor: 1}
    }
```

Dans `updateSelectionScale` (ligne ~1370), après la boucle `for` (juste avant `s.factor = target`) ajouter :

```ts
        if (this._selectionBox) this._selectionBox = scaleBox(this._selectionBox, delta, s.pivot)
```

- [ ] **Step 8 : Pivots de rotation via l'OBB + maintenance**

Remplacer `beginSelectionRotate` (lignes ~1397-1405) :

```ts
    beginSelectionRotate(handle: ResizeHandle, pivotMode: PivotMode) {
        const box = this._ensureSelectionBox()
        if (!box) return
        const pad = Engine.HIT.SELECTION_PAD_PX / this._viewTransform.scale
        const pivot = pivotMode === 'center' ? boxCenter(box) : oppositeCorner(box, handle, pad)
        const corner = boxCorners(box, pad)[handle]
        const startAngle = Math.atan2(corner.y - pivot.y, corner.x - pivot.x)
        this._rotateSession = {ids: [...this._selection], pivot, startAngle, angle: 0, lastX: corner.x, lastY: corner.y}
    }
```

Dans `updateSelectionRotate` (ligne ~1408), après la boucle `for` (juste avant `s.angle = target`) ajouter :

```ts
        if (this._selectionBox) this._selectionBox = rotateBox(this._selectionBox, delta, s.pivot)
```

- [ ] **Step 9 : Invalider la clé dans undo/redo**

Dans `undo()` (ligne ~1192), juste avant `this._redoStack.push(entry)` (ligne ~1231) ajouter :

```ts
        this._selectionBoxKey = null   // force le recalcul AABB de l'OBB après undo (spec §5)
```

Dans `redo()` (ligne ~1237), juste avant `this._history.push(entry)` (ligne ~1269) ajouter :

```ts
        this._selectionBoxKey = null   // force le recalcul AABB de l'OBB après redo (spec §5)
```

- [ ] **Step 10 : Build + tests de non-régression**

Run : `npm run build`
Expected : build OK (aucune erreur TS ; `handleCorners`/`resolvePivot` restent importés et utilisés par l'overlay AABB jusqu'à la Task 3, donc pas d'erreur `noUnusedLocals`).

Run : `npx vitest run`
Expected : PASS (suite existante + `selection-box.test.ts`).

- [ ] **Step 11 : Vérification manuelle (preview)**

Run : `npm run dev`
Vérifier : sélectionner plusieurs objets, saisir une poignée et tourner. Le **modèle** suit (les objets tournent, le redimensionnement d'une sélection tournée reste cohérent) même si le contour affiché reste encore une AABB (corrigé en Task 3). Saisir la poignée d'une sélection tournée doit fonctionner (hit via OBB).

- [ ] **Step 12 : Commit**

```bash
git add src/core/Engine.ts
git commit -m "feat(selection-box): Engine porte l'OBB (etat, hit, pivots, maintenance)"
```

---

## Task 3 : Overlay — contour et poignées tournés

**Files:**
- Modify: `src/core/Engine.ts`

- [ ] **Step 1 : Helper de tracé du rectangle tourné**

Juste au-dessus de `_drawResizeHandles` (ligne ~1681) ajouter :

```ts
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
```

- [ ] **Step 2 : Poignées aux coins tournés**

Remplacer `_drawResizeHandles` (lignes ~1681-1696) — il prend désormais l'OBB au lieu des bounds :

```ts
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
```

- [ ] **Step 3 : `_drawMultiSelection` en OBB**

Remplacer le bloc bbox de groupe + poignées de `_drawMultiSelection` (lignes ~1647-1657, du commentaire `// Bbox de groupe.` jusqu'à `this._drawResizeHandles(...)` inclus) par :

```ts
        // Boîte de groupe orientée (OBB).
        const box = this._selectionBox
        if (box) {
            const pad = Engine.HIT.SELECTION_PAD_PX / scale
            ctx.strokeStyle = Engine.COLORS.SELECTION
            ctx.lineWidth = 1.5 / scale
            ctx.setLineDash([])
            this._strokeBoxPath(ctx, box, pad)
            this._drawResizeHandles(ctx, box, scale)
        }
```

> Les contours pointillés par objet (`_outlineShapes`) restent inchangés (bbox individuelle de chaque shape). Le `_drawRotationGuide` reste appelé juste après, inchangé.

- [ ] **Step 4 : `_drawSingleSelection` en OBB**

Remplacer le corps de `_drawSingleSelection` (lignes ~1740-1764) :

```ts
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
```

- [ ] **Step 5 : Retirer les imports AABB devenus inutiles**

`handleCorners` et `resolvePivot` ne sont plus utilisés dans `Engine.ts` après cette tâche (tout passe par `selection-box`). Modifier l'import ligne ~20 :

```ts
import {scaleFactorFrom, type PivotMode, type ResizeHandle} from "@core/selection-scale"
```

> Vérifier au préalable qu'aucune autre occurrence de `handleCorners(`/`resolvePivot(` ne subsiste dans `Engine.ts` (recherche). `selection-scale.ts` n'est PAS supprimé (utilisé par ses propres tests et par `scaleFactorFrom`).

- [ ] **Step 6 : Build**

Run : `npm run build`
Expected : build OK, aucune erreur `noUnusedLocals` (sinon : une occurrence de `handleCorners`/`resolvePivot` subsiste → la migrer vers `boxCorners`/`oppositeCorner`).

- [ ] **Step 7 : Vérification manuelle (preview)**

Run : `npm run dev`
Vérifier :
- sélection unique : contour pointillé tourné net, 4 poignées aux coins tournés ;
- sélection multiple : contour plein tourné + poignées correctes ;
- pendant une rotation : le contour suit le contenu (plus de gonflement) ;
- après le geste : la boîte reste orientée ;
- nouvelle sélection d'un objet déjà tourné : boîte AABB (angle 0) — comportement Option A voulu.

- [ ] **Step 8 : Commit**

```bash
git add src/core/Engine.ts
git commit -m "feat(selection-box): overlay contour + poignees tournes (OBB)"
```

---

## Task 4 : Barre flottante via l'AABB de l'OBB

**Files:**
- Modify: `src/store/useNoteStore.ts`

- [ ] **Step 1 : La barre lit l'AABB englobante de l'OBB**

Dans `useNoteStore.ts`, remplacer le corps de `refreshSelectionBounds` (lignes ~258-260) :

```ts
  /** Recalcule la bbox de la barre flottante : AABB englobante de l'OBB de sélection. */
  function refreshSelectionBounds() {
    selectionBounds.value = engine.value?.getSelectionBoxAABB() ?? null
  }
```

> `SelectionToolbar.vue` est inchangé : il continue de lire `store.selectionBounds` pour se positionner au centre du bord supérieur. La barre reste donc stable au-dessus d'une sélection même inclinée (elle suit l'AABB englobante, pas le bord penché).

- [ ] **Step 2 : Build**

Run : `npm run build`
Expected : build OK (`getSelectionBoxAABB` existe sur l'Engine depuis la Task 2).

- [ ] **Step 3 : Vérification manuelle (preview)**

Run : `npm run dev`
Vérifier : tourner une sélection ; relâcher. La barre flottante reste stable et bien positionnée au-dessus de la sélection inclinée (centrée sur l'AABB englobante), et bascule resize/rotation + pivot fonctionnent toujours.

- [ ] **Step 4 : Commit**

```bash
git add src/store/useNoteStore.ts
git commit -m "feat(selection-box): barre flottante positionnee via boxAABB"
```

---

## Task 5 : Synchroniser la documentation d'architecture

**Files:**
- Modify: `.claude/docs/pinote.md`

- [ ] **Step 1 : Mettre à jour `pinote.md`**

Lancer le skill `/sync-doc` (ou éditer manuellement) pour refléter :
- nouveau module pur `src/core/selection-box.ts` (OBB) à côté de `selection-scale.ts`/`selection-rotate.ts` ;
- l'overlay de sélection dessine désormais une **OBB** (contour + poignées tournés) ;
- l'Engine porte `_selectionBox` (recalcul AABB au changement de sélection, maintenance incrémentale pendant les gestes) ; hit/pivots passent par l'OBB ;
- la barre flottante se positionne via l'**AABB englobante** (`getSelectionBoxAABB`).

- [ ] **Step 2 : Commit**

```bash
git add .claude/docs/pinote.md
git commit -m "docs(selection-box): pinote.md reflete l'overlay OBB"
```

---

## Auto-revue

**Couverture de la spec :**
- §1 module pur `selection-box.ts` (type + toutes fonctions) → Task 1. ✓
- §2 Engine état `_selectionBox` + recalcul au changement de sélection + maintenance incrémentale (move/scale/rotate) + hit/pivots OBB → Task 2 (recalcul via clé centralisée dans `_drawSelectionOverlay`, écart documenté). ✓
- §3 overlay rectangle + poignées tournés → Task 3. ✓
- §4 barre flottante via `boxAABB` → Task 4. ✓
- §5 sérialisation (aucune) ✓ ; undo/redo recalcule en AABB → Task 2 step 9 (`_selectionBoxKey = null`). ✓
- Note d'implémentation « mettre à jour pinote.md » → Task 5. ✓

**Scan placeholders :** aucun TODO/TBD ; tout le code est fourni in extenso. ✓

**Cohérence des types :** `SelectionBox {cx,cy,hw,hh,angle}` et signatures (`boxFromBounds`, `boxCorners(box,pad)`, `boxCenter`, `oppositeCorner(box,handle,pad)`, `boxAABB`, `hitBoxCorner(box,p,pad,tol)`, `translateBox`, `scaleBox(box,factor,pivot)`, `rotateBox(box,angle,pivot)`) identiques entre Task 1 (définition + tests) et Task 2/3 (usage Engine). `ResizeHandle` (Engine) ≡ `BoxHandle` (module) — littéraux identiques, assignables. `getSelectionBoxAABB` défini Task 2 step 3, consommé Task 4. ✓

**Hors-scope confirmé (non traité, conforme spec §Hors-scope) :** Option B (objet seul adopte son angle) ; précision curseur nwse/nesw incliné ; OBB exact après undo (on recalcule en AABB) ; `isOverSelection` reste sur l'AABB (zone de drag légèrement plus large — acceptable, non régressif).
