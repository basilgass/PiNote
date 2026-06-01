# Phase 2 — Déplacement de la sélection + bbox de groupe Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permettre de déplacer toute la sélection d'un coup (translate du lot) en glissant à l'intérieur de sa bounding box, et afficher la **bbox de groupe** (union des bounds des objets sélectionnés) avec une poignée de déplacement sur l'overlay.

**Architecture :** Un helper pur `unionBounds(shapes, ids)` calcule la bbox de groupe (testable). L'Engine expose `getSelectionBounds()`, `translateSelection(dx, dy)` et `isOverSelection(x, y)`. Le rendu de la sélection multiple gagne la bbox de groupe + une poignée de déplacement ✛ (poignée factorisée via `_drawMoveHandle`, partagée avec la sélection unique). Côté `NoteCanvas`, glisser à l'intérieur de la bbox de la sélection (taille ≥ 1, sans Shift) déplace tout le lot ; un clic sans glissé sur un objet du lot réduit la sélection à cet objet.

**Tech Stack :** TypeScript, Vue 3 + Pinia, Vitest (test pur pour `unionBounds`), Canvas 2D. Vérification UI via `npm run build` + preview (l'Engine n'est pas instanciable en test : pas de DOM).

**Référence design :** `.claude/docs/specs/2026-06-01-selection-multiple-design.md` (§5 overlay de sélection, §4 translate). Étape 2 du tableau « Découpage ».

**Pré-requis :** Phase 1 mergée (`_selection: Set`, `pickShapesInRect`, marquee, geste select clic/Shift+clic). Ce plan s'appuie dessus.

**Périmètre Phase 2 (et ce qui est explicitement reporté) :**
- ✅ bbox de groupe (union) sur l'overlay + poignée de déplacement, `translateSelection`, glisser-pour-déplacer-le-lot, clic-sans-glissé-réduit-à-un-objet.
- ⛔ **Poignées de coin → redimensionnement (`scale`)** → Phase 6. Aucune poignée de coin dessinée ici.
- ⛔ Barre flottante supprimer/dupliquer (Phase 3), couleur commune (Phase 4), `Group` (Phase 5), panneau Navigation (Phase 7).
- ⛔ **Undo du déplacement** : non couvert (cohérent avec le déplacement mono actuel via `moveShape`, lui-même non annulable). À traiter globalement plus tard.

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/selection-pick.ts` | Ajoute `unionBounds(shapes, ids)` (bbox de groupe, pur) | Modifier |
| `tests/core/selection-pick.test.ts` | Tests de `unionBounds` | Modifier |
| `src/core/Engine.ts` | `getSelectionBounds`/`translateSelection`/`isOverSelection` + rendu bbox de groupe (`_drawMultiSelection`, `_drawMoveHandle`) | Modifier |
| `src/vue/NoteCanvas.vue` | Geste « glisser dans la sélection → déplacer le lot » | Modifier |
| `.claude/docs/pinote.md` | Note bbox de groupe + déplacement du lot | Modifier |

---

## Task 1: Helper pur `unionBounds`

**Files:**
- Modify: `src/core/selection-pick.ts`
- Test: `tests/core/selection-pick.test.ts`

- [ ] **Step 1: Ajouter les tests qui échouent**

Ajouter à la fin de `tests/core/selection-pick.test.ts` :

```typescript
import {unionBounds} from '../../src/core/selection-pick'

describe('unionBounds', () => {
  it('retourne l\'union des bounds des shapes sélectionnées (ids fournis)', () => {
    const a = new Segment({x1: 0, y1: 0, x2: 10, y2: 0}, {id: 'a'})
    const b = new Segment({x1: 0, y1: 20, x2: 30, y2: 20}, {id: 'b'})
    const c = new Segment({x1: 100, y1: 100, x2: 200, y2: 200}, {id: 'c'})
    const u = unionBounds([a, b, c], ['a', 'b'])!
    const ba = a.getBounds()!, bb = b.getBounds()!
    expect(u.minX).toBeCloseTo(Math.min(ba.minX, bb.minX))
    expect(u.minY).toBeCloseTo(Math.min(ba.minY, bb.minY))
    expect(u.maxX).toBeCloseTo(Math.max(ba.maxX, bb.maxX))
    expect(u.maxY).toBeCloseTo(Math.max(ba.maxY, bb.maxY))
  })

  it('accepte un Set d\'ids', () => {
    const a = new Segment({x1: 0, y1: 0, x2: 10, y2: 0}, {id: 'a'})
    expect(unionBounds([a], new Set(['a']))).not.toBeNull()
  })

  it('retourne null si aucun id ne correspond', () => {
    const a = new Segment({x1: 0, y1: 0, x2: 10, y2: 0}, {id: 'a'})
    expect(unionBounds([a], ['x'])).toBeNull()
  })
})
```

- [ ] **Step 2: Lancer les tests pour vérifier qu'ils échouent**

Run: `npx vitest run tests/core/selection-pick.test.ts`
Expected: FAIL — `unionBounds` n'est pas exporté.

- [ ] **Step 3: Écrire l'implémentation**

Ajouter à la fin de `src/core/selection-pick.ts` :

```typescript
/**
 * Union des bounding boxes des shapes dont l'id figure dans `ids`.
 * Retourne null si aucune shape correspondante n'a de bounds. Pur (pas de DOM).
 */
export function unionBounds(shapes: readonly Adaptable[], ids: Iterable<string>): Bounds | null {
    const idSet = ids instanceof Set ? ids : new Set(ids)
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const s of shapes) {
        if (!idSet.has(s.id)) continue
        const b = s.getBounds()
        if (!b) continue
        if (b.minX < minX) minX = b.minX
        if (b.minY < minY) minY = b.minY
        if (b.maxX > maxX) maxX = b.maxX
        if (b.maxY > maxY) maxY = b.maxY
    }
    if (!isFinite(minX)) return null
    return {minX, minY, maxX, maxY}
}
```

- [ ] **Step 4: Lancer les tests pour vérifier qu'ils passent**

Run: `npx vitest run tests/core/selection-pick.test.ts`
Expected: PASS (7 tests : 4 de `pickShapesInRect` + 3 de `unionBounds`).

- [ ] **Step 5: Commit**

```bash
git add src/core/selection-pick.ts tests/core/selection-pick.test.ts
git commit -m "feat(selection): helper pur unionBounds (bbox de groupe)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 2: Engine — bbox de groupe, translate du lot, rendu

**Files:**
- Modify: `src/core/Engine.ts`

- [ ] **Step 1: Importer `unionBounds`**

Remplacer la ligne d'import du helper :

```typescript
import {pickShapesInRect} from "@core/selection-pick"
```

par :

```typescript
import {pickShapesInRect, unionBounds} from "@core/selection-pick"
```

- [ ] **Step 2: Ajouter `getSelectionBounds`, `translateSelection`, `isOverSelection`**

Dans `src/core/Engine.ts`, juste après la méthode `isSelected(id)` (elle finit par `return this._selection.has(id)` suivi de `}`), ajouter :

```typescript
    /** Bounding box de groupe (union des bounds des éléments sélectionnés), ou null si vide. */
    getSelectionBounds(): Bounds | null {
        return unionBounds(this._shapes, this._selection)
    }

    /** Translate tous les éléments sélectionnés du même vecteur. */
    translateSelection(dx: number, dy: number) {
        for (const id of this._selection) {
            const shape = this._shapes.find(s => s.id === id)
            if (shape) shape.translate(dx, dy)
        }
        this._markGeometryDirty()
        this.draw()
    }

    /** Le point (coords monde) est-il dans la bbox de groupe (+ padding visible) ? */
    isOverSelection(x: number, y: number): boolean {
        const b = this.getSelectionBounds()
        if (!b) return false
        const pad = Engine.HIT.SELECTION_PAD_PX / this._viewTransform.scale
        return x >= b.minX - pad && x <= b.maxX + pad && y >= b.minY - pad && y <= b.maxY + pad
    }
```

- [ ] **Step 3: Extraire `_drawMoveHandle`**

Dans `_drawSingleSelection`, remplacer le bloc inline de la poignée de déplacement :

```typescript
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
```

par :

```typescript
        // Handle de déplacement (coin haut-gauche) — croix ✛
        this._drawMoveHandle(ctx, x, y, scale)
```

Puis ajouter la méthode `_drawMoveHandle` juste après `_outlineShapes` (avant `_drawSingleSelection`) :

```typescript
    /** Poignée ronde de déplacement (croix ✛) centrée en (hx, hy). Le ctx doit être transformé. */
    private _drawMoveHandle(ctx: CanvasRenderingContext2D, hx: number, hy: number, scale: number) {
        const hr = Engine.HIT.HANDLE_RADIUS_PX / scale
        ctx.fillStyle = Engine.COLORS.SELECTION
        ctx.beginPath()
        ctx.arc(hx, hy, hr, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = 'white'
        ctx.lineWidth = 1.5 / scale
        ctx.beginPath()
        ctx.moveTo(hx - 3.5 / scale, hy)
        ctx.lineTo(hx + 3.5 / scale, hy)
        ctx.moveTo(hx, hy - 3.5 / scale)
        ctx.lineTo(hx, hy + 3.5 / scale)
        ctx.stroke()
    }
```

(Le `const hr` restant en tête de `_drawSingleSelection` sert encore aux poignées duplicate/delete — ne pas le supprimer.)

- [ ] **Step 4: Ajouter `_drawMultiSelection` et la brancher**

Dans `_drawSelectionOverlay`, remplacer la branche multi-sélection :

```typescript
        // Sélection multiple : contour pointillé par objet (bbox de groupe + handles → Phase 2).
        const {x: tx, y: ty, scale} = this._viewTransform
        const ctx = this.overlay.ctx
        ctx.save()
        ctx.translate(tx, ty)
        ctx.scale(scale, scale)
        this._outlineShapes(ctx, this._selection, scale)
        ctx.restore()
    }
```

par :

```typescript
        // Sélection multiple : contour par objet + bbox de groupe + poignée de déplacement.
        this._drawMultiSelection()
    }

    /** Rendu de la sélection multiple : contours par objet + bbox de groupe + poignée ✛. */
    private _drawMultiSelection() {
        const bounds = this.getSelectionBounds()
        if (!bounds) return
        const {x: tx, y: ty, scale} = this._viewTransform
        const ctx = this.overlay.ctx
        ctx.save()
        ctx.translate(tx, ty)
        ctx.scale(scale, scale)
        // Contours individuels (plus fins, pour montrer ce qui est inclus).
        this._outlineShapes(ctx, this._selection, scale)
        // Bbox de groupe.
        const pad = Engine.HIT.SELECTION_PAD_PX / scale
        const x = bounds.minX - pad
        const y = bounds.minY - pad
        const w = bounds.maxX - bounds.minX + pad * 2
        const h = bounds.maxY - bounds.minY + pad * 2
        ctx.strokeStyle = Engine.COLORS.SELECTION
        ctx.lineWidth = 1.5 / scale
        ctx.setLineDash([])
        ctx.strokeRect(x, y, w, h)
        // Poignée de déplacement (coin haut-gauche de la bbox de groupe).
        this._drawMoveHandle(ctx, x, y, scale)
        ctx.restore()
    }
```

- [ ] **Step 5: Vérifier la compilation**

Run: `npx vue-tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS"`
Expected: uniquement les 4 erreurs pré-existantes (3 × `controls/*.vue` import `'../../types'`, 1 × `Engine.ts` `addPoint` sans `pressure`). Aucune erreur nouvelle mentionnant `getSelectionBounds`, `translateSelection`, `isOverSelection`, `_drawMultiSelection` ou `_drawMoveHandle`.

- [ ] **Step 6: Commit**

```bash
git add src/core/Engine.ts
git commit -m "feat(selection): bbox de groupe + translateSelection + isOverSelection

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 3: NoteCanvas — déplacer le lot en glissant dans la bbox

**Files:**
- Modify: `src/vue/NoteCanvas.vue`

- [ ] **Step 1: Ajouter l'état local du déplacement de sélection**

Après le bloc « Marquee » (les variables `isMarqueeing` / `marqueeStart` / `marqueeAdditive`), ajouter :

```typescript
// Déplacement du lot (outil select, glisser dans la bbox de la sélection)
let isMovingSelection = false
let selectionMoveStart = {x: 0, y: 0}
let selectionPressedId: string | null = null
```

- [ ] **Step 2: Insérer la détection « glisser dans la sélection » dans `onPointerDown`**

Dans la branche `if (store.tool.tool === 'select') { ... }`, remplacer :

```typescript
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
```

par :

```typescript
    // Glisser à l'intérieur de la bbox de la sélection (taille ≥ 1) → déplacer tout le lot.
    if (store.selectedIds.length > 0 && engine.value.isOverSelection(pos.x, pos.y)) {
      isMovingSelection = true
      selectionMoveStart = pos
      movePrevPos = pos
      selectionPressedId = id              // pour réduire à un objet si clic sans glissé
      return
    }
    if (id) {
      store.highlightShape(id)             // sélection unique (remplace)
      return
    }
```

- [ ] **Step 3: Gérer le déplacement du lot dans `onPointerMove`**

Dans `onPointerMove`, juste avant le bloc `if (isMarqueeing) { ... }`, ajouter :

```typescript
  if (isMovingSelection) {
    const pos = toCanvasCoords(event)
    engine.value?.translateSelection(pos.x - movePrevPos.x, pos.y - movePrevPos.y)
    movePrevPos = pos
    return
  }
```

- [ ] **Step 4: Finaliser le déplacement du lot dans `onPointerUp`**

Dans `onPointerUp`, juste avant le bloc `if (isMarqueeing) { ... }`, ajouter :

```typescript
  if (isMovingSelection) {
    isMovingSelection = false
    const pos = toCanvasCoords(event)
    const movedPx = Math.hypot(pos.x - selectionMoveStart.x, pos.y - selectionMoveStart.y) * transform.scale
    if (movedPx <= 4 && selectionPressedId) {
      // Clic sans glissé sur un objet du lot → réduit la sélection à cet objet.
      store.highlightShape(selectionPressedId)
    } else if (movedPx > 4) {
      engine.value?.saveLocal()
    }
    selectionPressedId = null
    store.syncFromEngine()
    return
  }
```

- [ ] **Step 5: Vérifier la compilation et le build**

Run: `npx vue-tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS"`
Expected: uniquement les 4 erreurs pré-existantes (cf. Task 2 step 5). Aucune nouvelle.

Run: `npm run build`
Expected: build réussi (dist régénéré).

- [ ] **Step 6: Commit**

```bash
git add src/vue/NoteCanvas.vue dist/pi-note.js dist/pi-note.umd.cjs
git commit -m "feat(selection): déplacer le lot en glissant dans la bbox (NoteCanvas)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 4: Vérification preview + documentation

**Files:**
- Modify: `.claude/docs/pinote.md`

- [ ] **Step 1: Vérifier le comportement en preview**

Run: `npm run dev` (ou preview du build), outil **select**, puis vérifier :
1. Sélectionner plusieurs objets (marquee) → une **bbox de groupe** englobante apparaît, avec une poignée ✛ au coin haut-gauche, en plus des contours par objet.
2. **Glisser à l'intérieur de la bbox** → tous les objets sélectionnés se déplacent ensemble ; la bbox suit.
3. Relâcher → la position est sauvegardée (recharger la page conserve les nouvelles positions).
4. **Clic sans glissé sur un objet du lot** → la sélection se réduit à ce seul objet (bbox + 3 handles mono).
5. Clic sans glissé dans la bbox mais hors de tout objet → la sélection multiple est conservée (pas de désélection).
6. Glisser/clic **hors** de la bbox → marquee / désélection (comportement Phase 1 inchangé).
7. Sélection unique : glisser sur l'objet le déplace ; les handles move/duplicate/delete fonctionnent toujours.

Expected: tous les points OK. (Vérification manuelle — Engine non testable unitairement.)

- [ ] **Step 2: Documenter la bbox de groupe + le déplacement du lot**

Dans `.claude/docs/pinote.md`, compléter la note « Sélection multiple (Phase 1) » avec un paragraphe Phase 2 :

```
**Déplacement de la sélection (Phase 2) :** `getSelectionBounds()` = union des bounds des éléments sélectionnés (`unionBounds` dans `src/core/selection-pick.ts`). `isOverSelection(x, y)` teste l'appartenance à cette bbox (+ padding). `translateSelection(dx, dy)` déplace tout le lot. Rendu multi (`_drawMultiSelection`) : contours par objet + bbox de groupe + poignée de déplacement ✛ (poignée factorisée `_drawMoveHandle`, partagée avec la sélection unique). Geste (`NoteCanvas`) : glisser dans la bbox (taille ≥ 1, sans Shift) → déplace le lot ; clic sans glissé sur un objet du lot → réduit à cet objet. Poignées de coin → `scale` reportées en Phase 6. Déplacement non annulable (parité avec `moveShape` mono).
```

- [ ] **Step 3: Commit**

```bash
git add .claude/docs/pinote.md
git commit -m "docs(selection): bbox de groupe + déplacement du lot (Phase 2)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Auto-revue (effectuée)

**1. Couverture de la spec (étape 2 du découpage) :**
- « Déplacement de la sélection (translate du lot) » → `translateSelection` + geste glisser-dans-bbox (Tasks 2-3). ✓
- « bbox overlay » → `getSelectionBounds` + `_drawMultiSelection` (bbox de groupe + poignée) (Task 2). ✓
- §5 « glisser l'intérieur / la poignée move = translate » → `isOverSelection` + `isMovingSelection` (Task 3). ✓
- §5 « glisser un coin = scale » → **reporté Phase 6** (noté ; aucune poignée de coin dessinée). ✓
- §4 translate du lot autour d'un même vecteur → `translateSelection` applique le même `(dx, dy)` à chaque élément. ✓

**2. Placeholders :** aucun. Chaque step de code est complet ; seul Task 4 step 1 est une vérification manuelle (par nature non automatisable).

**3. Cohérence des types/noms :** `unionBounds(shapes, ids)` défini Task 1, utilisé par `getSelectionBounds` Task 2. `getSelectionBounds`/`translateSelection`/`isOverSelection`/`_drawMultiSelection`/`_drawMoveHandle` cohérents entre Engine (Task 2) et NoteCanvas (Task 3, appelle `engine.isOverSelection`/`engine.translateSelection`). `isMovingSelection`/`selectionMoveStart`/`selectionPressedId` cohérents entre les 3 handlers (Task 3). `Bounds` (`{minX,minY,maxX,maxY}`) homogène. Le seuil `movedPx > 4` réutilise la même convention que le marquee (Phase 1).

## Hors-scope (phases suivantes)

- Phase 3 : barre flottante (supprimer / dupliquer le lot).
- Phase 4 : couleur commune.
- Phase 5 : `Group` (Composite) + sérialisation + undo group/ungroup.
- Phase 6 : redimensionnement (poignées de coin → `scale`), avec pivot = coin opposé.
- Phase 7 : panneau Navigation.
- Undo/redo du déplacement (et du déplacement mono existant) : chantier transverse non planifié ici.
