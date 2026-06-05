# Phase 3 — Barre flottante (supprimer + dupliquer) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Afficher une **barre d'actions flottante** au-dessus de la bounding box de la sélection (coordonnées écran) avec deux actions rapides — **dupliquer** et **supprimer** le lot — opérant sur toute la sélection (mono ou multi), annulables en une étape.

**Architecture :** L'Engine gagne `deleteSelection()` et `duplicateSelection()`, annulables via une nouvelle entrée d'historique générique `{type:'bulk', before, after}` (gérée par les branches `else` déjà génériques de `undo`/`redo`). Le store expose la bbox de sélection en monde (`selectionBounds`), la translation de vue (`viewX`/`viewY`, en plus de `viewScale`) et un drapeau `selectionInteracting` (masque la barre pendant un glissé). Un nouveau composant `SelectionToolbar.vue` se positionne en coordonnées écran (projection monde→écran) au-dessus de la bbox et appelle les actions du store. Tous les styles vont dans `src/styles/pi-note.css` (zéro `<style>` dans le `.vue`).

**Tech Stack :** TypeScript, Vue 3 + Pinia, Canvas 2D. Vérification via `npm run build` + preview (Engine non testable unitairement : pas de DOM ; pas de nouvelle logique pure à tester — les helpers `pickShapesInRect`/`unionBounds` sont déjà couverts).

**Référence design :** `.claude/docs/specs/2026-06-01-selection-multiple-design.md` (§6 barre flottante, §8 undo). Étape 3 du tableau « Découpage ».

**Pré-requis :** Phases 1 et 2 mergées (`_selection: Set`, `getSelectionBounds`, store `selectedIds`/`syncSelectionFromEngine`, `viewScale`).

**Périmètre Phase 3 (et ce qui est explicitement reporté) :**
- ✅ `deleteSelection`/`duplicateSelection` (Engine + store, annulables), composant `SelectionToolbar.vue` (dupliquer + supprimer), positionnement écran, icône `clone`, styles.
- ⛔ Boutons **grouper / dégrouper** dans la barre → Phase 5 (nécessite `Group`).
- ⛔ Couleur commune (Phase 4), panneau Propriétés multi (Phase 4), redimensionnement (Phase 6), panneau Navigation (Phase 7).
- Décision : la barre apparaît pour **toute sélection non vide** (mono comprise, conformément à la spec §6). Elle est centrée **au-dessus** de la bbox, donc n'entre pas en conflit visuel avec les 3 handles de la sélection unique (coin haut-gauche).

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/Engine.ts` | `deleteSelection`/`duplicateSelection` + entrée d'historique `bulk` | Modifier |
| `src/store/useNoteStore.ts` | `viewX`/`viewY`, `selectionBounds`, `selectionInteracting`, actions delete/duplicate, `refreshSelectionBounds` | Modifier |
| `src/vue/icons.ts` | Ajoute l'icône `clone` | Modifier |
| `src/styles/pi-note.css` | Styles `.selection-toolbar` | Modifier |
| `src/vue/components/SelectionToolbar.vue` | Barre flottante (dupliquer + supprimer) | **Créer** |
| `src/vue/NoteCanvas.vue` | Expose `viewX`/`viewY`, drapeau `selectionInteracting`, rend la barre | Modifier |
| `.claude/docs/pinote.md` | Note barre flottante | Modifier |

**Note build-green :** la barre (`SelectionToolbar.vue`) et ses dépendances (store, icône, CSS) sont créées (Tasks 1-3) **avant** que `NoteCanvas` ne l'importe (Task 4), pour que le projet compile à chaque étape.

---

## Task 1: Engine — `deleteSelection` / `duplicateSelection` (annulables)

**Files:**
- Modify: `src/core/Engine.ts`

- [ ] **Step 1: Ajouter le type d'entrée d'historique `bulk`**

Remplacer la définition de `HistoryEntry` :

```typescript
/** Entrée d'historique pour undo/redo. */
type HistoryEntry =
    | { type: 'add'; shape: Adaptable }
    | { type: 'erase'; before: Adaptable[]; after: Adaptable[] }
```

par :

```typescript
/** Entrée d'historique pour undo/redo. */
type HistoryEntry =
    | { type: 'add'; shape: Adaptable }
    | { type: 'erase'; before: Adaptable[]; after: Adaptable[] }
    | { type: 'bulk'; before: Adaptable[]; after: Adaptable[] }
```

(Les branches `else` de `undo()` et `redo()` traitent déjà génériquement `before`/`after` : aucune autre modification de l'undo/redo n'est nécessaire.)

- [ ] **Step 2: Ajouter `deleteSelection` et `duplicateSelection`**

Juste après la méthode `isOverSelection` (Phase 2), ajouter :

```typescript
    /** Supprime tous les éléments sélectionnés (annulable en une étape). */
    deleteSelection() {
        if (this._selection.size === 0) return
        const before = this._shapes.slice()
        this._shapes = this._shapes.filter(s => !this._selection.has(s.id))
        this._selection.clear()
        this._history.push({type: 'bulk', before, after: this._shapes.slice()})
        this._redoStack = []
        this._markGeometryDirty()
        this.draw()
        this._safeSave()
    }

    /** Duplique tous les éléments sélectionnés (décalés de 15px), puis sélectionne les copies. Annulable. */
    duplicateSelection() {
        if (this._selection.size === 0) return
        const before = this._shapes.slice()
        const clones: Adaptable[] = []
        for (const id of this._selection) {
            const shape = this._shapes.find(s => s.id === id)
            if (!shape) continue
            // JSON.parse/stringify garantit une copie profonde (pas de références partagées)
            const json = JSON.parse(JSON.stringify(shape.toJSON()))
            delete json.options.id   // force new ID
            json.options.hidden = false
            const clone = ShapeFactory.fromJSON(json)
            if (!clone) continue
            clone.translate(15, 15)
            clones.push(clone)
        }
        if (clones.length === 0) return
        this._shapes.push(...clones)
        this._selection = new Set(clones.map(c => c.id))
        this._history.push({type: 'bulk', before, after: this._shapes.slice()})
        this._redoStack = []
        this._markGeometryDirty()
        this.draw()
        this._safeSave()
    }
```

- [ ] **Step 3: Vérifier la compilation**

Run: `npx vue-tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS"`
Expected: uniquement les 4 erreurs pré-existantes (3 × `controls/*.vue` import `'../../types'`, 1 × `Engine.ts` `addPoint` sans `pressure`). Aucune nouvelle.

- [ ] **Step 4: Commit**

```bash
git add src/core/Engine.ts
git commit -m "feat(selection): deleteSelection + duplicateSelection (annulables, history bulk)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 2: Store — bbox réactive, vue, drapeau d'interaction, actions

**Files:**
- Modify: `src/store/useNoteStore.ts`

- [ ] **Step 1: Importer le type `Bounds`**

Après la ligne `import type {Adaptable, ShapePatch} from '../shapes/Adaptable'`, ajouter :

```typescript
import type {Bounds} from '../shapes/GeometryTypes'
```

- [ ] **Step 2: Ajouter `viewX` / `viewY`**

Juste après la ligne `const viewScale = ref(1)`, ajouter :

```typescript
  /** Translation de vue (pan) en pixels écran, synchronisée par NoteCanvas. */
  const viewX = ref(0)
  const viewY = ref(0)
```

- [ ] **Step 3: Ajouter `selectionBounds` et `selectionInteracting`**

Juste après la ligne `const selectedIds = ref<string[]>([])`, ajouter :

```typescript
  /** Bbox de groupe (coords monde) de la sélection, ou null. Source : Engine. */
  const selectionBounds = ref<Bounds | null>(null)
  /** Vrai pendant un glissé select (marquee/déplacement) : masque la barre flottante. */
  const selectionInteracting = ref(false)
```

- [ ] **Step 4: Ajouter `refreshSelectionBounds` et l'appeler dans `syncSelectionFromEngine`**

Remplacer `syncSelectionFromEngine` :

```typescript
  /** Resynchronise selectedIds + selectedShapeId depuis l'état de l'engine. */
  function syncSelectionFromEngine() {
    const ids = engine.value?.selectedIds ?? []
    selectedIds.value = ids
    selectedShapeId.value = ids.length === 1 ? ids[0] : null
  }
```

par :

```typescript
  /** Recalcule la bbox de groupe (coords monde) depuis l'engine. */
  function refreshSelectionBounds() {
    selectionBounds.value = engine.value?.getSelectionBounds() ?? null
  }

  /** Resynchronise selectedIds + selectedShapeId + bbox depuis l'état de l'engine. */
  function syncSelectionFromEngine() {
    const ids = engine.value?.selectedIds ?? []
    selectedIds.value = ids
    selectedShapeId.value = ids.length === 1 ? ids[0] : null
    refreshSelectionBounds()
  }
```

- [ ] **Step 5: Ajouter les actions `deleteSelection` / `duplicateSelection`**

Juste après la fonction `selectMany` (Phase 1), ajouter :

```typescript
  /** Supprime tous les objets sélectionnés (annulable). */
  function deleteSelection() {
    engine.value?.deleteSelection()
    syncSelectionFromEngine()
    syncFromEngine()
  }

  /** Duplique tous les objets sélectionnés (annulable) ; les copies deviennent la sélection. */
  function duplicateSelection() {
    engine.value?.duplicateSelection()
    syncSelectionFromEngine()
    syncFromEngine()
  }
```

- [ ] **Step 6: Exporter les nouveaux membres**

Dans l'objet `return { ... }`, remplacer la ligne `// Zoom` et celle qui suit :

```typescript
    // Zoom
    zoomIn, zoomOut, resetView, fitView, viewScale, setZoom, toggleFitReset,
```

par :

```typescript
    // Zoom / vue
    zoomIn, zoomOut, resetView, fitView, viewScale, viewX, viewY, setZoom, toggleFitReset,
```

Et remplacer la ligne des formes :

```typescript
    clearSelection, toggleInSelection, selectMany,
```

par :

```typescript
    clearSelection, toggleInSelection, selectMany,
    selectionBounds, selectionInteracting, refreshSelectionBounds,
    deleteSelection, duplicateSelection,
```

- [ ] **Step 7: Vérifier la compilation**

Run: `npx vue-tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS"`
Expected: uniquement les 4 erreurs pré-existantes. Aucune nouvelle.

- [ ] **Step 8: Commit**

```bash
git add src/store/useNoteStore.ts
git commit -m "feat(selection): store expose selectionBounds/viewX/viewY + actions delete/duplicate

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 3: Composant `SelectionToolbar.vue` + icône + styles

**Files:**
- Modify: `src/vue/icons.ts`
- Modify: `src/styles/pi-note.css`
- Create: `src/vue/components/SelectionToolbar.vue`

- [ ] **Step 1: Ajouter l'icône `clone`**

Dans `src/vue/icons.ts`, juste après l'entrée `'trash-can': { ... },`, ajouter :

```typescript
  'clone': {
    viewBox: '0 0 512 512',
    content: '<path d="M64 464l224 0c8.8 0 16-7.2 16-16l0-64 48 0 0 64c0 35.3-28.7 64-64 64L64 512c-35.3 0-64-28.7-64-64L0 224c0-35.3 28.7-64 64-64l64 0 0 48-64 0c-8.8 0-16 7.2-16 16l0 224c0 8.8 7.2 16 16 16zM224 304l224 0c8.8 0 16-7.2 16-16l0-224c0-8.8-7.2-16-16-16L224 48c-8.8 0-16 7.2-16 16l0 224c0 8.8 7.2 16 16 16zm-64-16l0-224c0-35.3 28.7-64 64-64L448 0c35.3 0 64 28.7 64 64l0 224c0 35.3-28.7 64-64 64l-224 0c-35.3 0-64-28.7-64-64z"/>',
  },
```

- [ ] **Step 2: Ajouter les styles `.selection-toolbar`**

À la fin de `src/styles/pi-note.css`, ajouter :

```css
/* ── Barre flottante de sélection (Phase 3) ───────────────────────────────── */
.selection-toolbar {
  position: absolute;
  z-index: 50;
  display: flex;
  gap: 4px;
  padding: 4px;
  background: var(--pn-bg);
  border: 1px solid var(--pn-border);
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
  /* Ancré au point (left, top) = centre du bord supérieur de la bbox → centré au-dessus. */
  transform: translate(-50%, calc(-100% - 8px));
  pointer-events: auto;
}
```

- [ ] **Step 3: Créer le composant `SelectionToolbar.vue`**

Créer `src/vue/components/SelectionToolbar.vue` :

```vue
<script lang="ts" setup>
import {computed} from 'vue'
import {useNoteStore} from '../../store/useNoteStore'
import PiIcon from './PiIcon.vue'

const store = useNoteStore()

/** Visible quand la sélection est non vide et qu'aucun glissé n'est en cours. */
const visible = computed(() => store.selectionBounds !== null && !store.selectionInteracting)

/** Position écran : centre du bord supérieur de la bbox (projection monde→écran). */
const style = computed(() => {
  const b = store.selectionBounds
  if (!b) return {}
  const left = (b.minX + b.maxX) / 2 * store.viewScale + store.viewX
  const top = b.minY * store.viewScale + store.viewY
  return {left: `${left}px`, top: `${top}px`}
})
</script>

<template>
  <div
    v-if="visible"
    class="selection-toolbar"
    :style="style"
  >
    <button
      class="btn"
      title="Dupliquer la sélection"
      @click="store.duplicateSelection()"
    >
      <PiIcon icon="clone" />
    </button>
    <button
      class="btn"
      title="Supprimer la sélection"
      @click="store.deleteSelection()"
    >
      <PiIcon icon="trash-can" />
    </button>
  </div>
</template>
```

- [ ] **Step 4: Vérifier la compilation**

Run: `npx vue-tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS"`
Expected: uniquement les 4 erreurs pré-existantes. Aucune nouvelle (le composant n'est pas encore importé, mais doit compiler seul).

- [ ] **Step 5: Commit**

```bash
git add src/vue/icons.ts src/styles/pi-note.css src/vue/components/SelectionToolbar.vue
git commit -m "feat(selection): composant SelectionToolbar + icône clone + styles

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 4: NoteCanvas — exposer la vue, le drapeau d'interaction, rendre la barre

**Files:**
- Modify: `src/vue/NoteCanvas.vue`

- [ ] **Step 1: Importer le composant**

Après la ligne `import PointerStatus from '@pi-vue/components/PointerStatus.vue'`, ajouter :

```typescript
import SelectionToolbar from '@pi-vue/components/SelectionToolbar.vue'
```

- [ ] **Step 2: Synchroniser `viewX`/`viewY` dans `onTransformChange`**

Remplacer le callback `onTransformChange` :

```typescript
  onTransformChange: () => {
    store.viewScale = transform.scale
    store.engine?.setViewTransform(transform.x, transform.y, transform.scale)
    store.engine?.draw()
  },
```

par :

```typescript
  onTransformChange: () => {
    store.viewScale = transform.scale
    store.viewX = transform.x
    store.viewY = transform.y
    store.engine?.setViewTransform(transform.x, transform.y, transform.scale)
    store.engine?.draw()
  },
```

- [ ] **Step 3: Lever le drapeau `selectionInteracting` au démarrage d'un glissé**

Dans `onPointerDown`, branche `if (store.tool.tool === 'select')`, dans le bloc « glisser dans la bbox » (déplacement du lot), remplacer :

```typescript
    // Glisser à l'intérieur de la bbox de la sélection (taille ≥ 1) → déplacer tout le lot.
    if (store.selectedIds.length > 0 && engine.value.isOverSelection(pos.x, pos.y)) {
      isMovingSelection = true
      selectionMoveStart = pos
      movePrevPos = pos
      selectionPressedId = id              // pour réduire à un objet si clic sans glissé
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
      store.selectionInteracting = true
      return
    }
```

Toujours dans la branche select, remplacer le bloc Shift et le bloc marquee final pour lever le drapeau aux deux amorces de marquee :

```typescript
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
```

par :

```typescript
    if (event.shiftKey) {
      if (id) {
        store.toggleInSelection(id)        // Shift+clic objet : ajoute/retire
      } else {
        isMarqueeing = true                // Shift+glisser vide : marquee additif
        marqueeStart = pos
        marqueeAdditive = true
        store.selectionInteracting = true
      }
      return
    }
```

et :

```typescript
    // Clic/glisser sur le vide : amorce un marquee (la désélection se fait au pointerup si pas de glissé)
    isMarqueeing = true
    marqueeStart = pos
    marqueeAdditive = false
    return
  }
```

par :

```typescript
    // Clic/glisser sur le vide : amorce un marquee (la désélection se fait au pointerup si pas de glissé)
    isMarqueeing = true
    marqueeStart = pos
    marqueeAdditive = false
    store.selectionInteracting = true
    return
  }
```

- [ ] **Step 4: Baisser le drapeau à la fin du glissé**

Dans `onPointerUp`, dans le bloc `if (isMovingSelection) { ... }`, remplacer :

```typescript
    selectionPressedId = null
    store.syncFromEngine()
    return
  }
```

par :

```typescript
    selectionPressedId = null
    store.selectionInteracting = false
    store.syncFromEngine()
    return
  }
```

Et dans le bloc `if (isMarqueeing) { ... }`, juste avant son `return` final (après le bloc `if (movedPx > 4) { ... } else if ... else ...`), ajouter `store.selectionInteracting = false`. Concrètement remplacer :

```typescript
    } else {
      engine.value?.drawMarquee(null)      // Shift+clic vide sans glissé : efface le marquee
    }
    return
  }
```

par :

```typescript
    } else {
      engine.value?.drawMarquee(null)      // Shift+clic vide sans glissé : efface le marquee
    }
    store.selectionInteracting = false
    return
  }
```

- [ ] **Step 5: Réinitialiser le drapeau au changement d'outil**

Dans le `watch(() => store.tool.tool, ...)`, remplacer :

```typescript
  if (newTool !== 'select' && store.selectedIds.length) {
    store.clearSelection()
  }
```

par :

```typescript
  store.selectionInteracting = false
  if (newTool !== 'select' && store.selectedIds.length) {
    store.clearSelection()
  }
```

- [ ] **Step 6: Rendre la barre dans le template**

Dans `<template>`, juste après le bloc `<!-- Dialog widget ... -->` (la balise `<component ... />` de fin), ajouter :

```vue
			<!-- Barre flottante d'actions de la sélection -->
			<selection-toolbar />
```

- [ ] **Step 7: Vérifier la compilation et le build**

Run: `npx vue-tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS"`
Expected: uniquement les 4 erreurs pré-existantes. Aucune nouvelle.

Run: `npm run build`
Expected: build réussi (dist régénéré).

- [ ] **Step 8: Commit**

```bash
git add src/vue/NoteCanvas.vue dist/pi-note.js dist/pi-note.umd.cjs dist/pi-note.css
git commit -m "feat(selection): intègre la barre flottante (vue + drapeau d'interaction)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 5: Vérification preview + documentation

**Files:**
- Modify: `.claude/docs/pinote.md`

- [ ] **Step 1: Vérifier le comportement en preview**

Run: `npm run dev`, outil **select**, puis vérifier :
1. Sélectionner un ou plusieurs objets → une **barre flottante** apparaît centrée au-dessus de la bbox, avec deux boutons (dupliquer ⧉, supprimer 🗑).
2. **Dupliquer** → les copies apparaissent décalées de ~15px et deviennent la nouvelle sélection ; la barre se replace au-dessus d'elles.
3. **Supprimer** → tous les objets sélectionnés disparaissent ; la barre disparaît.
4. **Undo** (Ctrl-équivalent / bouton historique) après suppression → les objets reviennent ; après duplication → les copies disparaissent (une seule étape d'undo dans les deux cas).
5. Pendant un **glissé** (marquee ou déplacement du lot) → la barre est masquée, puis réapparaît au relâchement.
6. Pan/zoom → la barre reste collée au-dessus de la bbox (suit la transform).
7. Sélection unique : la barre apparaît au-dessus, sans masquer les 3 handles du coin haut-gauche.

Expected: tous les points OK. (Vérification manuelle — Engine non testable unitairement.)

- [ ] **Step 2: Documenter la barre flottante**

Dans `.claude/docs/pinote.md`, après la note « Déplacement de la sélection (Phase 2) », ajouter :

```
**Barre flottante (Phase 3) :** `SelectionToolbar.vue` (dans `src/vue/components/`) affiche dupliquer + supprimer au-dessus de la bbox de la sélection. Position = projection monde→écran du centre du bord supérieur de `store.selectionBounds` via `store.viewX`/`viewY`/`viewScale` (synchronisés par `NoteCanvas.onTransformChange`). Masquée pendant un glissé (`store.selectionInteracting`). Actions : `store.duplicateSelection()` / `deleteSelection()` → `Engine.duplicateSelection()` / `deleteSelection()`, toutes deux annulables via l'entrée d'historique générique `{type:'bulk', before, after}` (mêmes branches `else` que `erase` dans undo/redo). Styles dans `pi-note.css` (`.selection-toolbar`), icône `clone` dans `icons.ts`. Apparaît pour toute sélection non vide (mono comprise).
```

- [ ] **Step 3: Commit**

```bash
git add .claude/docs/pinote.md
git commit -m "docs(selection): barre flottante supprimer/dupliquer (Phase 3)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Auto-revue (effectuée)

**1. Couverture de la spec (étape 3 du découpage) :**
- « Barre flottante : supprimer + dupliquer la sélection » → `SelectionToolbar.vue` + `deleteSelection`/`duplicateSelection` (Tasks 1, 3, 4). ✓
- §6 « positionné en coordonnées écran au-dessus de la bbox (projection monde→écran via la view transform) » → `style` computed avec `viewX`/`viewY`/`viewScale` (Tasks 2-3). ✓
- §6 « Apparaît quand la sélection est non vide, disparaît sinon » → `visible` = `selectionBounds !== null` (Task 3). ✓
- §6 « grouper / dégrouper » → reportés Phase 5 (notés ; nécessitent `Group`). ✓
- §6 « Styles dans pi-note.css (aucun `<style>` dans le .vue) » → respecté (Task 3 step 2). ✓
- §8 « suppression multiple / nouvelles opérations annulables » → entrée `bulk` + `_redoStack = []` (Task 1). ✓

**2. Placeholders :** aucun. Chaque step de code est complet (y compris le path SVG de l'icône `clone`) ; seul Task 5 step 1 est une vérification manuelle.

**3. Cohérence des types/noms :** Engine `deleteSelection`/`duplicateSelection` (Task 1) ↔ store homonymes qui les appellent (Task 2) ↔ boutons du composant (Task 3). `selectionBounds`/`selectionInteracting`/`viewX`/`viewY`/`refreshSelectionBounds` cohérents entre store (Task 2), composant (Task 3) et NoteCanvas (Task 4). Entrée d'historique `{type:'bulk', before, after}` (Task 1) compatible avec les branches `else` génériques de `undo`/`redo` (vérifié : `undo` fait `this._shapes = entry.before.slice()` + élagage de sélection ; `redo` fait `this._shapes = entry.after.slice()`). Icône `clone` (Task 3 step 1) référencée par `<PiIcon icon="clone" />` (Task 3 step 3). Classe `.selection-toolbar` (CSS Task 3 step 2) ↔ `class="selection-toolbar"` (composant).

## Hors-scope (phases suivantes)

- Phase 4 : couleur commune (barre + panneau Propriétés multi).
- Phase 5 : `Group` (Composite) + boutons grouper/dégrouper dans la barre + sérialisation + undo group/ungroup.
- Phase 6 : redimensionnement (poignées de coin → `scale`).
- Phase 7 : panneau Navigation.
- Undo/redo du déplacement (transverse, non planifié).
