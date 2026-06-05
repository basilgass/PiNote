# Barre de sélection — Édition des propriétés — Plan d'implémentation

> **Pour les workers agentiques :** SOUS-SKILL REQUIS : utiliser superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans pour exécuter ce plan tâche par tâche. Les étapes utilisent la syntaxe checkbox (`- [ ]`).

**Goal :** Permettre d'éditer les propriétés (couleur, épaisseur, style de trait, et flèches/remplissage/secteur/lissage pour l'objet unique) d'une sélection depuis la barre flottante, avec un bouton grouper/dégrouper direct et un popover restructuré (en-tête + arrangement + bloc contextuel).

**Architecture :** Approche A — chemin groupé unique. Un module pur `selection-props.ts` (aplatissement en feuilles + valeur commune), un `Engine.updateSelectionProps(patch)` annulable en une entrée d'historique `props` (généralise `recolor`), des getters de store, et deux composants Vue (`SelectionProperties.vue` + refonte de `SelectionToolbar.vue`).

**Tech Stack :** TypeScript, Vitest, Vue 3, store maison `useNoteStore`, Canvas 2D.

**Référence spec :** `.claude/docs/specs/2026-06-05-barre-selection-edition-design.md`

**Note de test :** il n'existe pas de harnais de test pour l'`Engine` (besoin d'un contexte canvas 2D indisponible en test). On TDD le module pur (Task 1) ; l'Engine, le store et les composants Vue sont validés par `npm run build` + vérification manuelle (`npm run dev`), comme pour la boîte de sélection orientée.

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/selection-props.ts` | `collectLeaves` + `commonProps` (purs, testables) | **Créer** |
| `tests/core/selection-props.test.ts` | Tests unitaires du module pur | **Créer** |
| `src/core/Engine.ts` | Entrée historique `props`, `updateSelectionProps`, `setSelectionColor` délégué, `setSelectionHidden`, `selectionLeaves`, undo/redo | **Modifier** |
| `src/store/useNoteStore.ts` | Actions `updateSelectionProps`/`setSelectionVisibility` + getters `selectionCommon`/`selectedSingleShape`/`selectionAllHidden` | **Modifier** |
| `src/vue/components/SelectionProperties.vue` | Bloc de propriétés contextuel (objet/groupe/multi) | **Créer** |
| `src/vue/components/SelectionToolbar.vue` | Bouton groupe intelligent + popover restructuré | **Modifier** |
| `src/styles/pi-note.css` | Classes en-tête + ligne arrangement | **Modifier** |
| `.claude/docs/pinote.md` | Doc archi (barre + édition) | **Modifier** (`/sync-doc`) |

---

## Task 1 : Module pur `selection-props.ts`

**Files:**
- Create: `src/core/selection-props.ts`
- Test: `tests/core/selection-props.test.ts`

- [ ] **Step 1 : Écrire le test qui échoue**

Créer `tests/core/selection-props.test.ts` :

```ts
import {describe, it, expect} from 'vitest'
import {collectLeaves, commonProps} from '../../src/core/selection-props'
import {Line} from '../../src/shapes/Line'
import {Group} from '../../src/shapes/Group'

function line(id: string, color: string, width: number): Line {
  const l = new Line({x1: 0, y1: 0, x2: 10, y2: 0})
  l.id = id
  l.color = color
  l.width = width
  l.lineStyle = 'solid'
  return l
}

describe('collectLeaves', () => {
  it('résout les ids de premier niveau en shapes', () => {
    const a = line('a', '#000', 2)
    const b = line('b', '#000', 2)
    const leaves = collectLeaves([a, b], ['a', 'b'])
    expect(leaves.map(s => s.id)).toEqual(['a', 'b'])
  })

  it('descend récursivement dans les groupes', () => {
    const a = line('a', '#000', 2)
    const b = line('b', '#000', 2)
    const g = new Group([a, b], {id: 'g1'})
    const c = line('c', '#000', 2)
    const leaves = collectLeaves([g, c], ['g1', 'c'])
    expect(leaves.map(s => s.id).sort()).toEqual(['a', 'b', 'c'])
  })

  it('ignore les ids inconnus', () => {
    const a = line('a', '#000', 2)
    expect(collectLeaves([a], ['a', 'zzz']).map(s => s.id)).toEqual(['a'])
  })
})

describe('commonProps', () => {
  it('renvoie la valeur partagée quand toutes identiques', () => {
    const a = line('a', '#ff0000', 4)
    const b = line('b', '#ff0000', 4)
    const c = commonProps([a, b])
    expect(c.color).toBe('#ff0000')
    expect(c.width).toBe(4)
    expect(c.lineStyle).toBe('solid')
  })

  it('renvoie undefined pour un champ hétérogène', () => {
    const a = line('a', '#ff0000', 4)
    const b = line('b', '#00ff00', 4)
    const c = commonProps([a, b])
    expect(c.color).toBeUndefined()
    expect(c.width).toBe(4)
  })

  it('lot vide → objet vide', () => {
    expect(commonProps([])).toEqual({})
  })
})
```

- [ ] **Step 2 : Lancer le test pour vérifier qu'il échoue**

Run : `npx vitest run tests/core/selection-props.test.ts`
Expected : FAIL — `Cannot find module '../../src/core/selection-props'`.

- [ ] **Step 3 : Écrire l'implémentation**

Créer `src/core/selection-props.ts` :

```ts
import type {Adaptable, ShapeOptions} from '../shapes/Adaptable'
import {Group} from '../shapes/Group'

/** Champs éditables lus/écrits en lot (sous-ensemble de ShapeOptions + extras). */
export interface EditableProps {
  color?: string
  width?: number
  lineStyle?: ShapeOptions['lineStyle']
  arrowStart?: boolean
  arrowEnd?: boolean
  arrowStyle?: ShapeOptions['arrowStyle']
  fill?: boolean
  fillOpacity?: number
  sector?: boolean
  bezier?: boolean
}

const KEYS: (keyof EditableProps)[] = [
  'color', 'width', 'lineStyle', 'arrowStart', 'arrowEnd', 'arrowStyle',
  'fill', 'fillOpacity', 'sector', 'bezier',
]

/** Aplatit une sélection en feuilles dessinables (récursif dans les Group). */
export function collectLeaves(shapes: Adaptable[], ids: Iterable<string>): Adaptable[] {
  const byId = new Map(shapes.map(s => [s.id, s]))
  const out: Adaptable[] = []
  const visit = (s: Adaptable) => {
    if (s instanceof Group) s.children.forEach(visit)
    else out.push(s)
  }
  for (const id of ids) {
    const s = byId.get(id)
    if (s) visit(s)
  }
  return out
}

/**
 * Valeur partagée par champ sur un lot de feuilles : la valeur si toutes
 * identiques (et définie), sinon le champ est omis (indéterminé).
 */
export function commonProps(leaves: Adaptable[]): EditableProps {
  const out: EditableProps = {}
  if (leaves.length === 0) return out
  for (const k of KEYS) {
    const first = (leaves[0] as any)[k]
    if (first === undefined) continue
    if (leaves.every(s => (s as any)[k] === first)) (out as any)[k] = first
  }
  return out
}
```

- [ ] **Step 4 : Lancer le test pour vérifier qu'il passe**

Run : `npx vitest run tests/core/selection-props.test.ts`
Expected : PASS.

- [ ] **Step 5 : Commit**

```bash
git add src/core/selection-props.ts tests/core/selection-props.test.ts
git commit -m "feat(selection-props): module pur feuilles + valeur commune"
```

---

## Task 2 : Engine — entrée `props`, mise à jour groupée, visibilité

**Files:**
- Modify: `src/core/Engine.ts`

- [ ] **Step 1 : Importer le module**

Sous l'import `selection-box` (ligne ~21-24), ajouter :

```ts
import {collectLeaves} from "@core/selection-props"
```

- [ ] **Step 2 : Généraliser l'entrée d'historique `recolor` → `props`**

Dans l'union `HistoryEntry` (ligne ~72), remplacer la ligne `recolor` :

```ts
    | { type: 'recolor'; changes: { shape: Adaptable; before: string; after: string }[]; ids: string[] }
```

par :

```ts
    | { type: 'props'; changes: { shape: Adaptable; before: Record<string, any>; after: Record<string, any> }[]; ids: string[] }
```

- [ ] **Step 3 : Ajouter `updateSelectionProps`, déléguer `setSelectionColor`, ajouter `setSelectionHidden` + `selectionLeaves`**

Remplacer la méthode `setSelectionColor` actuelle (lignes ~962-987, du commentaire `/** Applique une couleur ... */` jusqu'à la `}` de fermeture) par :

```ts
    /**
     * Applique un patch à toutes les feuilles de la sélection (récursif dans les
     * groupes), annulable en une seule entrée d'historique. No-op si rien ne change.
     */
    updateSelectionProps(patch: ShapePatch): void {
        if (this._selection.size === 0) return
        const leaves = collectLeaves(this._shapes, this._selection)
        const keys = Object.keys(patch) as (keyof ShapePatch)[]
        const changes: { shape: Adaptable; before: Record<string, any>; after: Record<string, any> }[] = []
        for (const shape of leaves) {
            const before: Record<string, any> = {}
            const after: Record<string, any> = {}
            for (const k of keys) {
                const nv = (patch as any)[k]
                if ((shape as any)[k] !== nv) {
                    before[k] = (shape as any)[k]
                    after[k] = nv
                }
            }
            if (Object.keys(after).length > 0) {
                Object.assign(shape, after)
                changes.push({shape, before, after})
            }
        }
        if (changes.length === 0) return
        this._history.push({type: 'props', changes, ids: [...this._selection]})
        this._redoStack = []
        this.draw()
        this._drawSelectionOverlay()
        this._safeSave()
    }

    /** Applique une couleur à toute la sélection (via le chemin générique). Annulable. */
    setSelectionColor(color: string): void {
        this.updateSelectionProps({color})
    }

    /** Affiche/masque toutes les shapes de premier niveau sélectionnées. Non annulable (cf. toggleVisibility). */
    setSelectionHidden(hidden: boolean): void {
        if (this._selection.size === 0) return
        for (const id of this._selection) {
            const shape = this._shapes.find(s => s.id === id)
            if (shape) shape.hidden = hidden
        }
        this.draw()
        this._safeSave()
    }

    /** Feuilles dessinables de la sélection (récursif dans les groupes). */
    selectionLeaves(): Adaptable[] {
        return collectLeaves(this._shapes, this._selection)
    }
```

> `ShapePatch` est déjà importé (utilisé par `updateShapeProps`). `Group` est déjà importé (utilisé ailleurs). `collectLeaves` gère la récursion, on n'a donc plus besoin du `collect`/`leaves` manuel de l'ancien `setSelectionColor`.

- [ ] **Step 4 : Adapter `undo()`**

Dans `undo()`, remplacer la branche `recolor` (lignes ~1229-1231) :

```ts
        } else if (entry.type === 'recolor') {
            for (const c of entry.changes) c.shape.color = c.before
            this._selection = new Set(entry.ids)
```

par :

```ts
        } else if (entry.type === 'props') {
            for (const c of entry.changes) Object.assign(c.shape, c.before)
            this._selection = new Set(entry.ids)
```

- [ ] **Step 5 : Adapter `redo()`**

Dans `redo()`, remplacer la branche `recolor` (lignes ~1272-1274) :

```ts
        } else if (entry.type === 'recolor') {
            for (const c of entry.changes) c.shape.color = c.after
            this._selection = new Set(entry.ids)
```

par :

```ts
        } else if (entry.type === 'props') {
            for (const c of entry.changes) Object.assign(c.shape, c.after)
            this._selection = new Set(entry.ids)
```

- [ ] **Step 6 : Build + tests de non-régression**

Run : `npm run build`
Expected : build OK (aucune référence restante à `recolor` ; rechercher `recolor` dans `src/core/Engine.ts` ne doit plus rien donner).

Run : `npx vitest run`
Expected : PASS (suite existante + `selection-props.test.ts`).

- [ ] **Step 7 : Commit**

```bash
git add src/core/Engine.ts
git commit -m "feat(selection): updateSelectionProps annulable + visibilite + leaves"
```

---

## Task 3 : Store — actions et getters

**Files:**
- Modify: `src/store/useNoteStore.ts`

- [ ] **Step 1 : Importer le module et `Group`**

Près des imports existants (`commonProps`/`Group` ne sont probablement pas encore importés), ajouter :

```ts
import {commonProps, type EditableProps} from '@core/selection-props'
import {Group} from '../shapes/Group'
```

> Si `Group` est déjà importé dans le fichier, ne pas dupliquer l'import.

- [ ] **Step 2 : Ajouter les actions**

Après la fonction `setSelectionColor` (ligne ~177-181), ajouter :

```ts
  /** Applique un patch de propriétés à toute la sélection (annulable). */
  function updateSelectionProps(patch: ShapePatch) {
    engine.value?.updateSelectionProps(patch)
    syncFromEngine()
    refreshSelectionBounds()
  }

  /** Affiche/masque toutes les shapes sélectionnées. */
  function setSelectionVisibility(hidden: boolean) {
    engine.value?.setSelectionHidden(hidden)
    syncFromEngine()
  }
```

> `ShapePatch` est déjà importé (utilisé par `updateShapeProps`).

- [ ] **Step 3 : Ajouter les getters**

Juste après la déclaration de `selectedSingleShape`… (il n'existe pas encore) — ajouter ces computed près des autres getters de sélection (après `refreshSelectionBounds`, ~ligne 260) :

```ts
  /** Valeur commune des propriétés éditables sur les feuilles de la sélection. */
  const selectionCommon = computed<EditableProps>(() => {
    void shapes.value            // dépendance réactive
    void selectedIds.value       // dépendance réactive
    return commonProps(engine.value?.selectionLeaves() ?? [])
  })

  /** La shape si la sélection est un objet unique non-groupe, sinon null (pour ses capacités). */
  const selectedSingleShape = computed<Adaptable | null>(() => {
    if (selectedIds.value.length !== 1) return null
    const s = shapes.value.find(sh => sh.id === selectedIds.value[0])
    return s && !(s instanceof Group) ? s : null
  })

  /** Vrai si toutes les shapes de premier niveau sélectionnées sont masquées. */
  const selectionAllHidden = computed<boolean>(() => {
    const ids = selectedIds.value
    if (ids.length === 0) return false
    return ids.every(id => shapes.value.find(s => s.id === id)?.hidden === true)
  })
```

> `computed` est déjà importé depuis `vue` dans ce fichier. `Adaptable` est déjà importé (type de `shapes`).

- [ ] **Step 4 : Exporter les nouveautés**

Dans le `return { ... }` du store (ligne ~756), ajouter à la section Formes/sélection :

```ts
    updateSelectionProps, setSelectionVisibility,
    selectionCommon, selectedSingleShape, selectionAllHidden,
```

(par exemple juste après la ligne `selectionHasGroup, groupSelection, ungroupSelection,`).

- [ ] **Step 5 : Build**

Run : `npm run build`
Expected : build OK.

- [ ] **Step 6 : Commit**

```bash
git add src/store/useNoteStore.ts
git commit -m "feat(store): updateSelectionProps + getters selection (common/single/hidden)"
```

---

## Task 4 : `SelectionProperties.vue` (bloc contextuel)

**Files:**
- Create: `src/vue/components/SelectionProperties.vue`

- [ ] **Step 1 : Créer le composant**

Créer `src/vue/components/SelectionProperties.vue` :

```vue
<script setup lang="ts">
import {computed} from 'vue'
import {useNoteStore} from '../../store/useNoteStore'
import {toolOptionFlags} from '@core/tool-options'
import type {ArrowStyle, LineStyle, ToolType} from '../../types'
import PiIcon from './PiIcon.vue'
import ColorSelector from './controls/ColorSelector.vue'
import WidthSelector from './controls/WidthSelector.vue'

const store = useNoteStore()

const common = computed(() => store.selectionCommon)
const single = computed(() => store.selectedSingleShape)

/** 'single' (objet non-groupe), 'group' (un seul groupe), 'multi' (≥2). */
const mode = computed<'single' | 'group' | 'multi'>(() => {
  if (single.value) return 'single'
  if (store.selectedIds.length === 1) return 'group'
  return 'multi'
})

/** Flags d'options affichables pour l'objet unique. */
const flags = computed(() => single.value ? toolOptionFlags(single.value.tool) : null)
const showArrowStyle = computed(() => !!(common.value.arrowStart || common.value.arrowEnd))

/** Outil de référence pour les presets de couleur/épaisseur (défaut neutre en multi). */
const refTool = computed<ToolType>(() => single.value?.tool ?? 'select')

function setColor(c: string) { store.updateSelectionProps({color: c}) }
function setWidth(w: number) { store.updateSelectionProps({width: w}) }
function setLineStyle(v: LineStyle) { store.updateSelectionProps({lineStyle: v}) }
function setArrowStyle(v: ArrowStyle) { store.updateSelectionProps({arrowStyle: v}) }
function toggle(key: 'arrowStart' | 'arrowEnd' | 'fill' | 'sector') {
  store.updateSelectionProps({[key]: !common.value[key]})
}
function setFillOpacity(v: number) { store.updateSelectionProps({fillOpacity: v}) }
</script>

<template>
  <div class="pn-sel-props">
    <!-- Grouper / Dégrouper (groupe ou multi) -->
    <div v-if="mode === 'group'" class="ts-section">
      <button class="btn btn-sm btn-toggle" @click="store.ungroupSelection()">
        <PiIcon icon="ungroup" /> Dégrouper
      </button>
    </div>
    <div v-else-if="mode === 'multi'" class="ts-section">
      <button class="btn btn-sm btn-toggle" @click="store.groupSelection()">
        <PiIcon icon="group" /> Grouper
      </button>
    </div>

    <!-- Couleur -->
    <div class="ts-section">
      <span class="ts-label">Couleur</span>
      <ColorSelector
        :model-value="common.color"
        :tool="refTool"
        @pick="setColor"
      />
    </div>

    <!-- Épaisseur -->
    <div class="ts-section">
      <span class="ts-label">Épaisseur</span>
      <WidthSelector
        :model-value="common.width"
        :tool="refTool"
        :color="common.color"
        :show-slider="true"
        @update:model-value="(w: number) => setWidth(w)"
      />
    </div>

    <!-- Style de trait -->
    <div class="ts-section">
      <span class="ts-label">Trait</span>
      <div class="to-row">
        <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.lineStyle === 'solid' }" @click="setLineStyle('solid')">plein</button>
        <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.lineStyle === 'dashed' }" @click="setLineStyle('dashed')">tirets</button>
        <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.lineStyle === 'dotted' }" @click="setLineStyle('dotted')">points</button>
      </div>
    </div>

    <!-- Flèches (objet unique seulement) -->
    <div v-if="mode === 'single' && flags?.arrows" class="ts-section">
      <span class="ts-label">Flèche</span>
      <div class="to-row">
        <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.arrowStart }" @click="toggle('arrowStart')"><PiIcon icon="arrow-left" /> départ</button>
        <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.arrowEnd }" @click="toggle('arrowEnd')">arrivée <PiIcon icon="arrow-right" /></button>
      </div>
      <div v-if="showArrowStyle" class="to-sub">
        <span class="ts-label">Style</span>
        <div class="to-row">
          <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.arrowStyle === 'filled' }" @click="setArrowStyle('filled')">plein</button>
          <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.arrowStyle === 'open' }" @click="setArrowStyle('open')">ouvert</button>
        </div>
      </div>
    </div>

    <!-- Secteur (objet unique seulement) -->
    <div v-if="mode === 'single' && flags?.sector" class="ts-section">
      <div class="to-switch-row">
        <button class="to-switch" :class="{ on: common.sector }" role="switch" :aria-checked="common.sector" @click="toggle('sector')" />
        <span class="ts-label">Secteur</span>
      </div>
    </div>

    <!-- Remplissage (objet unique seulement) -->
    <div v-if="mode === 'single' && flags?.fill" class="ts-section">
      <div class="to-switch-row">
        <button class="to-switch" :class="{ on: common.fill }" role="switch" :aria-checked="common.fill" @click="toggle('fill')" />
        <span class="ts-label">Remplissage</span>
      </div>
      <div v-if="common.fill" class="to-sub">
        <div class="to-opacity-row">
          <input
            type="range" min="0.05" max="1" step="0.05"
            :value="common.fillOpacity ?? 0.3"
            class="to-slider"
            @input="setFillOpacity(parseFloat(($event.target as HTMLInputElement).value))"
          >
          <span class="to-opacity-val">{{ Math.round((common.fillOpacity ?? 0.3) * 100) }}%</span>
        </div>
      </div>
    </div>
  </div>
</template>
```

> Le lissage (`bezier`) n'est exposé que pour `pen`, dont la couleur seule a du sens ici ;
> on ne l'inclut pas dans ce bloc (cohérent avec le scope « trait/flèche/remplissage »).
> `WidthSelector` utilise `defineModel` → l'événement émis est `update:modelValue`.

- [ ] **Step 2 : Build**

Run : `npm run build`
Expected : build OK (les getters/actions du store existent depuis les Tasks 2-3).

- [ ] **Step 3 : Commit**

```bash
git add src/vue/components/SelectionProperties.vue
git commit -m "feat(selection): composant SelectionProperties (objet/groupe/multi)"
```

---

## Task 5 : `SelectionToolbar.vue` — bouton groupe + popover restructuré

**Files:**
- Modify: `src/vue/components/SelectionToolbar.vue`

- [ ] **Step 1 : Réécrire le composant**

Remplacer **tout** le contenu de `src/vue/components/SelectionToolbar.vue` par :

```vue
<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useNoteStore} from '../../store/useNoteStore'
import {Group} from '../../shapes/Group'
import PiIcon from './PiIcon.vue'
import Popover from './Popover.vue'
import SelectionProperties from './SelectionProperties.vue'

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

// Bouton transform : tap = cycle le pivot (corner ⇄ center).
const pivotIcon = computed(() => store.selectionPivotMode === 'corner' ? 'pivot-corner' : 'pivot-center')
const pivotTitle = computed(() =>
  store.selectionPivotMode === 'corner'
    ? 'Transformer : pivot coin opposé (toucher pour centrer)'
    : 'Transformer : pivot centre (toucher pour coin opposé)'
)

// Bouton mode : tap = bascule resize ⇄ rotation.
const modeIcon = computed(() => store.selectionTransformMode === 'rotate' ? 'rotate-right' : 'expand')
const modeTitle = computed(() =>
  store.selectionTransformMode === 'rotate'
    ? 'Mode rotation (toucher pour redimensionner)'
    : 'Mode redimensionner (toucher pour tourner)'
)

// Bouton groupe intelligent (option a) : Grouper dès ≥2, Dégrouper si exactement un groupe.
const groupAction = computed<'group' | 'ungroup' | null>(() => {
  const n = store.selectedIds.length
  if (n === 1 && store.selectionHasGroup) return 'ungroup'
  if (n >= 2) return 'group'
  return null
})
function runGroup() {
  if (groupAction.value === 'group') store.groupSelection()
  else if (groupAction.value === 'ungroup') store.ungroupSelection()
}

// En-tête du popover : libellé du type / nombre.
function shapeTypeLabel(): string {
  const ids = store.selectedIds
  if (ids.length !== 1) return `${ids.length} objets`
  const s = store.shapes.find(sh => sh.id === ids[0])
  if (!s) return '1 objet'
  if (s instanceof Group) return 'Groupe'
  const map: Record<string, string> = {
    pen: 'Tracé', highlighter: 'Tracé', line: 'Ligne', segment: 'Segment',
    vector: 'Vecteur', circle: 'Cercle', rectangle: 'Rectangle',
    polygon: 'Polygone', arc: 'Arc', text: 'Texte', graph: 'Graphique',
  }
  return map[s.tool] ?? 'Objet'
}
const headerLabel = computed(() => shapeTypeLabel())

// Popover.
const menuOpen = ref(false)
function deleteAndClose() {
  store.deleteSelection()
  menuOpen.value = false
}
</script>

<template>
  <div
    v-if="visible"
    class="selection-toolbar"
    :style="style"
  >
    <!-- Mode : tap = bascule resize ⇄ rotation -->
    <button class="btn" :class="{ 'btn-active': store.selectionTransformMode === 'rotate' }" :title="modeTitle" @click="store.toggleSelectionTransformMode()">
      <PiIcon :icon="modeIcon" />
    </button>
    <!-- Pivot : tap = cycle coin ⇄ centre -->
    <button class="btn" :title="pivotTitle" @click="store.toggleSelectionPivotMode()">
      <PiIcon :icon="pivotIcon" />
    </button>
    <!-- Grouper / Dégrouper (intelligent, contextuel) -->
    <button
      v-if="groupAction"
      class="btn"
      :title="groupAction === 'group' ? 'Grouper la sélection' : 'Dégrouper'"
      @click="runGroup()"
    >
      <PiIcon :icon="groupAction === 'group' ? 'group' : 'ungroup'" />
    </button>
    <!-- Dupliquer -->
    <button class="btn" title="Dupliquer la sélection" @click="store.duplicateSelection()">
      <PiIcon icon="clone" />
    </button>
    <!-- Supprimer -->
    <button class="btn" title="Supprimer la sélection" @click="store.deleteSelection()">
      <PiIcon icon="trash-can" />
    </button>
    <!-- Menu -->
    <button class="btn" title="Plus d'actions" @click="menuOpen = true">
      <PiIcon icon="ellipsis" />
    </button>

    <Popover v-model="menuOpen">
      <!-- En-tête : type / nombre + œil + dupliquer + supprimer -->
      <div class="pn-sel-header">
        <span class="pn-sel-title">{{ headerLabel }}</span>
        <div class="pn-sel-header-actions">
          <button
            class="btn-icon"
            :title="store.selectionAllHidden ? 'Afficher' : 'Masquer'"
            @click="store.setSelectionVisibility(!store.selectionAllHidden)"
          >
            <PiIcon :icon="store.selectionAllHidden ? 'eye-slash' : 'eye'" />
          </button>
          <button class="btn-icon" title="Dupliquer" @click="store.duplicateSelection()">
            <PiIcon icon="clone" />
          </button>
          <button class="btn-icon del" title="Supprimer" @click="deleteAndClose()">
            <PiIcon icon="trash-can" />
          </button>
        </div>
      </div>

      <!-- Arrangement : z-order sur une ligne -->
      <div class="pn-sel-arrange">
        <span class="ts-label">Arrangement</span>
        <div class="pn-sel-arrange-row">
          <button class="btn-icon" title="Premier plan" @click="store.reorderSelection('front')"><PiIcon icon="z-front" /></button>
          <button class="btn-icon" title="Avancer" @click="store.reorderSelection('forward')"><PiIcon icon="z-forward" /></button>
          <button class="btn-icon" title="Reculer" @click="store.reorderSelection('backward')"><PiIcon icon="z-backward" /></button>
          <button class="btn-icon" title="Arrière-plan" @click="store.reorderSelection('back')"><PiIcon icon="z-back" /></button>
        </div>
      </div>

      <div class="pn-sel-sep" />

      <!-- Bloc propriétés contextuel -->
      <SelectionProperties />
    </Popover>
  </div>
</template>
```

> Le second popover `ColorPalette` est supprimé (la couleur passe dans le bloc propriétés).
> `ColorPalette.vue` reste dans le projet (utilisé ailleurs), on ne le supprime pas.

- [ ] **Step 2 : Build**

Run : `npm run build`
Expected : build OK (plus de référence à `ColorPalette` dans ce fichier).

- [ ] **Step 3 : Vérification manuelle (preview)**

Run : `npm run dev`
Vérifier :
- **objet unique** : la barre n'affiche pas le bouton groupe ; le popover montre le type, l'œil/dupliquer/supprimer, l'arrangement, puis couleur + épaisseur + trait + (selon la figure) flèches/remplissage/secteur ; éditer met à jour le canvas ; undo annule en une fois ;
- **multi** : la barre affiche **Grouper** ; le popover montre « N objets », un bouton Grouper, couleur + épaisseur + trait ; lot hétérogène → presets indéterminés, et choisir applique à tout ;
- **groupe unique** : la barre affiche **Dégrouper** ; le popover montre « Groupe » + Dégrouper + couleur/épaisseur/trait (récursif jusqu'aux feuilles) ;
- **œil** : masque/affiche la sélection ; l'icône reflète l'état.

- [ ] **Step 4 : Commit**

```bash
git add src/vue/components/SelectionToolbar.vue
git commit -m "feat(selection): barre + popover restructures (groupe, en-tete, arrangement, proprietes)"
```

---

## Task 6 : CSS — en-tête et ligne arrangement

**Files:**
- Modify: `src/styles/pi-note.css`

- [ ] **Step 1 : Ajouter les classes**

Ajouter à la fin de `src/styles/pi-note.css` (section commentée) :

```css
/* ── Popover de sélection : en-tête + arrangement + bloc propriétés ───────── */
.pn-sel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 2px 2px 8px;
}
.pn-sel-title {
  font-weight: 600;
  color: var(--pn-text);
}
.pn-sel-header-actions {
  display: flex;
  gap: 4px;
}
.pn-sel-arrange {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 2px;
}
.pn-sel-arrange-row {
  display: flex;
  gap: 6px;
}
.pn-sel-sep {
  height: 1px;
  background: var(--pn-border);
  margin: 8px 0;
}
.pn-sel-props {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
```

- [ ] **Step 2 : Build + vérification manuelle**

Run : `npm run build`
Expected : build OK.

Run : `npm run dev`
Vérifier : en-tête aligné (titre à gauche, 3 actions à droite), ligne arrangement avec 4 icônes alignées, séparateur net, bloc propriétés lisible.

- [ ] **Step 3 : Commit**

```bash
git add src/styles/pi-note.css
git commit -m "style(selection): en-tete + arrangement du popover de selection"
```

---

## Task 7 : Synchroniser la documentation

**Files:**
- Modify: `.claude/docs/pinote.md`

- [ ] **Step 1 : Mettre à jour `pinote.md`**

Lancer le skill `/sync-doc` (ou éditer manuellement) pour refléter :
- la barre `[mode][pivot][grouper/dégrouper*][dupliquer][supprimer][⋯]` (bouton groupe intelligent) ;
- le popover restructuré : en-tête (type/nombre + œil/dupliquer/supprimer), arrangement sur une ligne, bloc `SelectionProperties` (objet/groupe/multi) ;
- l'entrée d'historique `recolor` **renommée** `props` ; `Engine.updateSelectionProps`, `setSelectionHidden`, `selectionLeaves` ;
- store : `updateSelectionProps`, `setSelectionVisibility`, getters `selectionCommon`/`selectedSingleShape`/`selectionAllHidden` ;
- nouveau module pur `src/core/selection-props.ts` ;
- composant `SelectionProperties.vue`.

- [ ] **Step 2 : Commit**

```bash
git add .claude/docs/pinote.md
git commit -m "docs(selection): pinote.md reflete l'edition depuis la barre"
```

---

## Auto-revue

**Couverture de la spec :**
- §1 module pur `selection-props.ts` (`collectLeaves`/`commonProps`) → Task 1. ✓
- §2 type historique `props` → Task 2 step 2. ✓
- §3 Engine (`updateSelectionProps`, `setSelectionColor` délégué, `setSelectionHidden`, `selectionLeaves`, undo/redo) → Task 2. ✓
- §4 store (actions + getters `selectionCommon`/`selectedSingleShape`/`selectionAllHidden`) → Task 3. ✓
- §5 barre (bouton groupe intelligent) + popover (en-tête/arrangement/bloc) → Task 5. ✓
- §6 `SelectionProperties.vue` (3 cas + contrôles) → Task 4. ✓
- §7 CSS → Task 6. ✓
- §8 icônes (aucune nouvelle) → respecté (Tasks 4-5 réutilisent les clés existantes). ✓
- Note d'implémentation « pinote.md » → Task 7. ✓

**Scan placeholders :** aucun TODO/TBD ; code fourni in extenso.

**Cohérence des types :** `EditableProps` défini Task 1, consommé Tasks 3-4. `updateSelectionProps(patch: ShapePatch)` identique Engine (Task 2) / store (Task 3) / composant (Task 4 via `store.updateSelectionProps`). Entrée `props` `{changes:{shape,before,after}[]}` cohérente entre Task 2 (push) et undo/redo (Object.assign). Getters `selectionCommon`/`selectedSingleShape`/`selectionAllHidden` définis Task 3, lus Tasks 4-5. `groupAction` (barre) et `mode` (bloc) appliquent la même règle option (a).

**Hors-scope confirmé :** verrouillage des figures ; édition figure-par-figure dans un lot ; annulabilité de la visibilité.
