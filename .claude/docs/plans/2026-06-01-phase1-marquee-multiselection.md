# Phase 1 — Marquee + multi-sélection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Étendre l'outil « select » pour gérer une sélection multiple : glisser sur le vide trace un rectangle (marquee) qui sélectionne tout ce qui le **touche** (intersection, pas inclusion), et Shift+clic ajoute/retire un objet de la sélection.

**Architecture :** L'Engine remplace son `_selectedShapeId: string | null` par un `_selection: Set<string>` (premier niveau de `_shapes`), tout en exposant un getter de compatibilité `selectedShapeId` (= l'unique id si la sélection en contient un seul, sinon `null`) pour ne pas casser le panneau Propriétés mono-objet, les handles existants ni la sidebar. La détection « qui touche » réutilise `intersectsRect` (Phase 0) via un helper pur `pickShapesInRect`. Le rendu : sélection unique inchangée (bbox + 3 handles existants) ; sélection multiple = contour pointillé par objet ; le marquee est un rectangle pointillé semi-transparent dessiné sur l'overlay pendant le glissé. Le store ajoute `selectedIds` + actions, et `NoteCanvas` câble le geste (clic / Shift+clic / glisser-vide).

**Tech Stack :** TypeScript, Vue 3 + Pinia, Vitest (test pur pour le helper), Canvas 2D. Vérification UI via `npm run build` + preview (l'Engine n'est pas instanciable en test : pas de DOM dans l'environnement Vitest node).

**Référence design :** `.claude/docs/specs/2026-06-01-selection-multiple-design.md` (§2 état de sélection, §3 intersection, §5 overlay). Étape 1 du tableau « Découpage ».

**Périmètre Phase 1 (et ce qui est explicitement reporté) :**
- ✅ `Set` de sélection + getter de compatibilité, helper `pickShapesInRect`, marquee, Shift+clic toggle, surlignage multi.
- ⛔ Déplacement du lot + bbox/handles de groupe → **Phase 2**. La sélection unique conserve ses 3 handles actuels (move/duplicate/delete) ; le déplacement multi n'est pas câblé.
- ⛔ Barre flottante (Phase 3), couleur commune (Phase 4), `Group` (Phase 5), redimensionnement (Phase 6), panneau Navigation (Phase 7).

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/selection-pick.ts` | Helper pur : ids des shapes (non masquées) qui touchent un rectangle | **Créer** |
| `tests/core/selection-pick.test.ts` | Tests du helper | **Créer** |
| `src/core/Engine.ts` | `_selection: Set` + getters + `selectMany`/`toggleSelection`/`clearSelection`/`selectInRect`/`drawMarquee` + rendu multi | Modifier |
| `src/store/useNoteStore.ts` | `selectedIds` ref + `syncSelectionFromEngine`/`clearSelection`/`toggleInSelection`/`selectMany` | Modifier |
| `src/vue/NoteCanvas.vue` | Câblage du geste select (clic / Shift+clic / marquee) | Modifier |
| `.claude/docs/pinote.md` | Note d'architecture sélection multiple | Modifier |

**Note build-green :** la Task 2 réécrit l'API de sélection de l'Engine en un seul commit (déclaration + tous les usages internes + getter de compatibilité), pour que le projet compile à tout moment. Les Tasks 3 (store) et 4 (NoteCanvas) consomment ensuite cette API.

---

## Task 1: Helper pur `pickShapesInRect`

**Files:**
- Create: `src/core/selection-pick.ts`
- Test: `tests/core/selection-pick.test.ts`

- [ ] **Step 1: Écrire les tests qui échouent**

```typescript
// tests/core/selection-pick.test.ts
import {describe, it, expect} from 'vitest'
import {pickShapesInRect} from '../../src/core/selection-pick'
import {Segment} from '../../src/shapes/Segment'
import {Circle} from '../../src/shapes/Circle'
import type {Bounds} from '../../src/shapes/GeometryTypes'

const rect: Bounds = {minX: 0, minY: 0, maxX: 10, maxY: 10}

describe('pickShapesInRect', () => {
  it('retourne les ids des shapes qui touchent le rect', () => {
    const inside = new Segment({x1: -5, y1: 5, x2: 50, y2: 5}, {id: 'seg-in'})
    const outside = new Segment({x1: 20, y1: 0, x2: 20, y2: 10}, {id: 'seg-out'})
    expect(pickShapesInRect([inside, outside], rect)).toEqual(['seg-in'])
  })

  it('mélange shapes paramétriques (Circle inclus si le disque recouvre le rect)', () => {
    const c = new Circle({cx: 5, cy: 5, radius: 2}, {id: 'circ'})
    const seg = new Segment({x1: -5, y1: 5, x2: 50, y2: 5}, {id: 'seg'})
    expect(pickShapesInRect([c, seg], rect).sort()).toEqual(['circ', 'seg'])
  })

  it('ignore les shapes masquées (hidden)', () => {
    const s = new Segment({x1: -5, y1: 5, x2: 50, y2: 5}, {id: 'seg', hidden: true})
    expect(pickShapesInRect([s], rect)).toEqual([])
  })

  it('retourne un tableau vide si rien ne touche', () => {
    const s = new Segment({x1: 20, y1: 0, x2: 20, y2: 10}, {id: 'seg'})
    expect(pickShapesInRect([s], rect)).toEqual([])
  })
})
```

- [ ] **Step 2: Lancer les tests pour vérifier qu'ils échouent**

Run: `npx vitest run tests/core/selection-pick.test.ts`
Expected: FAIL — `Failed to resolve import "../../src/core/selection-pick"`.

- [ ] **Step 3: Écrire l'implémentation**

```typescript
// src/core/selection-pick.ts
import type {Adaptable} from '../shapes/Adaptable'
import type {Bounds} from '../shapes/GeometryTypes'

/**
 * IDs des shapes (de premier niveau, non masquées) dont la géométrie touche le
 * rectangle — intersection, pas inclusion (cf. `Adaptable.intersectsRect`).
 * Utilisé par le marquee de l'outil « select ».
 */
export function pickShapesInRect(shapes: readonly Adaptable[], rect: Bounds): string[] {
    const ids: string[] = []
    for (const s of shapes) {
        if (s.hidden) continue
        if (s.intersectsRect(rect)) ids.push(s.id)
    }
    return ids
}
```

- [ ] **Step 4: Lancer les tests pour vérifier qu'ils passent**

Run: `npx vitest run tests/core/selection-pick.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/selection-pick.ts tests/core/selection-pick.test.ts
git commit -m "feat(selection): helper pur pickShapesInRect (marquee)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 2: Engine — état multi-sélection (`Set`) + rendu + marquee

**Files:**
- Modify: `src/core/Engine.ts`

Tous les changements sont dans un seul commit pour garder la compilation verte (la déclaration et tous ses usages changent ensemble).

- [ ] **Step 1: Ajouter la couleur de remplissage du marquee**

Dans la table `private static readonly COLORS` (vers la ligne 85), après la ligne `SELECTION_DELETE: '#ef4444',          // handle delete`, ajouter :

```typescript
        MARQUEE_FILL: 'rgba(59, 130, 246, 0.12)',   // remplissage du rectangle de sélection
```

- [ ] **Step 2: Remplacer la déclaration du champ d'état**

Remplacer (vers la ligne 134) :

```typescript
    private _selectedShapeId: string | null = null
```

par :

```typescript
    /** Sélection multiple : ids d'éléments de premier niveau de `_shapes` (ordre d'insertion). */
    private _selection = new Set<string>()
```

- [ ] **Step 3: Réécrire le bloc « Highlight & sélection »**

Remplacer tout le bloc, de la ligne `// --- Highlight & sélection ---` jusqu'à la fin du getter `get selectedShapeId()` (accolade fermante incluse), par :

```typescript
    // --- Highlight & sélection ---

    /** Sélection unique (compat sidebar / panneau Propriétés). Remplace toute sélection. */
    highlightShape(id: string) {
        this._selection = new Set([id])
        this._drawSelectionOverlay()
    }

    clearHighlight() {
        this._selection.clear()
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
        this.overlay.clear()
    }

    isSelected(id: string): boolean {
        return this._selection.has(id)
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
    drawMarquee(rect: Bounds | null) {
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
        if (this._selection.size === 0) return
        if (this._selection.size === 1) {
            this._drawSingleSelection([...this._selection][0])
            return
        }
        // Sélection multiple : contour pointillé par objet (bbox de groupe + handles → Phase 2).
        const {x: tx, y: ty, scale} = this._viewTransform
        const ctx = this.overlay.ctx
        ctx.save()
        ctx.translate(tx, ty)
        ctx.scale(scale, scale)
        ctx.strokeStyle = Engine.COLORS.SELECTION
        ctx.lineWidth = 1.5 / scale
        ctx.setLineDash([5 / scale, 4 / scale])
        const pad = Engine.HIT.SELECTION_PAD_PX / scale
        for (const id of this._selection) {
            const shape = this._shapes.find(s => s.id === id) as AbstractShape | undefined
            const bounds = shape?.getBounds()
            if (!bounds) continue
            ctx.strokeRect(
                bounds.minX - pad, bounds.minY - pad,
                bounds.maxX - bounds.minX + pad * 2, bounds.maxY - bounds.minY + pad * 2
            )
        }
        ctx.setLineDash([])
        ctx.restore()
    }

    /** Rendu de la sélection unique : bbox + handles move/duplicate/delete (inchangé). */
    private _drawSingleSelection(id: string) {
        const shape = this._shapes.find(s => s.id === id) as AbstractShape | undefined
        if (!shape) return
        const bounds = shape.getBounds()
        if (!bounds) return
        const {x: tx, y: ty, scale} = this._viewTransform
        const ctx = this.overlay.ctx
        ctx.save()
        ctx.translate(tx, ty)
        ctx.scale(scale, scale)
        const pad = Engine.HIT.SELECTION_PAD_PX / scale
        const x = bounds.minX - pad
        const y = bounds.minY - pad
        const w = bounds.maxX - bounds.minX + pad * 2
        const h = bounds.maxY - bounds.minY + pad * 2

        // Bounding box
        ctx.strokeStyle = Engine.COLORS.SELECTION
        ctx.lineWidth = 1.5 / scale
        ctx.setLineDash([5 / scale, 4 / scale])
        ctx.strokeRect(x, y, w, h)
        ctx.setLineDash([])

        const hr = Engine.HIT.HANDLE_RADIUS_PX / scale
        const gap = Engine.HIT.HANDLE_GAP_PX / scale  // espace entre les deux handles

        // Handle de déplacement (coin haut-gauche) — croix ✛
        ctx.fillStyle = Engine.COLORS.SELECTION
        ctx.beginPath()
        ctx.arc(x, y, hr, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = 'white'
        ctx.lineWidth = 1.5 / scale
        ctx.beginPath()
        ctx.moveTo(x - 3.5 / scale, y)
        ctx.lineTo(x + 3.5 / scale, y)
        ctx.moveTo(x, y - 3.5 / scale)
        ctx.lineTo(x, y + 3.5 / scale)
        ctx.stroke()

        // Handle de duplication (à droite du précédent) — deux carrés ⧉
        const dx2 = x + gap
        ctx.fillStyle = Engine.COLORS.SELECTION
        ctx.beginPath()
        ctx.arc(dx2, y, hr, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = 'white'
        ctx.lineWidth = 1.2 / scale
        const sq = 2.8 / scale
        const off = 1.5 / scale
        ctx.strokeRect(dx2 - sq - off, y - sq - off, sq * 2, sq * 2)
        ctx.strokeRect(dx2 - sq + off, y - sq + off, sq * 2, sq * 2)

        // Handle de suppression (à droite du précédent) — croix ✕ rouge
        const dx3 = x + gap * 2
        ctx.fillStyle = Engine.COLORS.SELECTION_DELETE
        ctx.beginPath()
        ctx.arc(dx3, y, hr, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = 'white'
        ctx.lineWidth = 1.5 / scale
        const cx = 3.5 / scale
        ctx.beginPath()
        ctx.moveTo(dx3 - cx, y - cx)
        ctx.lineTo(dx3 + cx, y + cx)
        ctx.moveTo(dx3 + cx, y - cx)
        ctx.lineTo(dx3 - cx, y + cx)
        ctx.stroke()

        ctx.restore()
    }

    get selectedShapeId(): string | null {
        return this._selection.size === 1 ? [...this._selection][0] : null
    }

    get selectedIds(): string[] {
        return [...this._selection]
    }
```

- [ ] **Step 4: Importer le helper `pickShapesInRect`**

En tête de `src/core/Engine.ts`, après l'import de `ShapeFactory` (vers la ligne 17), ajouter :

```typescript
import {pickShapesInRect} from "@core/selection-pick"
```

- [ ] **Step 5: Mettre à jour `_isOverHandle`**

Remplacer (vers la ligne 1283) :

```typescript
    private _isOverHandle(kind: HandleKind, x: number, y: number): boolean {
        if (!this._selectedShapeId) return false
        const shape = this._shapes.find(s => s.id === this._selectedShapeId) as AbstractShape | undefined
```

par :

```typescript
    private _isOverHandle(kind: HandleKind, x: number, y: number): boolean {
        const selId = this.selectedShapeId
        if (!selId) return false
        const shape = this._shapes.find(s => s.id === selId) as AbstractShape | undefined
```

- [ ] **Step 6: Mettre à jour `duplicateShape`**

Remplacer (vers la ligne 1312) :

```typescript
        this._selectedShapeId = clone.id
```

par :

```typescript
        this._selection = new Set([clone.id])
```

- [ ] **Step 7: Mettre à jour `undo`**

Remplacer (branche `add`, vers la ligne 1152) :

```typescript
            if (this._selectedShapeId === entry.shape.id) this._selectedShapeId = null
```

par :

```typescript
            this._selection.delete(entry.shape.id)
```

Remplacer (branche `erase`, vers la ligne 1156) :

```typescript
            // désélectionne si la shape ne fait plus partie du _shapes
            if (this._selectedShapeId && !this._shapes.some(s => s.id === this._selectedShapeId)) {
                this._selectedShapeId = null
            }
```

par :

```typescript
            // élague les ids sélectionnés qui ne font plus partie de _shapes
            for (const id of [...this._selection]) {
                if (!this._shapes.some(s => s.id === id)) this._selection.delete(id)
            }
```

- [ ] **Step 8: Mettre à jour `destroyById`, `resetState`, `loadFromJSONData`**

Dans `destroyById` (vers la ligne 1351), après `const [removed] = this._shapes.splice(idx, 1)`, ajouter :

```typescript
        this._selection.delete(id)
```

Dans `resetState` (vers la ligne 939), remplacer `this._selectedShapeId = null` par :

```typescript
        this._selection.clear()
```

Dans `loadFromJSONData` (vers la ligne 1022), remplacer `this._selectedShapeId = null` par :

```typescript
        this._selection.clear()
```

- [ ] **Step 9: Vérifier qu'il ne reste aucune référence à `_selectedShapeId`**

Run: `npx vitest run` puis une recherche : il ne doit subsister aucune occurrence de `_selectedShapeId` dans `src/core/Engine.ts`.
Expected: aucune occurrence ; les 36 tests existants (3 fichiers shapes + selection-pick) passent. (`tests/engine.test.ts` est un test obsolète déjà cassé avant cette tâche — l'ignorer.)

- [ ] **Step 10: Vérifier la compilation TypeScript globale**

Run: `npx vue-tsc --noEmit -p tsconfig.json`
Expected: aucune erreur.

- [ ] **Step 11: Commit**

```bash
git add src/core/Engine.ts
git commit -m "feat(selection): Engine gère un Set de sélection (+ marquee, rendu multi)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 3: Store — état `selectedIds` + actions de sélection

**Files:**
- Modify: `src/store/useNoteStore.ts`

- [ ] **Step 1: Ajouter la ref `selectedIds`**

Dans la section `// ── Formes et sélection ──`, juste après la ligne `const selectedShapeId = ref<string | null>(null)`, ajouter :

```typescript
  /** Sélection multiple (ids de premier niveau). Source : Engine. `selectedShapeId` reste l'unique id si len === 1. */
  const selectedIds = ref<string[]>([])
```

- [ ] **Step 2: Ajouter les actions de synchronisation et de sélection**

Juste après la fonction `highlightShape` existante, ajouter :

```typescript
  /** Resynchronise selectedIds + selectedShapeId depuis l'état de l'engine. */
  function syncSelectionFromEngine() {
    const ids = engine.value?.selectedIds ?? []
    selectedIds.value = ids
    selectedShapeId.value = ids.length === 1 ? ids[0] : null
  }

  /** Vide la sélection. */
  function clearSelection() {
    engine.value?.clearSelection()
    syncSelectionFromEngine()
  }

  /** Ajoute/retire un objet de la sélection (Shift+clic). */
  function toggleInSelection(id: string) {
    engine.value?.toggleSelection(id)
    syncSelectionFromEngine()
  }

  /** Remplace la sélection par l'ensemble fourni. */
  function selectMany(ids: string[]) {
    engine.value?.selectMany(ids)
    syncSelectionFromEngine()
  }
```

- [ ] **Step 3: Faire passer `highlightShape` par la synchro**

Remplacer la fonction `highlightShape` existante :

```typescript
  /** Sélectionne et met en surbrillance une forme (null pour désélectionner) */
  function highlightShape(id: string | null) {
    selectedShapeId.value = id
    if (id) engine.value?.highlightShape(id)
    else engine.value?.clearHighlight()
  }
```

par :

```typescript
  /** Sélectionne une forme unique (null pour désélectionner). */
  function highlightShape(id: string | null) {
    if (id) engine.value?.highlightShape(id)
    else engine.value?.clearHighlight()
    syncSelectionFromEngine()
  }
```

- [ ] **Step 4: Réinitialiser `selectedIds` là où `selectedShapeId` l'est déjà**

Dans `destroyShape`, remplacer :

```typescript
    if (selectedShapeId.value === id) {
      selectedShapeId.value = null
      engine.value?.clearHighlight()
    }
    engine.value?.destroyById(id)
    syncFromEngine()
```

par :

```typescript
    engine.value?.destroyById(id)
    syncSelectionFromEngine()
    syncFromEngine()
```

Dans `_syncEngineState`, après `engine.value.clearHighlight()`, remplacer la ligne `selectedShapeId.value = null` (juste au-dessus de `engine.value.clearHighlight()`) — laisser `clearHighlight()` puis ajouter la synchro. Le bloc doit devenir :

```typescript
    selectedShapeId.value = null
    selectedIds.value = []
    engine.value.clearHighlight()
    syncFromEngine()
```

Dans `clearAll`, après `selectedShapeId.value = null`, ajouter :

```typescript
    selectedIds.value = []
```

Dans `newDocument`, après `selectedShapeId.value = null`, ajouter :

```typescript
    selectedIds.value = []
```

- [ ] **Step 5: Exporter les nouveaux membres**

Dans l'objet `return { ... }`, à la ligne `// Formes`, remplacer :

```typescript
    shapes, selectedShapeId, canUndo, canRedo, layers,
    syncFromEngine, undo, redo,
    destroyShape, toggleShapeVisibility, highlightShape, updateShapeProps,
    toggleLayerVisibility,
```

par :

```typescript
    shapes, selectedShapeId, selectedIds, canUndo, canRedo, layers,
    syncFromEngine, syncSelectionFromEngine, undo, redo,
    destroyShape, toggleShapeVisibility, highlightShape, updateShapeProps,
    clearSelection, toggleInSelection, selectMany,
    toggleLayerVisibility,
```

- [ ] **Step 6: Vérifier la compilation**

Run: `npx vue-tsc --noEmit -p tsconfig.json`
Expected: aucune erreur.

- [ ] **Step 7: Commit**

```bash
git add src/store/useNoteStore.ts
git commit -m "feat(selection): store expose selectedIds + actions (toggle/selectMany/clear)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 4: NoteCanvas — câblage du geste select (clic / Shift+clic / marquee)

**Files:**
- Modify: `src/vue/NoteCanvas.vue`

- [ ] **Step 1: Ajouter l'état local du marquee**

Après le bloc `// Déplacement / duplication de shape sélectionnée` (vers la ligne 60-63), ajouter :

```typescript
// Marquee (rectangle de sélection — outil select, glisser sur le vide)
let isMarqueeing = false
let marqueeStart = {x: 0, y: 0}
let marqueeAdditive = false
```

- [ ] **Step 2: Réécrire la branche outil select dans `onPointerDown`**

Remplacer le bloc existant :

```typescript
  // Outil select : clic pour sélectionner ou commencer un déplacement
  if (store.tool.tool === 'select') {
    const id = engine.value.findShapeAt(pos.x, pos.y)
    if (id && id === store.selectedShapeId) {
      isMovingShape = true
      movePrevPos = pos
    } else if (id) {
      store.highlightShape(id)
    } else {
      store.highlightShape(null)
    }
    return
  }
```

par :

```typescript
  // Outil select : clic / Shift+clic / glisser-vide (marquee)
  if (store.tool.tool === 'select') {
    const id = engine.value.findShapeAt(pos.x, pos.y)
    if (event.shiftKey) {
      if (id) {
        store.toggleInSelection(id)        // Shift+clic objet : ajoute/retire
      } else {
        isMarqueeing = true                // Shift+glisser vide : marquee additif
        marqueeStart = pos
        marqueeAdditive = true
      }
      return
    }
    // Clic sur l'unique objet déjà sélectionné : démarre un déplacement (mono, cf. Phase 2)
    if (id && store.selectedIds.length === 1 && store.selectedIds[0] === id) {
      isMovingShape = true
      movePrevPos = pos
      return
    }
    if (id) {
      store.highlightShape(id)             // sélection unique (remplace)
      return
    }
    // Clic/glisser sur le vide : amorce un marquee (la désélection se fait au pointerup si pas de glissé)
    isMarqueeing = true
    marqueeStart = pos
    marqueeAdditive = false
    return
  }
```

- [ ] **Step 3: Gérer le marquee dans `onPointerMove`**

Dans `onPointerMove`, juste après le bloc `if (isErasing) { ... }` (vers la ligne 333), ajouter :

```typescript
  if (isMarqueeing) {
    const pos = toCanvasCoords(event)
    engine.value?.drawMarquee({
      minX: Math.min(marqueeStart.x, pos.x),
      minY: Math.min(marqueeStart.y, pos.y),
      maxX: Math.max(marqueeStart.x, pos.x),
      maxY: Math.max(marqueeStart.y, pos.y),
    })
    return
  }
```

- [ ] **Step 4: Finaliser le marquee dans `onPointerUp`**

Dans `onPointerUp`, juste après le bloc `if (isMovingShape) { ... }` (vers la ligne 414), ajouter :

```typescript
  if (isMarqueeing) {
    isMarqueeing = false
    const pos = toCanvasCoords(event)
    const dx = pos.x - marqueeStart.x
    const dy = pos.y - marqueeStart.y
    const movedPx = Math.hypot(dx, dy) * transform.scale
    if (movedPx > 4) {
      engine.value?.selectInRect({
        minX: Math.min(marqueeStart.x, pos.x),
        minY: Math.min(marqueeStart.y, pos.y),
        maxX: Math.max(marqueeStart.x, pos.x),
        maxY: Math.max(marqueeStart.y, pos.y),
      }, marqueeAdditive)
      store.syncSelectionFromEngine()
    } else if (!marqueeAdditive) {
      store.clearSelection()               // clic simple sur le vide : désélectionne
    } else {
      engine.value?.drawMarquee(null)      // Shift+clic vide sans glissé : efface le marquee
    }
    return
  }
```

- [ ] **Step 5: Synchroniser la sélection après duplication**

Dans `onPointerUp`, dans le bloc `if (isDuplicatingShape) { ... }`, remplacer :

```typescript
    if (store.selectedShapeId) {
      const newId = engine.value?.duplicateShape(store.selectedShapeId) ?? null
      store.selectedShapeId = newId
    }
    store.syncFromEngine()
```

par :

```typescript
    if (store.selectedShapeId) {
      engine.value?.duplicateShape(store.selectedShapeId)
      store.syncSelectionFromEngine()
    }
    store.syncFromEngine()
```

- [ ] **Step 6: Désélection complète au changement d'outil**

Dans le `watch(() => store.tool.tool, ...)` (vers la ligne 535), remplacer :

```typescript
  if (newTool !== 'select' && store.selectedShapeId) {
    store.highlightShape(null)
  }
```

par :

```typescript
  if (newTool !== 'select' && store.selectedIds.length) {
    store.clearSelection()
  }
```

- [ ] **Step 7: Vérifier la compilation et le build**

Run: `npx vue-tsc --noEmit -p tsconfig.json`
Expected: aucune erreur.

Run: `npm run build`
Expected: build réussi (dist régénéré).

- [ ] **Step 8: Commit**

```bash
git add src/vue/NoteCanvas.vue dist/pi-note.js dist/pi-note.umd.cjs dist/pi-note.css
git commit -m "feat(selection): geste select multi (marquee, Shift+clic) dans NoteCanvas

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 5: Vérification preview + documentation

**Files:**
- Modify: `.claude/docs/pinote.md`

- [ ] **Step 1: Vérifier le comportement en preview**

Run: `npm run dev` (ou ouvrir le build preview), puis sélectionner l'outil « select » et vérifier :
1. Tracer plusieurs traits/formes, puis **glisser sur le vide** pour tracer un cadre → tous les objets touchés (même partiellement) sont surlignés (contour pointillé par objet).
2. **Shift+clic** sur un objet → l'ajoute/retire de la sélection.
3. **Shift+glisser** sur le vide → ajoute au lot ce qui touche le cadre.
4. **Clic simple sur le vide** (sans glisser) → désélectionne tout.
5. **Clic sur un objet** non sélectionné → sélection unique (bbox + 3 handles move/duplicate/delete inchangés).
6. Les handles move/duplicate/delete fonctionnent toujours quand un seul objet est sélectionné.
7. Le marquee disparaît au relâchement (pas de rectangle résiduel à l'écran).

Expected: tous les points OK. (Vérification manuelle — l'Engine n'est pas testable unitairement faute de DOM.)

- [ ] **Step 2: Documenter la sélection multiple**

Dans `.claude/docs/pinote.md`, dans la zone « Handles de sélection » / API Engine, ajouter une note :

```
**Sélection multiple (Phase 1) :** l'Engine porte `_selection: Set<string>` (ids de premier niveau). Getters : `selectedShapeId` (= l'unique id si la sélection en contient un seul, sinon null — compat sidebar/Propriétés/handles), `selectedIds`. Méthodes : `highlightShape(id)` (unique), `selectMany(ids)`, `toggleSelection(id)`, `clearSelection()`, `isSelected(id)`, `selectInRect(rect, additive)`, `drawMarquee(rect|null)`. Le marquee (outil select, glisser sur le vide) sélectionne tout ce qui *touche* le rectangle via `pickShapesInRect` (`src/core/selection-pick.ts`, réutilise `intersectsRect`). Rendu : sélection unique = bbox + 3 handles (inchangé) ; sélection multiple = contour pointillé par objet (bbox de groupe + déplacement du lot → Phase 2). Côté store : `selectedIds` + `selectMany`/`toggleInSelection`/`clearSelection`/`syncSelectionFromEngine`.
```

- [ ] **Step 3: Commit**

```bash
git add .claude/docs/pinote.md
git commit -m "docs(selection): note multi-sélection + marquee (Phase 1)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Auto-revue (effectuée)

**1. Couverture de la spec (étape 1 du découpage) :**
- « glisser sur le vide → rectangle → surligne tout ce qui touche » → `drawMarquee` + `selectInRect` + `pickShapesInRect` (Tasks 1, 2, 4). ✓
- « Shift+clic ajoute/retire » → `toggleSelection` / `toggleInSelection` + branche Shift dans `onPointerDown` (Tasks 2-4). ✓
- §2 « remplacer `_selectedShapeId` par `Set` + getter de compatibilité » → Task 2. ✓
- §2 actions store `selectMany`/`toggleInSelection`/`clearSelection` → Task 3. (`groupSelection`/`setSelectionColor`/`scaleSelection`/`deleteSelection`/`duplicateSelection` relèvent des Phases 3-6, hors périmètre.) ✓
- §3 marquee « qui touche » via `intersectsRect` → Task 1. ✓
- §5 overlay bbox de groupe + handles → **reporté Phase 2** (noté explicitement). ✓

**2. Placeholders :** aucun. Chaque step de code contient le code complet ; le seul step manuel est la vérification preview (Task 5 step 1), par nature non automatisable.

**3. Cohérence des types/noms :** Engine `selectMany`/`toggleSelection`/`clearSelection`/`isSelected`/`selectInRect`/`drawMarquee`/`selectedIds`/`selectedShapeId` ; store `selectMany`/`toggleInSelection`/`clearSelection`/`syncSelectionFromEngine`/`selectedIds`. `pickShapesInRect(shapes, rect)` identique entre définition (Task 1) et usage (`selectInRect`, Task 2). `Bounds` (`{minX,minY,maxX,maxY}`) cohérent entre `drawMarquee`, `selectInRect`, `pickShapesInRect` et les rect construits dans NoteCanvas. Getter `selectedShapeId` conservé → sidebar / `SidebarPanelProperties` / `_isOverHandle` continuent de fonctionner sans modification.

## Hors-scope (phases suivantes)

- Phase 2 : déplacement du lot (`translate`) + bbox de groupe + handles sur multi-sélection.
- Phase 3 : barre flottante (supprimer / dupliquer le lot).
- Phase 4 : couleur commune (barre + panneau Propriétés multi).
- Phase 5 : `Group` (Composite) + sérialisation + undo group/ungroup.
- Phase 6 : redimensionnement (poignées de coin → `scale`).
- Phase 7 : panneau Navigation (remplace l'Historique).
