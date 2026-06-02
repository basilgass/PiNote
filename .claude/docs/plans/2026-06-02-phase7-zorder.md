# Phase 7 — Z-order (réordonnancement) (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permettre de réordonner les éléments de premier niveau (z-order) de deux façons : 4 boutons dans la barre flottante (premier plan / avancer / reculer / arrière-plan) agissant sur la sélection, et un glisser-déposer **pointer-based** (tactile) dans le panneau Navigation. Annulable.

**Architecture:** Toute la logique de réordonnancement est extraite dans un helper pur `src/core/z-order.ts` (testable en node). L'Engine expose `reorderSelection(op)` (boutons) et `reorderTopLevel(orderedIds)` (glisser), tous deux annulables via l'entrée d'historique `bulk` existante. La barre flottante gagne un groupe de 4 boutons ; le panneau Navigation gagne une poignée de glissement par ligne de premier niveau + un indicateur de dépôt. Le périmètre exclut « entrer/sortir d'un groupe » (étape 7b future).

**Tech Stack:** Vue 3 + Pinia, TypeScript, Canvas 2D, Vitest (node env, sans DOM).

---

## Contexte de cohérence (lire avant de commencer)

- **Z-order = ordre de `Engine._shapes`** : dessiné dans l'ordre du tableau, donc l'index **élevé = au-dessus** (premier plan), l'index **bas = derrière** (arrière-plan). Voir `Engine.draw()`.
- Le panneau Navigation affiche l'ordre **inversé** (`buildNavigatorRows` → `[...shapes].reverse()`) : le **haut de la liste = premier plan**. Donc « monter » dans la liste = aller vers le premier plan.
- L'entrée d'historique `bulk` (`{type:'bulk', before, after, selBefore, selAfter}`) sert déjà à toutes les mutations de `_shapes` annulables (delete/duplicate/group/ungroup/destroyById). On la réutilise pour le réordonnancement (la sélection ne change pas → `selAfter = selBefore`).
- `_markGeometryDirty()` + `draw()` + `_safeSave()` à appeler après toute mutation, comme les méthodes existantes.
- Le réordonnancement de premier niveau **n'affecte pas** les enfants : ils vivent dans les objets `Group` (eux-mêmes entrées de `_shapes`), donc déplacer une entrée de groupe déplace tout le groupe.
- Barre flottante actuelle (`SelectionToolbar.vue`, après étape 5) : section transformation (`expand` / `rotate-right` grisé / toggle pivot) + `<span class="selection-toolbar-sep" />` + actions (`group` si ≥ 2 / `ungroup` si groupe / `clone` / `trash-can`). On insère le groupe z-order entre le séparateur existant et le bouton `group`, avec son propre séparateur.
- Panneau Navigation actuel (`SidebarPanelNavigator.vue`, après étape 6) : lignes via `buildNavigatorRows`, clic = select, double-clic groupe = déplier, chevron après titre, œil/poubelle premier niveau. On ajoute une **poignée de glissement** sur les lignes `depth === 0`.
- **Tactile-first** : le glisser utilise les **pointer events** (pas l'API HTML5 `draggable`), cohérent avec l'étape 5.
- Styles : zéro `<style>` dans les `.vue` → `src/styles/pi-note.css`. Classe d'état actif bouton : `.btn.btn-active`. Classe `.btn-icon` pour les petits boutons du panneau.

---

## File Structure

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/z-order.ts` | Helpers purs : `reorder(ids, selected, op)` (4 ops) + `moveItem(ids, dragId, targetId, placeBefore)` (glisser) | Créer |
| `tests/core/z-order.test.ts` | Tests unitaires des helpers | Créer |
| `src/core/Engine.ts` | `reorderSelection(op)` + `reorderTopLevel(orderedIds)` + `_applyOrder` | Modifier |
| `src/store/useNoteStore.ts` | Actions `reorderSelection` / `reorderTopLevel` | Modifier |
| `src/vue/icons.ts` | Icônes `z-front` / `z-forward` / `z-backward` / `z-back` + `grip` | Modifier |
| `src/vue/components/SelectionToolbar.vue` | Groupe de 4 boutons z-order | Modifier |
| `src/vue/components/Sidebar/SidebarPanelNavigator.vue` | Poignée + glisser pointer-based + indicateur de dépôt | Modifier |
| `src/styles/pi-note.css` | Styles poignée + indicateur de dépôt | Modifier |
| `.claude/docs/pinote.md` + mémoire | Doc étape 7 | Modifier |

---

## Task 1 : Helper pur `z-order.ts`

**Files:**
- Create: `src/core/z-order.ts`
- Test: `tests/core/z-order.test.ts`

- [ ] **Step 1 : Écrire le test qui échoue**

Create `tests/core/z-order.test.ts` :

```ts
import {describe, it, expect} from 'vitest'
import {reorder, moveItem} from '../../src/core/z-order'

describe('z-order — reorder (ordre = ordre de dessin, fin = premier plan)', () => {
  it('front : sélection déplacée à la fin, ordre relatif préservé', () => {
    expect(reorder(['a', 'b', 'c', 'd'], new Set(['b', 'c']), 'front')).toEqual(['a', 'd', 'b', 'c'])
  })

  it('back : sélection déplacée au début, ordre relatif préservé', () => {
    expect(reorder(['a', 'b', 'c', 'd'], new Set(['b', 'c']), 'back')).toEqual(['b', 'c', 'a', 'd'])
  })

  it('forward : le bloc sélectionné monte d\'un cran vers la fin', () => {
    expect(reorder(['a', 'b', 'c', 'd'], new Set(['b', 'c']), 'forward')).toEqual(['a', 'd', 'b', 'c'])
  })

  it('backward : le bloc sélectionné descend d\'un cran vers le début', () => {
    expect(reorder(['a', 'b', 'c', 'd'], new Set(['b', 'c']), 'backward')).toEqual(['b', 'c', 'a', 'd'])
  })

  it('forward en tête de pile : no-op', () => {
    expect(reorder(['a', 'b', 'c'], new Set(['c']), 'forward')).toEqual(['a', 'b', 'c'])
  })

  it('backward en fond de pile : no-op', () => {
    expect(reorder(['a', 'b', 'c'], new Set(['a']), 'backward')).toEqual(['a', 'b', 'c'])
  })
})

describe('z-order — moveItem (glisser)', () => {
  it('déplace un id avant la cible', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 'd', 'b', true)).toEqual(['a', 'd', 'b', 'c'])
  })

  it('déplace un id après la cible', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 'a', 'c', false)).toEqual(['b', 'c', 'a', 'd'])
  })

  it('drag sur lui-même : inchangé', () => {
    expect(moveItem(['a', 'b', 'c'], 'b', 'b', true)).toEqual(['a', 'b', 'c'])
  })
})
```

- [ ] **Step 2 : Lancer le test pour vérifier qu'il échoue**

Run: `npx vitest run tests/core/z-order.test.ts`
Expected: FAIL — `Cannot find module '../../src/core/z-order'`.

- [ ] **Step 3 : Écrire l'implémentation**

Create `src/core/z-order.ts` :

```ts
/** Opération de z-order sur une sélection (ordre = ordre de dessin ; fin de tableau = premier plan). */
export type ZOrderOp = 'front' | 'forward' | 'backward' | 'back'

/**
 * Réordonne `ids` selon `op` en déplaçant les éléments de `selected`.
 * - front    : à la fin (premier plan), ordre relatif préservé
 * - back     : au début (arrière-plan), ordre relatif préservé
 * - forward  : le bloc sélectionné monte d'un cran vers la fin
 * - backward : le bloc sélectionné descend d'un cran vers le début
 */
export function reorder(ids: string[], selected: ReadonlySet<string>, op: ZOrderOp): string[] {
    if (op === 'front') {
        const sel = ids.filter(id => selected.has(id))
        const rest = ids.filter(id => !selected.has(id))
        return [...rest, ...sel]
    }
    if (op === 'back') {
        const sel = ids.filter(id => selected.has(id))
        const rest = ids.filter(id => !selected.has(id))
        return [...sel, ...rest]
    }
    const arr = [...ids]
    if (op === 'forward') {
        // Parcours du haut vers le bas : échange chaque sélectionné avec le suivant non sélectionné.
        for (let i = arr.length - 2; i >= 0; i--) {
            if (selected.has(arr[i]) && !selected.has(arr[i + 1])) {
                [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]]
            }
        }
    } else { // backward
        for (let i = 1; i < arr.length; i++) {
            if (selected.has(arr[i]) && !selected.has(arr[i - 1])) {
                [arr[i], arr[i - 1]] = [arr[i - 1], arr[i]]
            }
        }
    }
    return arr
}

/**
 * Déplace `dragId` juste avant (ou après) `targetId` dans `ids`.
 * Renvoie un nouveau tableau ; inchangé si dragId === targetId ou ids absents.
 */
export function moveItem(ids: string[], dragId: string, targetId: string, placeBefore: boolean): string[] {
    if (dragId === targetId) return [...ids]
    const without = ids.filter(id => id !== dragId)
    const targetIdx = without.indexOf(targetId)
    if (targetIdx === -1 || !ids.includes(dragId)) return [...ids]
    const insertAt = placeBefore ? targetIdx : targetIdx + 1
    return [...without.slice(0, insertAt), dragId, ...without.slice(insertAt)]
}
```

- [ ] **Step 4 : Lancer le test pour vérifier qu'il passe**

Run: `npx vitest run tests/core/z-order.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5 : Commit**

```bash
git add src/core/z-order.ts tests/core/z-order.test.ts
git commit -m "feat(z-order): helpers purs de réordonnancement (boutons + glisser)"
```

---

## Task 2 : Engine — réordonnancement annulable

**Files:**
- Modify: `src/core/Engine.ts`

- [ ] **Step 1 : Importer le helper**

Après l'import de `selection-scale` (~ligne 20) :

```ts
import {handleCorners, resolvePivot, scaleFactorFrom, type PivotMode, type ResizeHandle} from "@core/selection-scale"
import {reorder, type ZOrderOp} from "@core/z-order"
```

- [ ] **Step 2 : Ajouter les méthodes de réordonnancement**

Juste après `ungroupSelection()` (chercher la fin de cette méthode, après son `this._safeSave()` / `}`), ajouter :

```ts
    /** Réapplique un ordre de premier niveau à `_shapes` à partir d'une liste d'ids (ordre de dessin). */
    private _applyOrder(orderedIds: string[]) {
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
```

- [ ] **Step 3 : Vérifier la compilation**

Run: `npx vue-tsc --noEmit -p tsconfig.json`
Expected: aucune NOUVELLE erreur (dette tolérée : `Engine._pointerDownStroke` `addPoint` sans `pressure` ; imports `'../../types'` dans `controls/{Color,Layer,Width}Selector.vue`). Aucune erreur ne doit mentionner `z-order`, `reorderSelection`, `reorderTopLevel`.

- [ ] **Step 4 : Lancer la suite (non-régression)**

Run: `npx vitest run`
Expected: PASS — tests existants + 9 de Task 1.

- [ ] **Step 5 : Commit**

```bash
git add src/core/Engine.ts
git commit -m "feat(z-order): reorderSelection + reorderTopLevel annulables (Engine)"
```

---

## Task 3 : Store — actions de réordonnancement

**Files:**
- Modify: `src/store/useNoteStore.ts`

- [ ] **Step 1 : Importer le type**

En haut du fichier, près des autres imports `@core` (après `import {ShapeFactory} from '@core/ShapeFactory'`) :

```ts
import type {ZOrderOp} from '@core/z-order'
```

- [ ] **Step 2 : Ajouter les actions**

Juste après `toggleSelectionPivotMode()` (ajouté à l'étape 5) :

```ts
  /** Réordonne la sélection (z-order) via les boutons de la barre flottante. */
  function reorderSelection(op: ZOrderOp) {
    engine.value?.reorderSelection(op)
    syncSelectionFromEngine()
    syncFromEngine()
  }

  /** Applique un nouvel ordre de premier niveau (glisser dans le navigateur). `orderedIds` en ordre de dessin. */
  function reorderTopLevel(orderedIds: string[]) {
    engine.value?.reorderTopLevel(orderedIds)
    syncSelectionFromEngine()
    syncFromEngine()
  }
```

- [ ] **Step 3 : Exporter**

Dans le `return { ... }`, après `selectionTransformMode, selectionPivotMode, setSelectionTransformMode, toggleSelectionPivotMode,` :

```ts
    selectionTransformMode, selectionPivotMode, setSelectionTransformMode, toggleSelectionPivotMode,
    reorderSelection, reorderTopLevel,
```

- [ ] **Step 4 : Vérifier la compilation**

Run: `npx vue-tsc --noEmit -p tsconfig.json`
Expected: aucune nouvelle erreur.

- [ ] **Step 5 : Commit**

```bash
git add src/store/useNoteStore.ts
git commit -m "feat(z-order): actions reorderSelection / reorderTopLevel dans le store"
```

---

## Task 4 : Icônes

**Files:**
- Modify: `src/vue/icons.ts`

- [ ] **Step 1 : Ajouter les icônes z-order + poignée**

Dans l'objet `ICONS`, après l'entrée `'pivot-center'` (ajoutée à l'étape 5) :

```ts
  'z-front': {
    viewBox: '0 0 24 24',
    content: '<rect x="7" y="9" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4" opacity="0.5"/><rect x="4" y="4" width="11" height="11" rx="1.5" fill="currentColor"/><path d="M9.5 1.5l3 3h-2v2h-2v-2h-2z" fill="currentColor"/>',
  },
  'z-forward': {
    viewBox: '0 0 24 24',
    content: '<rect x="7" y="9" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4" opacity="0.5"/><rect x="4" y="4" width="11" height="11" rx="1.5" fill="currentColor"/>',
  },
  'z-backward': {
    viewBox: '0 0 24 24',
    content: '<rect x="6" y="4" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4" opacity="0.5"/><rect x="9" y="9" width="11" height="11" rx="1.5" fill="currentColor"/>',
  },
  'z-back': {
    viewBox: '0 0 24 24',
    content: '<rect x="6" y="4" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4" opacity="0.5"/><rect x="9" y="9" width="11" height="11" rx="1.5" fill="currentColor"/><path d="M14.5 22.5l-3-3h2v-2h2v2h2z" fill="currentColor"/>',
  },
  'grip': {
    viewBox: '0 0 24 24',
    content: '<circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/>',
  },
```

- [ ] **Step 2 : Commit**

```bash
git add src/vue/icons.ts
git commit -m "feat(icons): icônes z-order (front/forward/backward/back) + grip"
```

---

## Task 5 : Barre flottante — boutons z-order

**Files:**
- Modify: `src/vue/components/SelectionToolbar.vue`
- Modify: `src/styles/pi-note.css`

- [ ] **Step 1 : Insérer le groupe z-order dans le template**

Dans `SelectionToolbar.vue`, le séparateur `<span class="selection-toolbar-sep" />` (ajouté à l'étape 5) est suivi du bouton « grouper ». Insérer le groupe z-order **juste après ce séparateur** et **avant** le bouton grouper, suivi d'un second séparateur :

```html
    <span class="selection-toolbar-sep" />

    <!-- Section z-order -->
    <button class="btn" title="Premier plan" @click="store.reorderSelection('front')">
      <PiIcon icon="z-front" />
    </button>
    <button class="btn" title="Avancer" @click="store.reorderSelection('forward')">
      <PiIcon icon="z-forward" />
    </button>
    <button class="btn" title="Reculer" @click="store.reorderSelection('backward')">
      <PiIcon icon="z-backward" />
    </button>
    <button class="btn" title="Arrière-plan" @click="store.reorderSelection('back')">
      <PiIcon icon="z-back" />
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

(Remplacer uniquement le bloc allant du séparateur existant jusqu'à l'ouverture du bouton grouper inclus, en gardant le reste — ungroup/duplicate/delete — intact.)

- [ ] **Step 2 : (CSS) aucun style nouveau requis ici**

Les boutons réutilisent `.btn` et `.selection-toolbar-sep` (déjà stylés). Aucun ajout CSS dans cette étape.

- [ ] **Step 3 : Build de vérification**

Run: `npm run build`
Expected: build OK, pas d'erreur de template.

- [ ] **Step 4 : Commit**

```bash
git add src/vue/components/SelectionToolbar.vue
git commit -m "feat(z-order): 4 boutons z-order dans la barre flottante"
```

---

## Task 6 : Navigateur — glisser-déposer pointer-based

**Files:**
- Modify: `src/vue/components/Sidebar/SidebarPanelNavigator.vue`
- Modify: `src/styles/pi-note.css`

- [ ] **Step 1 : Ajouter l'état et la logique de glissement dans le `<script setup>`**

Dans `SidebarPanelNavigator.vue`, ajouter les imports `onUnmounted` et `moveItem`, et la logique de glissement. Remplacer la ligne d'import Vue :

```ts
import {computed, ref} from 'vue'
```

par :

```ts
import {computed, ref, onUnmounted} from 'vue'
import {moveItem} from '../../../core/z-order'
```

Puis, après la fonction `toggleExpand(id)`, ajouter :

```ts
// ── Glisser-déposer pointer-based (réordonnancement z-order, premier niveau) ──
const draggingId = ref<string | null>(null)
const dropTargetId = ref<string | null>(null)
const dropBefore = ref(true)

/** Ids de premier niveau en ordre d'AFFICHAGE (haut = premier plan = inverse de _shapes). */
function topLevelDisplayIds(): string[] {
  return [...store.shapes].map(s => s.id).reverse()
}

function onDragHandleDown(id: string, event: PointerEvent) {
  event.stopPropagation()
  event.preventDefault()
  draggingId.value = id
  dropTargetId.value = id
  dropBefore.value = true
  window.addEventListener('pointermove', onDragMove)
  window.addEventListener('pointerup', onDragEnd)
}

function onDragMove(event: PointerEvent) {
  if (!draggingId.value) return
  const el = document.elementFromPoint(event.clientX, event.clientY)
  const rowEl = el?.closest('.h-row[data-nav-id]') as HTMLElement | null
  if (!rowEl || rowEl.dataset.navDepth !== '0') return
  const id = rowEl.dataset.navId!
  const rect = rowEl.getBoundingClientRect()
  dropTargetId.value = id
  dropBefore.value = event.clientY < rect.top + rect.height / 2
}

function onDragEnd() {
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', onDragEnd)
  const dragId = draggingId.value
  const targetId = dropTargetId.value
  draggingId.value = null
  dropTargetId.value = null
  if (!dragId || !targetId || dragId === targetId) return
  // moveItem travaille en ordre d'affichage ; on reconvertit en ordre de dessin (reverse) pour l'Engine.
  const displayOrder = moveItem(topLevelDisplayIds(), dragId, targetId, dropBefore.value)
  store.reorderTopLevel([...displayOrder].reverse())
}

onUnmounted(() => {
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', onDragEnd)
})

/** Classe d'indicateur de dépôt pour une ligne donnée. */
function dropClass(id: string): Record<string, boolean> {
  if (dropTargetId.value !== id || draggingId.value === null) return {}
  return {'nav-drop-before': dropBefore.value, 'nav-drop-after': !dropBefore.value}
}
```

- [ ] **Step 2 : Ajouter `data-nav-id` / `data-nav-depth`, la classe de dépôt, et la poignée dans le template**

Dans le `<div ... class="h-row nav-row" ...>` de chaque ligne, ajouter les attributs data, la classe de dépôt et `dragging`. Remplacer l'ouverture du `<div>` de ligne :

```html
    <div
      v-for="row in rows"
      :key="row.shape.id"
      class="h-row nav-row"
      :class="{ active: isActive(row), 'nav-child': row.depth === 1, 'nav-group': row.isGroup }"
      @click="onRowClick(row, $event)"
      @dblclick="onRowDblClick(row)"
    >
```

par :

```html
    <div
      v-for="row in rows"
      :key="row.shape.id"
      class="h-row nav-row"
      :class="[{ active: isActive(row), 'nav-child': row.depth === 1, 'nav-group': row.isGroup, dragging: draggingId === row.shape.id }, dropClass(row.shape.id)]"
      :data-nav-id="row.shape.id"
      :data-nav-depth="row.depth"
      @click="onRowClick(row, $event)"
      @dblclick="onRowDblClick(row)"
    >
      <!-- Poignée de glissement (réordonnancement z-order, premier niveau uniquement) -->
      <button
        v-if="row.depth === 0"
        class="btn-icon nav-grip"
        title="Glisser pour réordonner"
        @pointerdown="onDragHandleDown(row.shape.id, $event)"
        @click.stop
      >
        <PiIcon icon="grip" />
      </button>
```

(Le reste du contenu de la ligne — pastille/icône, label, chevron, actions — reste inchangé, après la poignée.)

- [ ] **Step 3 : Ajouter les styles (poignée + indicateur de dépôt + état dragging)**

Dans `src/styles/pi-note.css`, après le bloc `.nav-child.active { ... }` (ajouté à l'étape 6) :

```css
/* Poignée de glissement (réordonnancement z-order). */
.nav-grip { flex-shrink: 0; cursor: grab; opacity: 0.45; touch-action: none; }
.nav-grip:hover { opacity: 0.9; }
.nav-row.dragging { opacity: 0.5; }

/* Indicateur de dépôt : trait au-dessus / en dessous de la ligne cible. */
.nav-drop-before { box-shadow: inset 0 2px 0 0 var(--pn-primary); }
.nav-drop-after  { box-shadow: inset 0 -2px 0 0 var(--pn-primary); }
```

- [ ] **Step 4 : Build de vérification**

Run: `npm run build`
Expected: build OK, pas d'erreur de template/CSS.

- [ ] **Step 5 : Commit**

```bash
git add src/vue/components/Sidebar/SidebarPanelNavigator.vue src/styles/pi-note.css
git commit -m "feat(z-order): glisser-déposer pointer-based dans le navigateur"
```

---

## Task 7 : Vérification preview (manuelle)

**Files:** aucun (vérification fonctionnelle).

- [ ] **Step 1 : Lancer le dev server**

Run: `npm run dev`
Ouvrir l'URL locale, rafraîchir (éviter un état HMR périmé). Tracer plusieurs formes qui se chevauchent.

- [ ] **Step 2 : Checklist de vérification preview** (à confirmer par l'utilisateur)

1. La barre flottante affiche 4 boutons z-order (premier plan / avancer / reculer / arrière-plan) entre la section transformation et les actions.
2. Sélectionner une forme du dessous → « Premier plan » la passe au-dessus de toutes les autres.
3. « Arrière-plan » la repasse tout au fond.
4. « Avancer » / « Reculer » la déplacent d'un seul cran à chaque clic.
5. Avec une sélection multiple, les boutons déplacent le lot en conservant l'ordre relatif.
6. Dans le panneau Navigation, chaque ligne de premier niveau a une poignée (grip) à gauche ; les enfants de groupe n'en ont pas.
7. Glisser une ligne par sa poignée (au doigt ou souris) → un indicateur de dépôt (trait bleu) montre la position ; au relâcher, l'ordre change sur le canvas.
8. Réordonner un groupe (ligne « Groupe (N) ») déplace tout le groupe ; les enfants restent dedans.
9. Le clic simple / double-clic / chevron du navigateur fonctionnent toujours (la poignée n'interfère pas).
10. Undo après un bouton z-order **et** après un glisser → restaure l'ordre précédent. Redo réapplique.
11. Recharger la page : le nouvel ordre persiste.

- [ ] **Step 3 : Attendre la confirmation explicite de l'utilisateur** (ne pas cocher sans « oui »).

---

## Task 8 : Documentation et mémoire

**Files:**
- Modify: `.claude/docs/pinote.md`
- Modify: `C:\Users\basil\.claude\projects\C--websites-PiNote\memory\project_selection_multiple.md`

- [ ] **Step 1 : Mettre à jour `.claude/docs/pinote.md`**

Ajouter une note (section sélection / navigateur) : z-order via helper pur `src/core/z-order.ts` (`reorder` 4 ops + `moveItem`), `Engine.reorderSelection(op)` (boutons barre) / `reorderTopLevel(orderedIds)` (glisser navigateur), tous deux annulables via `bulk` ; barre = 4 boutons (front/forward/backward/back) ; navigateur = poignée `grip` + glisser pointer-based (tactile) avec indicateur de dépôt. Préciser : ordre de `_shapes` = z-order (fin = premier plan), navigateur affiché inversé. Entrer/sortir d'un groupe = étape 7b future.

- [ ] **Step 2 : Mettre à jour la mémoire projet**

Marquer l'étape 7 (z-order) terminée dans `project_selection_multiple.md` ; noter que « entrer/sortir d'un groupe » est reporté en étape 7b ; prochaine étape = 8 (Couleur commune).

- [ ] **Step 3 : Commit**

```bash
git add .claude/docs/pinote.md
git commit -m "docs(z-order): réordonnancement z-order (étape 7)"
```

---

## Self-Review (effectué à l'écriture)

- **Couverture spec (découpage étape 7) :** drag-drop z-order (Task 1 `moveItem` + Task 6 glisser pointer-based) ✓ ; boutons réordonner dans la barre (Task 1 `reorder` + Task 5, 4 boutons) ✓ ; annulable (Task 2, entrée `bulk`) ✓. **Hors périmètre assumé** (décision utilisateur) : entrer/sortir d'un groupe → étape 7b future, documenté.
- **Cohérence des types :** `ZOrderOp` défini dans `z-order.ts` (Task 1), importé dans Engine (Task 2) et store (Task 3) ; `reorder(ids, selected, op)` / `moveItem(ids, dragId, targetId, placeBefore)` signatures stables, consommées par Engine (Task 2) et le composant (Task 6).
- **Placeholders :** aucun — tout le code est fourni.
- **Sens du z-order :** verrouillé (fin de `_shapes` = premier plan ; navigateur inversé) et utilisé de façon cohérente : boutons (`reorder` en ordre de dessin), glisser (`moveItem` en ordre d'affichage puis `.reverse()` avant `reorderTopLevel`).
- **Tactile-first :** glisser via pointer events + `touch-action: none` sur la poignée (Task 6), pas d'API HTML5 `draggable`.
- **Risque :** `elementFromPoint` + `data-nav-*` pour la détection de cible de dépôt — vérifié en preview (Task 7). Les enfants de groupe (`depth === 1`) ne sont ni poignées ni cibles de dépôt (réordonnancement premier niveau uniquement).
- **Contrainte de test :** Engine/Vue non testables en node → seuls les helpers purs `z-order.ts` sont testés unitairement ; le reste en preview (Task 7), conforme aux phases précédentes.
