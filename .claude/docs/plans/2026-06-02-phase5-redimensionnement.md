# Phase 5 — Redimensionnement de la sélection (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permettre de redimensionner la sélection (un objet, plusieurs objets, ou un groupe) par poignées de coin, avec un pivot commutable (coin opposé / centre) choisi via la barre flottante, le tout annulable.

**Architecture:** Le geste vit dans l'Engine (session de scale, mirroir de la session de déplacement existante) et s'appuie sur un helper pur `selection-scale.ts` (testable unitairement en node). La méthode `scale(factor, pivot)` existe déjà sur toutes les shapes et sur `Group` (Phase 0/4). La barre flottante (`SelectionToolbar.vue`) gagne une section transformation : sélecteur de mode (redimensionner actif / rotation grisée) + toggle de pivot. `NoteCanvas.vue` câble le geste pointer. Aucun nouveau type de shape.

**Tech Stack:** Vue 3 + Pinia, TypeScript, Canvas 2D, Vitest (node env, sans DOM).

---

## Contexte de cohérence (lire avant de commencer)

- Le contrat `Adaptable.scale(factor: number, pivot: Point): void` est **déjà implémenté** partout (`AbstractPointShape`, `AbstractShape` abstrait, `Stroke`, `TextShape`, `Group`). Ne pas le réimplémenter.
- `Point` et `Bounds` viennent de `src/shapes/GeometryTypes.ts`.
- L'Engine expose déjà : `getSelectionBounds(): Bounds | null`, `_selection: Set<string>`, `_viewTransform = {x, y, scale}`, le tableau `_shapes`, et les constantes `Engine.HIT.SELECTION_PAD_PX = 8`, `Engine.HIT.HANDLE_TOLERANCE_PX = 14`, `Engine.HIT.HANDLE_RADIUS_PX = 7`, `Engine.COLORS.SELECTION = '#3b82f6'`.
- Le pattern de session annulable existe déjà pour le déplacement : `_moveSession`, `beginSelectionMove()`, `translateSelection()`, `endSelectionMove()`, et l'entrée `{type:'move', ids, dx, dy}` traitée dans `undo()`/`redo()`. **La session de scale suit exactement ce modèle.**
- Le `HistoryEntry` union est défini dans `Engine.ts` (~ligne 58).
- Les styles vont dans `src/styles/pi-note.css` (zéro `<style>` dans les `.vue`). La classe d'état actif d'un bouton est `.btn.btn-active` (déjà stylée). Les boutons `disabled` sont déjà gérés par `.btn:disabled`.
- Le store expose déjà `viewScale`/`viewX`/`viewY`, `selectionBounds`, `selectionInteracting`, `refreshSelectionBounds`, `syncFromEngine`, `syncSelectionFromEngine`.

---

## File Structure

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/selection-scale.ts` | Helpers purs : coins de poignées, résolution du pivot, calcul du facteur d'échelle | Créer |
| `tests/core/selection-scale.test.ts` | Tests unitaires des helpers purs | Créer |
| `src/core/Engine.ts` | Session de scale + entrée d'historique `scale` + hit-test poignées + rendu poignées | Modifier |
| `src/store/useNoteStore.ts` | État `selectionTransformMode` / `selectionPivotMode` + actions | Modifier |
| `src/vue/icons.ts` | Icônes `pivot-corner` / `pivot-center` | Modifier |
| `src/vue/components/SelectionToolbar.vue` | Section transformation (mode + pivot) + séparateur | Modifier |
| `src/vue/NoteCanvas.vue` | Geste pointer de redimensionnement + curseurs | Modifier |
| `src/styles/pi-note.css` | Séparateur `.selection-toolbar-sep` + groupe | Modifier |

---

## Task 1 : Helper pur `selection-scale.ts`

**Files:**
- Create: `src/core/selection-scale.ts`
- Test: `tests/core/selection-scale.test.ts`

- [ ] **Step 1 : Écrire le test qui échoue**

Create `tests/core/selection-scale.test.ts` :

```ts
import {describe, it, expect} from 'vitest'
import {handleCorners, resolvePivot, scaleFactorFrom, type ResizeHandle} from '../../src/core/selection-scale'
import type {Bounds} from '../../src/shapes/GeometryTypes'

const B: Bounds = {minX: 0, minY: 0, maxX: 100, maxY: 50}

describe('selection-scale', () => {
  it('handleCorners renvoie les 4 coins étendus du padding', () => {
    const c = handleCorners(B, 10)
    expect(c.tl).toEqual({x: -10, y: -10})
    expect(c.tr).toEqual({x: 110, y: -10})
    expect(c.bl).toEqual({x: -10, y: 60})
    expect(c.br).toEqual({x: 110, y: 60})
  })

  it('resolvePivot mode corner = coin opposé', () => {
    expect(resolvePivot(B, 'br', 'corner', 10)).toEqual({x: -10, y: -10}) // opposé de br = tl
    expect(resolvePivot(B, 'tl', 'corner', 10)).toEqual({x: 110, y: 60})  // opposé de tl = br
    expect(resolvePivot(B, 'tr', 'corner', 10)).toEqual({x: -10, y: 60})  // opposé de tr = bl
    expect(resolvePivot(B, 'bl', 'corner', 10)).toEqual({x: 110, y: -10}) // opposé de bl = tr
  })

  it('resolvePivot mode center = centre de la bbox (padding sans effet sur le centre)', () => {
    expect(resolvePivot(B, 'br', 'center', 10)).toEqual({x: 50, y: 25})
    expect(resolvePivot(B, 'tl', 'center', 0)).toEqual({x: 50, y: 25})
  })

  it('scaleFactorFrom = dist(pivot,souris)/dist(pivot,coin)', () => {
    const pivot = {x: 0, y: 0}
    const startCorner = {x: 3, y: 4}            // dist 5
    expect(scaleFactorFrom(pivot, startCorner, {x: 6, y: 8})).toBeCloseTo(2)   // dist 10 → 2
    expect(scaleFactorFrom(pivot, startCorner, {x: 1.5, y: 2})).toBeCloseTo(0.5) // dist 2.5 → 0.5
  })

  it('scaleFactorFrom clampe au minimum positif (pas de collapse/flip)', () => {
    const pivot = {x: 0, y: 0}
    const startCorner = {x: 10, y: 0}
    expect(scaleFactorFrom(pivot, startCorner, {x: 0, y: 0}, 0.05)).toBe(0.05) // souris sur le pivot
  })

  it('scaleFactorFrom renvoie 1 si le coin coïncide avec le pivot (référence nulle)', () => {
    expect(scaleFactorFrom({x: 5, y: 5}, {x: 5, y: 5}, {x: 9, y: 9})).toBe(1)
  })
})
```

- [ ] **Step 2 : Lancer le test pour vérifier qu'il échoue**

Run: `npx vitest run tests/core/selection-scale.test.ts`
Expected: FAIL — `Cannot find module '../../src/core/selection-scale'`.

- [ ] **Step 3 : Écrire l'implémentation minimale**

Create `src/core/selection-scale.ts` :

```ts
import type {Bounds, Point} from '../shapes/GeometryTypes'

/** Coin de poignée de redimensionnement (top/bottom + left/right). */
export type ResizeHandle = 'tl' | 'tr' | 'bl' | 'br'

/** Mode de pivot du redimensionnement : ancré au coin opposé, ou centré sur la bbox. */
export type PivotMode = 'corner' | 'center'

/** Coins (coords monde) de la bbox étendue de `pad` (là où sont dessinées et testées les poignées). */
export function handleCorners(bounds: Bounds, pad: number): Record<ResizeHandle, Point> {
    return {
        tl: {x: bounds.minX - pad, y: bounds.minY - pad},
        tr: {x: bounds.maxX + pad, y: bounds.minY - pad},
        bl: {x: bounds.minX - pad, y: bounds.maxY + pad},
        br: {x: bounds.maxX + pad, y: bounds.maxY + pad},
    }
}

const OPPOSITE: Record<ResizeHandle, ResizeHandle> = {tl: 'br', tr: 'bl', bl: 'tr', br: 'tl'}

/**
 * Pivot d'un redimensionnement uniforme :
 * - mode 'corner' : coin diagonalement opposé à la poignée saisie ;
 * - mode 'center' : centre de la bbox.
 */
export function resolvePivot(bounds: Bounds, handle: ResizeHandle, mode: PivotMode, pad: number): Point {
    if (mode === 'center') {
        return {x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2}
    }
    return handleCorners(bounds, pad)[OPPOSITE[handle]]
}

/**
 * Facteur d'échelle uniforme = dist(pivot, souris) / dist(pivot, coin saisi).
 * Clampé à `minFactor` pour éviter l'effondrement / l'inversion. Renvoie 1 si la
 * référence (pivot↔coin) est nulle (cas dégénéré impossible quand pivot ≠ coin).
 */
export function scaleFactorFrom(pivot: Point, startCorner: Point, mouse: Point, minFactor = 0.05): number {
    const refDist = Math.hypot(startCorner.x - pivot.x, startCorner.y - pivot.y)
    if (refDist < 1e-6) return 1
    const curDist = Math.hypot(mouse.x - pivot.x, mouse.y - pivot.y)
    return Math.max(minFactor, curDist / refDist)
}
```

- [ ] **Step 4 : Lancer le test pour vérifier qu'il passe**

Run: `npx vitest run tests/core/selection-scale.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5 : Commit**

```bash
git add src/core/selection-scale.ts tests/core/selection-scale.test.ts
git commit -m "feat(selection): helper pur de redimensionnement (coins, pivot, facteur)"
```

---

## Task 2 : Engine — session de scale + historique + hit-test + rendu des poignées

**Files:**
- Modify: `src/core/Engine.ts`

- [ ] **Step 1 : Importer le helper et le type `Point`**

Le type `Point` est déjà importé (`import {Bounds, Point} from "../shapes/GeometryTypes"`, ~ligne 15). Ajouter l'import du helper juste après l'import existant de `selection-pick` (~ligne 19) :

```ts
import {pickShapesInRect, unionBounds} from "@core/selection-pick"
import {handleCorners, resolvePivot, scaleFactorFrom, type PivotMode, type ResizeHandle} from "@core/selection-scale"
```

- [ ] **Step 2 : Étendre l'union `HistoryEntry`**

Dans la définition `type HistoryEntry =` (~ligne 58), ajouter une variante `scale` après la variante `move` :

```ts
type HistoryEntry =
    | { type: 'add'; shape: Adaptable }
    | { type: 'erase'; before: Adaptable[]; after: Adaptable[] }
    | { type: 'bulk'; before: Adaptable[]; after: Adaptable[]; selBefore: string[]; selAfter: string[] }
    | { type: 'move'; ids: string[]; dx: number; dy: number }
    | { type: 'scale'; ids: string[]; factor: number; pivot: Point }
```

- [ ] **Step 3 : Déclarer le champ de session de scale**

Juste après la déclaration de `_moveSession` (~ligne 143) :

```ts
    /** Session de déplacement de la sélection en cours : ids + delta total accumulé (pour l'undo). */
    private _moveSession: { ids: string[]; dx: number; dy: number } | null = null
    /** Session de redimensionnement en cours : ids + pivot fixe + coin saisi + facteur cumulé (pour l'undo). */
    private _scaleSession: { ids: string[]; pivot: Point; startCorner: Point; factor: number } | null = null
```

- [ ] **Step 4 : Brancher l'entrée `scale` dans `undo()`**

Dans `undo()` (~ligne 1154), ajouter une branche après la branche `move` (avant le `else` final `erase`) :

```ts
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
        } else {
```

- [ ] **Step 5 : Brancher l'entrée `scale` dans `redo()`**

Dans `redo()` (~ligne 1183), ajouter une branche après la branche `move` (avant le `else` final) :

```ts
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
        } else {
```

- [ ] **Step 6 : Ajouter les méthodes de session de scale + le hit-test des poignées**

Juste après `endSelectionMove()` (~ligne 1274, avant `isOverSelection`) :

```ts
    /** Coin de poignée sous (x,y) en coords monde, ou null. Tolérance HANDLE_TOLERANCE_PX écran. */
    hitSelectionHandle(x: number, y: number): ResizeHandle | null {
        const bounds = this.getSelectionBounds()
        if (!bounds) return null
        const pad = Engine.HIT.SELECTION_PAD_PX / this._viewTransform.scale
        const tol = Engine.HIT.HANDLE_TOLERANCE_PX / this._viewTransform.scale
        const corners = handleCorners(bounds, pad)
        for (const key of ['tl', 'tr', 'bl', 'br'] as ResizeHandle[]) {
            const c = corners[key]
            if (Math.hypot(x - c.x, y - c.y) <= tol) return key
        }
        return null
    }

    /** Démarre une session de redimensionnement : capture le pivot fixe, le coin saisi et le facteur cumulé. */
    beginSelectionScale(handle: ResizeHandle, pivotMode: PivotMode) {
        const bounds = this.getSelectionBounds()
        if (!bounds) return
        const pad = Engine.HIT.SELECTION_PAD_PX / this._viewTransform.scale
        const pivot = resolvePivot(bounds, handle, pivotMode, pad)
        const startCorner = handleCorners(bounds, pad)[handle]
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
```

- [ ] **Step 7 : Dessiner les poignées de coin (single + multi sélection)**

Ajouter une méthode privée `_drawResizeHandles` juste après `_outlineShapes` (~ligne 1474) :

```ts
    /** Dessine 4 poignées carrées blanches aux coins de la bbox (ctx déjà transformé pan/zoom). */
    private _drawResizeHandles(ctx: CanvasRenderingContext2D, bounds: Bounds, scale: number) {
        const pad = Engine.HIT.SELECTION_PAD_PX / scale
        const r = Engine.HIT.HANDLE_RADIUS_PX / scale
        const corners = handleCorners(bounds, pad)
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

Puis appeler cette méthode dans `_drawMultiSelection` : juste avant le `ctx.restore()` final (~ligne 1455), après le `ctx.strokeRect(x, y, w, h)` de la bbox de groupe :

```ts
        ctx.strokeStyle = Engine.COLORS.SELECTION
        ctx.lineWidth = 1.5 / scale
        ctx.setLineDash([])
        ctx.strokeRect(x, y, w, h)
        this._drawResizeHandles(ctx, bounds, scale)
        ctx.restore()
```

Et dans `_drawSingleSelection` : juste avant le `ctx.restore()` final (~ligne 1498), après le `ctx.setLineDash([])` :

```ts
        ctx.strokeStyle = Engine.COLORS.SELECTION
        ctx.lineWidth = 1.5 / scale
        ctx.setLineDash([5 / scale, 4 / scale])
        ctx.strokeRect(x, y, w, h)
        ctx.setLineDash([])
        this._drawResizeHandles(ctx, bounds, scale)
        ctx.restore()
```

- [ ] **Step 8 : Vérifier la compilation TypeScript**

Run: `npx vue-tsc --noEmit -p tsconfig.json`
Expected: aucune NOUVELLE erreur. (Dette pré-existante tolérée : `Engine._pointerDownStroke` `addPoint` sans `pressure`, et imports `'../../types'` dans `controls/{Color,Layer,Width}Selector.vue`.) Si une erreur mentionne `selection-scale`, `_scaleSession`, `ResizeHandle` ou `PivotMode`, la corriger.

- [ ] **Step 9 : Lancer la suite de tests (non-régression)**

Run: `npx vitest run`
Expected: PASS — tous les tests existants + les 6 de Task 1 (aucune régression).

- [ ] **Step 10 : Commit**

```bash
git add src/core/Engine.ts
git commit -m "feat(selection): session de redimensionnement annulable + poignées de coin (Engine)"
```

---

## Task 3 : Store — état mode/pivot + actions

**Files:**
- Modify: `src/store/useNoteStore.ts`

- [ ] **Step 1 : Déclarer l'état réactif**

Juste après la déclaration `const selectionHasGroup = ref(false)` (~ligne 164) :

```ts
  /** Vrai si la sélection contient au moins un groupe (active le bouton dégrouper). */
  const selectionHasGroup = ref(false)
  /** Mode de transformation de la sélection. Étape 5 : seul 'resize' est actif ('rotate' réservé). */
  const selectionTransformMode = ref<'resize' | 'rotate'>('resize')
  /** Pivot du redimensionnement : 'corner' (coin opposé) ou 'center' (centre de la bbox). */
  const selectionPivotMode = ref<'corner' | 'center'>('corner')
```

- [ ] **Step 2 : Ajouter les actions**

Juste après la fonction `ungroupSelection()` (~ligne 266) :

```ts
  /** Dégroupe les groupes de la sélection. */
  function ungroupSelection() {
    engine.value?.ungroupSelection()
    syncSelectionFromEngine()
    syncFromEngine()
  }

  /** Change le mode de transformation. La rotation est désactivée à l'étape 5 (no-op). */
  function setSelectionTransformMode(mode: 'resize' | 'rotate') {
    if (mode === 'rotate') return
    selectionTransformMode.value = mode
  }

  /** Bascule le pivot du redimensionnement entre coin opposé et centre. */
  function toggleSelectionPivotMode() {
    selectionPivotMode.value = selectionPivotMode.value === 'corner' ? 'center' : 'corner'
  }
```

- [ ] **Step 3 : Exporter le nouvel état et les actions**

Dans l'objet `return { ... }`, à la ligne des exports de sélection (~ligne 700, après `selectionHasGroup, groupSelection, ungroupSelection,`) :

```ts
    selectionHasGroup, groupSelection, ungroupSelection,
    selectionTransformMode, selectionPivotMode, setSelectionTransformMode, toggleSelectionPivotMode,
```

- [ ] **Step 4 : Vérifier la compilation**

Run: `npx vue-tsc --noEmit -p tsconfig.json`
Expected: aucune nouvelle erreur.

- [ ] **Step 5 : Commit**

```bash
git add src/store/useNoteStore.ts
git commit -m "feat(selection): état mode/pivot de transformation dans le store"
```

---

## Task 4 : Icônes de pivot

**Files:**
- Modify: `src/vue/icons.ts`

- [ ] **Step 1 : Ajouter deux icônes custom**

Dans l'objet `ICONS`, juste après l'entrée `'ungroup'` (~ligne 136), ajouter :

```ts
  'pivot-corner': {
    viewBox: '0 0 24 24',
    content: '<rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="20" cy="20" r="2.8" fill="currentColor"/>',
  },
  'pivot-center': {
    viewBox: '0 0 24 24',
    content: '<rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="2.8" fill="currentColor"/>',
  },
```

- [ ] **Step 2 : Commit**

```bash
git add src/vue/icons.ts
git commit -m "feat(icons): icônes pivot-corner / pivot-center"
```

---

## Task 5 : Barre flottante — section transformation

**Files:**
- Modify: `src/vue/components/SelectionToolbar.vue`
- Modify: `src/styles/pi-note.css`

- [ ] **Step 1 : Ajouter les computed pour l'icône / le titre du pivot**

Dans le `<script setup>` de `SelectionToolbar.vue`, après la définition de `style` (~ligne 18) :

```ts
const pivotIcon = computed(() => store.selectionPivotMode === 'corner' ? 'pivot-corner' : 'pivot-center')
const pivotTitle = computed(() =>
  store.selectionPivotMode === 'corner'
    ? 'Pivot : coin opposé (cliquer pour centrer)'
    : 'Pivot : centre (cliquer pour coin opposé)'
)
```

- [ ] **Step 2 : Insérer la section transformation + séparateur dans le template**

Dans le `<template>`, à l'intérieur de `<div class="selection-toolbar">`, AVANT le bouton `grouper` existant (`<button v-if="store.selectedIds.length >= 2" ...>`), insérer :

```html
  <div
    v-if="visible"
    class="selection-toolbar"
    :style="style"
  >
    <!-- Section transformation : mode (resize actif / rotation grisée) + toggle de pivot -->
    <button
      class="btn"
      :class="{ 'btn-active': store.selectionTransformMode === 'resize' }"
      title="Redimensionner"
      @click="store.setSelectionTransformMode('resize')"
    >
      <PiIcon icon="expand" />
    </button>
    <button
      class="btn"
      disabled
      title="Rotation (à venir)"
    >
      <PiIcon icon="rotate-right" />
    </button>
    <button
      v-if="store.selectionTransformMode === 'resize'"
      class="btn"
      :title="pivotTitle"
      @click="store.toggleSelectionPivotMode()"
    >
      <PiIcon :icon="pivotIcon" />
    </button>

    <span class="selection-toolbar-sep" />

    <!-- Section actions -->
    <button
      v-if="store.selectedIds.length >= 2"
      class="btn"
      title="Grouper la sélection"
      @click="store.groupSelection()"
    >
      <PiIcon icon="group" />
    </button>
```

(Le reste du template — boutons dégrouper / dupliquer / supprimer — est inchangé. Veiller à ne pas dupliquer le `<div class="selection-toolbar">` d'ouverture : remplacer uniquement le contenu entre l'ouverture du div et le bouton grouper.)

- [ ] **Step 3 : Ajouter le style du séparateur**

Dans `src/styles/pi-note.css`, juste après le bloc `.selection-toolbar { ... }` (qui se termine ~ligne 1759) :

```css
.selection-toolbar-sep {
  width: 1px;
  align-self: stretch;
  margin: 2px 2px;
  background: var(--pn-border);
}
```

- [ ] **Step 4 : Build de vérification**

Run: `npm run build`
Expected: build OK (sortie `dist/pi-note.*`), pas d'erreur de template.

- [ ] **Step 5 : Commit**

```bash
git add src/vue/components/SelectionToolbar.vue src/styles/pi-note.css
git commit -m "feat(selection): section transformation (mode + pivot) dans la barre flottante"
```

---

## Task 6 : NoteCanvas — geste pointer de redimensionnement

**Files:**
- Modify: `src/vue/NoteCanvas.vue`

- [ ] **Step 1 : Déclarer l'état local du geste**

Après la déclaration des variables de déplacement du lot (~ligne 74, après `let selectionPressedId: string | null = null`) :

```ts
// Déplacement du lot (outil select, glisser dans la bbox de la sélection)
let isMovingSelection = false
let selectionMoveStart = {x: 0, y: 0}
let selectionPressedId: string | null = null

// Redimensionnement du lot (outil select, glisser une poignée de coin)
let isResizingSelection = false
```

- [ ] **Step 2 : Brancher le début du geste dans `onPointerDown`**

Dans la branche `if (store.tool.tool === 'select') { ... }`, le test des poignées doit passer AVANT le test `isOverSelection` (les coins sont au bord/dans la bbox). Insérer juste après le bloc `if (event.shiftKey) { ... return }` (~ligne 239) et AVANT le bloc `if (store.selectedIds.length > 0 && engine.value.isOverSelection(...))` :

```ts
    // Poignée de coin → redimensionnement (prioritaire sur le déplacement : coins au bord de la bbox).
    if (store.selectedIds.length > 0) {
      const handle = engine.value.hitSelectionHandle(pos.x, pos.y)
      if (handle) {
        isResizingSelection = true
        store.selectionInteracting = true
        engine.value.beginSelectionScale(handle, store.selectionPivotMode)
        return
      }
    }
    // Glisser à l'intérieur de la bbox de la sélection (taille ≥ 1) → déplacer tout le lot.
    if (store.selectedIds.length > 0 && engine.value.isOverSelection(pos.x, pos.y)) {
```

- [ ] **Step 3 : Brancher la mise à jour dans `onPointerMove`**

Dans `onPointerMove`, ajouter le test du resize AVANT le test `if (isMovingSelection)` (~ligne 344) :

```ts
  if (isResizingSelection) {
    const pos = toCanvasCoords(event)
    engine.value?.updateSelectionScale(pos.x, pos.y)
    return
  }

  if (isMovingSelection) {
```

- [ ] **Step 4 : Brancher la fin du geste dans `onPointerUp`**

Dans `onPointerUp`, ajouter le test du resize AVANT le test `if (isMovingSelection)` (~ligne 421) :

```ts
  if (isResizingSelection) {
    isResizingSelection = false
    engine.value?.endSelectionScale()   // pousse l'entrée d'undo si le facteur a changé
    store.refreshSelectionBounds()       // la bbox a changé : recale la barre flottante
    store.selectionInteracting = false
    store.syncFromEngine()
    return
  }

  if (isMovingSelection) {
```

- [ ] **Step 5 : Curseurs de redimensionnement**

Dans `onPointerMove`, le bloc de gestion du curseur (~ligne 388-401). Ajouter une branche poignée AVANT la branche `isOverSelection` → `move`. Remplacer le bloc :

```ts
  if (canvasEl.value) {
    if (engine.value?.currentShape && engine.value.isOverFirstPoint(pos.x, pos.y)) {
      canvasEl.value.style.cursor = 'pointer'
    } else if (engine.value?.currentShape && engine.value.isOverLastPoint(pos.x, pos.y)) {
      canvasEl.value.style.cursor = 'pointer'
    } else if (store.tool.tool === 'select' && store.selectedIds.length && engine.value?.isOverSelection(pos.x, pos.y)) {
      canvasEl.value.style.cursor = 'move'
    } else if (store.tool.tool === 'select') {
      canvasEl.value.style.cursor = engine.value?.findShapeAt(pos.x, pos.y) ? 'pointer' : ''
    } else {
      canvasEl.value.style.cursor = ''
    }
  }
```

par :

```ts
  if (canvasEl.value) {
    const handle = store.tool.tool === 'select' && store.selectedIds.length
      ? engine.value?.hitSelectionHandle(pos.x, pos.y)
      : null
    if (engine.value?.currentShape && engine.value.isOverFirstPoint(pos.x, pos.y)) {
      canvasEl.value.style.cursor = 'pointer'
    } else if (engine.value?.currentShape && engine.value.isOverLastPoint(pos.x, pos.y)) {
      canvasEl.value.style.cursor = 'pointer'
    } else if (handle) {
      // tl/br = diagonale ↘, tr/bl = diagonale ↙
      canvasEl.value.style.cursor = (handle === 'tl' || handle === 'br') ? 'nwse-resize' : 'nesw-resize'
    } else if (store.tool.tool === 'select' && store.selectedIds.length && engine.value?.isOverSelection(pos.x, pos.y)) {
      canvasEl.value.style.cursor = 'move'
    } else if (store.tool.tool === 'select') {
      canvasEl.value.style.cursor = engine.value?.findShapeAt(pos.x, pos.y) ? 'pointer' : ''
    } else {
      canvasEl.value.style.cursor = ''
    }
  }
```

- [ ] **Step 6 : Vérifier la compilation**

Run: `npx vue-tsc --noEmit -p tsconfig.json`
Expected: aucune nouvelle erreur.

- [ ] **Step 7 : Commit**

```bash
git add src/vue/NoteCanvas.vue
git commit -m "feat(selection): geste pointer de redimensionnement + curseurs de poignée"
```

---

## Task 7 : Vérification preview (manuelle)

**Files:** aucun (vérification fonctionnelle).

- [ ] **Step 1 : Lancer le dev server**

Run: `npm run dev`
Ouvrir l'URL locale. Rafraîchir la page (éviter un état HMR périmé).

- [ ] **Step 2 : Checklist de vérification preview**

Vérifier, à présenter à l'utilisateur pour confirmation :

1. Sélectionner UN objet (clic) : 4 poignées carrées apparaissent aux coins de la bbox.
2. Sélectionner PLUSIEURS objets (marquee) : poignées aux coins de la bbox de groupe.
3. Mode pivot « coin opposé » (défaut) : tirer un coin redimensionne en ancrant le coin opposé.
4. Cliquer le toggle de pivot → « centre » : tirer un coin redimensionne symétriquement autour du centre.
5. Le facteur est uniforme (proportionnel) — pas de déformation X/Y indépendante.
6. Curseur : `nwse-resize` sur tl/br, `nesw-resize` sur tr/bl ; `move` à l'intérieur de la bbox.
7. La barre flottante affiche : [redimensionner actif | rotation grisée] | [toggle pivot] ‖ [grouper/dégrouper/dupliquer/supprimer]. Le bouton rotation est non cliquable.
8. Redimensionner un GROUPE : les enfants suivent (même pivot).
9. Undo après un redimensionnement : retour à la taille d'origine, la sélection est restaurée. Redo : ré-applique.
10. Le déplacement (glisser dans la bbox) fonctionne toujours ; tirer un coin ne déplace pas.
11. Recharger la page après redimensionnement : la taille modifiée persiste.

- [ ] **Step 3 : Attendre la confirmation explicite de l'utilisateur** (ne pas cocher sans « oui »).

---

## Task 8 : Documentation et mémoire

**Files:**
- Modify: `.claude/docs/pinote.md`
- Modify: `C:\Users\basil\.claude\projects\C--websites-PiNote\memory\project_selection_multiple.md`

- [ ] **Step 1 : Mettre à jour `.claude/docs/pinote.md`**

Ajouter, dans la section sélection multiple, une note : redimensionnement de la sélection par poignées de coin (`scale(factor, pivot)`), pivot commutable (coin opposé / centre) via la barre flottante, geste tactile sans clavier, annulable via l'entrée d'historique `{type:'scale', ids, factor, pivot}`. Sélecteur de mode resize/rotation posé (rotation grisée, reportée).

- [ ] **Step 2 : Mettre à jour la mémoire projet**

Marquer l'étape 5 comme terminée dans `project_selection_multiple.md` (avancement + ordre), et positionner la prochaine étape sur 6 (Panneau Navigation).

- [ ] **Step 3 : Commit**

```bash
git add .claude/docs/pinote.md
git commit -m "docs(selection): redimensionnement de la sélection (étape 5)"
```

---

## Self-Review (effectué à l'écriture)

- **Couverture spec §4/§5/§6/§8 :** `scale` autour d'un pivot commun (Task 2, déjà sur les shapes) ✓ ; poignées de coin + pivot coin opposé/centre (Task 1+2+6) ✓ ; pas de poignée centrale ni d'Alt, toggle tactile (Task 3+5) ✓ ; sélecteur de mode resize/rotation avec rotation grisée (Task 5) ✓ ; sections séparées (Task 5) ✓ ; undo `scale` (Task 2) ✓.
- **Cohérence des types :** `ResizeHandle` / `PivotMode` définis dans `selection-scale.ts` (Task 1), importés dans Engine (Task 2). `beginSelectionScale(handle, pivotMode)` appelé avec `store.selectionPivotMode` (Task 6) typé `'corner' | 'center'` = `PivotMode` ✓. `hitSelectionHandle` renvoie `ResizeHandle | null`, consommé par les curseurs (Task 6) ✓.
- **Placeholders :** aucun — tout le code est fourni.
- **Risque connu :** l'ordre des branches dans `onPointerDown`/`onPointerMove`/`onPointerUp` est critique (resize avant move avant marquee) — explicité à chaque étape.
- **Contrainte de test :** l'Engine nécessite le DOM (indisponible en node) → seul le helper pur `selection-scale.ts` est testé unitairement ; le reste est vérifié en preview (Task 7), conforme à la stratégie des phases précédentes.
