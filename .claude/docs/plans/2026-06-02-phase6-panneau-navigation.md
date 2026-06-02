# Phase 6 — Panneau Navigation (Implementation Plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remplacer le panneau « Historique » (liste plate) par un panneau « Navigation » : arbre des éléments de premier niveau, groupes dépliables, synchronisation bidirectionnelle avec la sélection canvas (mono + multi via Shift), œil/suppression par ligne.

**Architecture:** Le modèle d'arbre (aplati en lignes avec profondeur) est extrait dans un helper pur `src/core/navigator-rows.ts` (testable en node avec de vrais `Group`). Un nouveau composant `SidebarPanelNavigator.vue` consomme ce helper + le store et remplace `SidebarPanelHistory.vue` dans `NoteSidebar.vue`. La sélection passe par les actions store existantes (`highlightShape` / `toggleInSelection`), déjà synchronisées depuis l'Engine — la sync canvas→panneau est donc automatique via `store.selectedIds`.

**Tech Stack:** Vue 3 + Pinia, TypeScript, Vitest (node env, sans DOM).

---

## Contexte de cohérence (lire avant de commencer)

- Le panneau actuel `src/vue/components/Sidebar/SidebarPanelHistory.vue` est **déjà une liste plate de formes** (clic = `highlightShape`, œil = `toggleShapeVisibility`, poubelle = `destroyShape`). Ce n'est pas une chronologie. L'étape 6 le fait évoluer en arbre.
- `store.shapes` est `Adaptable[]` (éléments de premier niveau). Un groupe est une instance de `Group` (`src/shapes/Group.ts`) avec `children: Adaptable[]`. Détection : `shape instanceof Group`.
- `Group` possède un champ `hidden` ; `Engine.draw()` saute toute shape de premier niveau dont `hidden === true` (le groupe entier se cache donc via `toggleVisibility(group.id)`). `destroyById(group.id)` supprime le groupe entier.
- Sélection **premier niveau uniquement** (décision spec) : cliquer un enfant dans l'arbre sélectionne **son groupe parent**, comme sur le canvas.
- La sélection est déjà synchronisée Engine→store : `store.selectedIds` (et `selectedShapeId`) reflètent l'état canvas après n'importe quelle interaction. Le panneau lit `store.selectedIds` pour l'état actif → **bidirectionnel sans code supplémentaire**.
- Actions store existantes à réutiliser : `highlightShape(id)` (sélection unique, ou `null` pour désélectionner), `toggleInSelection(id)` (Shift), `toggleShapeVisibility(id)`, `destroyShape(id)`.
- Les boutons **undo/redo** sont déjà dans la topbar du sidebar (`NoteSidebar.vue`, `.undo-redo`). La spec demande qu'ils restent provisoirement dans ce panneau → **aucun changement** nécessaire.
- Le composant autonome `src/vue/NoteHistory.vue` n'est **monté nulle part** (legacy, déjà « muet ») — hors périmètre, ne pas y toucher.
- Styles : zéro `<style>` dans les `.vue` → tout dans `src/styles/pi-note.css`. Classes existantes réutilisables : `.history-body`, `.h-row`, `.h-row.active`, `.h-color`, `.h-label`, `.h-label.hidden`, `.btn-icon`, `.btn-icon.del`, `.sec-history` (max-height 33vh sur la section). Icônes existantes : `chevron-right`, `chevron-down`, `eye`, `eye-slash`, `trash-can`, `group`.

---

## File Structure

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/navigator-rows.ts` | Helper pur : aplatit `shapes` + groupes dépliés en lignes `{shape, depth, isGroup, childCount, parentId}` | Créer |
| `tests/core/navigator-rows.test.ts` | Tests unitaires du helper | Créer |
| `src/vue/components/Sidebar/SidebarPanelNavigator.vue` | Composant arbre : rend les lignes, gère expand/select/œil/suppr | Créer |
| `src/vue/components/Sidebar/SidebarPanelHistory.vue` | Remplacé par le Navigator | Supprimer |
| `src/vue/components/Sidebar/NoteSidebar.vue` | Importe le Navigator, titre « Navigation » | Modifier |
| `src/styles/pi-note.css` | Classes d'arbre (indentation, chevron de groupe, ligne enfant) | Modifier |
| `.claude/docs/pinote.md` | Doc panneau Navigation | Modifier |
| Mémoire `project_selection_multiple.md` | Avancement étape 6 | Modifier |

---

## Task 1 : Helper pur `navigator-rows.ts`

**Files:**
- Create: `src/core/navigator-rows.ts`
- Test: `tests/core/navigator-rows.test.ts`

- [ ] **Step 1 : Écrire le test qui échoue**

Create `tests/core/navigator-rows.test.ts` :

```ts
import {describe, it, expect} from 'vitest'
import {buildNavigatorRows} from '../../src/core/navigator-rows'
import {Group} from '../../src/shapes/Group'
import {Segment} from '../../src/shapes/Segment'

function seg(id: string) {
  return new Segment({x1: 0, y1: 0, x2: 1, y2: 1}, {id, layer: 'MAIN', tool: 'segment'})
}

describe('buildNavigatorRows', () => {
  it('liste plate : éléments de premier niveau en ordre inverse (plus récent en haut), depth 0', () => {
    const rows = buildNavigatorRows([seg('a'), seg('b')], new Set())
    expect(rows.map(r => r.shape.id)).toEqual(['b', 'a'])
    expect(rows.every(r => r.depth === 0 && !r.isGroup && r.parentId === null)).toBe(true)
  })

  it('groupe replié : une seule ligne, isGroup=true, childCount, enfants masqués', () => {
    const g = new Group([seg('c1'), seg('c2')], {id: 'group-1', layer: 'MAIN'})
    const rows = buildNavigatorRows([seg('a'), g], new Set())
    expect(rows.map(r => r.shape.id)).toEqual(['group-1', 'a'])
    const gRow = rows.find(r => r.shape.id === 'group-1')!
    expect(gRow.isGroup).toBe(true)
    expect(gRow.childCount).toBe(2)
  })

  it('groupe déplié : enfants insérés sous le groupe, depth 1, parentId = id du groupe, ordre inverse', () => {
    const g = new Group([seg('c1'), seg('c2')], {id: 'group-1', layer: 'MAIN'})
    const rows = buildNavigatorRows([g], new Set(['group-1']))
    expect(rows.map(r => r.shape.id)).toEqual(['group-1', 'c2', 'c1'])
    const children = rows.filter(r => r.depth === 1)
    expect(children.every(r => r.parentId === 'group-1' && !r.isGroup)).toBe(true)
  })

  it('un id déplié qui n\'est pas un groupe est ignoré', () => {
    const rows = buildNavigatorRows([seg('a')], new Set(['a']))
    expect(rows.map(r => r.shape.id)).toEqual(['a'])
    expect(rows[0].depth).toBe(0)
  })
})
```

- [ ] **Step 2 : Lancer le test pour vérifier qu'il échoue**

Run: `npx vitest run tests/core/navigator-rows.test.ts`
Expected: FAIL — `Cannot find module '../../src/core/navigator-rows'`.

- [ ] **Step 3 : Écrire l'implémentation**

Create `src/core/navigator-rows.ts` :

```ts
import type {Adaptable} from '../shapes/Adaptable'
import {Group} from '../shapes/Group'

/** Une ligne de l'arbre de navigation (modèle aplati avec profondeur). */
export interface NavigatorRow {
    shape: Adaptable
    /** 0 = premier niveau, 1 = enfant de groupe. */
    depth: number
    /** La shape est-elle un groupe (dépliable) ? */
    isGroup: boolean
    /** Nombre d'enfants si groupe, sinon 0. */
    childCount: number
    /** Id du groupe parent si depth > 0, sinon null. */
    parentId: string | null
}

/**
 * Aplatit la liste des éléments de premier niveau en lignes d'arbre.
 * Ordre d'affichage : du plus récent au plus ancien (inverse de `_shapes`),
 * cohérent avec l'ancien panneau Historique. Les groupes présents dans
 * `expanded` insèrent leurs enfants (eux aussi en ordre inverse) à `depth + 1`.
 */
export function buildNavigatorRows(shapes: readonly Adaptable[], expanded: ReadonlySet<string>): NavigatorRow[] {
    const out: NavigatorRow[] = []
    for (const shape of [...shapes].reverse()) {
        const group = shape instanceof Group ? shape : null
        out.push({
            shape,
            depth: 0,
            isGroup: group !== null,
            childCount: group ? group.children.length : 0,
            parentId: null,
        })
        if (group && expanded.has(shape.id)) {
            for (const child of [...group.children].reverse()) {
                out.push({shape: child, depth: 1, isGroup: false, childCount: 0, parentId: shape.id})
            }
        }
    }
    return out
}
```

- [ ] **Step 4 : Lancer le test pour vérifier qu'il passe**

Run: `npx vitest run tests/core/navigator-rows.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5 : Commit**

```bash
git add src/core/navigator-rows.ts tests/core/navigator-rows.test.ts
git commit -m "feat(navigator): helper pur d'aplatissement de l'arbre de navigation"
```

---

## Task 2 : Composant `SidebarPanelNavigator.vue`

**Files:**
- Create: `src/vue/components/Sidebar/SidebarPanelNavigator.vue`

- [ ] **Step 1 : Créer le composant**

Create `src/vue/components/Sidebar/SidebarPanelNavigator.vue` :

```vue
<script setup lang="ts">
import {computed, ref} from 'vue'
import PiIcon from '../PiIcon.vue'
import {useNoteStore} from '../../../store/useNoteStore'
import {buildNavigatorRows} from '../../../core/navigator-rows'

const store = useNoteStore()

const TOOL_LABEL: Record<string, string> = {
  pen: 'Stylo', highlighter: 'Surligneur', eraser: 'Gomme', select: 'Sélection',
  line: 'Droite', segment: 'Segment', vector: 'Vecteur', circle: 'Cercle',
  rectangle: 'Rectangle', polygon: 'Polygone', arc: 'Arc', move: 'Dépl.', text: 'Texte',
  graph: 'Graphe',
}

/** Ids des groupes dépliés (état local du panneau). */
const expanded = ref<Set<string>>(new Set())

const rows = computed(() => buildNavigatorRows(store.shapes, expanded.value))

function labelFor(row: { isGroup: boolean; shape: { tool: string }; childCount: number }): string {
  if (row.isGroup) return `Groupe (${row.childCount})`
  return TOOL_LABEL[row.shape.tool] ?? row.shape.tool
}

/** Cible de sélection : la shape elle-même (premier niveau) ou le groupe parent (enfant). */
function selectionTarget(row: { depth: number; shape: { id: string }; parentId: string | null }): string {
  return row.depth === 0 ? row.shape.id : (row.parentId as string)
}

function isActive(row: { depth: number; shape: { id: string }; parentId: string | null }): boolean {
  return store.selectedIds.includes(selectionTarget(row))
}

function onRowClick(row: { depth: number; shape: { id: string }; parentId: string | null }, event: MouseEvent) {
  const id = selectionTarget(row)
  if (event.shiftKey) store.toggleInSelection(id)
  else store.highlightShape(id)
}

function toggleExpand(id: string) {
  const next = new Set(expanded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expanded.value = next
}
</script>

<template>
  <div class="history-body">
    <div
      v-if="rows.length === 0"
      class="msg-empty"
    >
      Aucune forme
    </div>
    <div
      v-for="row in rows"
      :key="row.shape.id"
      class="h-row nav-row"
      :class="{ active: isActive(row), 'nav-child': row.depth === 1 }"
      @click="onRowClick(row, $event)"
    >
      <!-- Chevron d'expansion (groupes de premier niveau uniquement) -->
      <button
        v-if="row.isGroup"
        class="btn-icon nav-toggle"
        :title="expanded.has(row.shape.id) ? 'Replier' : 'Déplier'"
        @click.stop="toggleExpand(row.shape.id)"
      >
        <PiIcon :icon="expanded.has(row.shape.id) ? 'chevron-down' : 'chevron-right'" />
      </button>
      <span
        v-else-if="row.depth === 0"
        class="nav-toggle-spacer"
      />

      <span
        v-if="row.shape.color && !row.isGroup"
        class="h-color"
        :style="{ background: row.shape.color }"
      />
      <PiIcon
        v-else-if="row.isGroup"
        icon="group"
        class="nav-group-icon"
      />

      <span
        class="h-label"
        :class="{ hidden: row.shape.hidden }"
      >
        {{ labelFor(row) }}
      </span>

      <!-- Actions : premier niveau uniquement (enfants en lecture seule) -->
      <template v-if="row.depth === 0">
        <button
          class="btn-icon"
          :title="row.shape.hidden ? 'Afficher' : 'Cacher'"
          @click.stop="store.toggleShapeVisibility(row.shape.id)"
        >
          <PiIcon :icon="row.shape.hidden ? 'eye-slash' : 'eye'" />
        </button>
        <button
          class="btn-icon del"
          title="Supprimer"
          @click.stop="store.destroyShape(row.shape.id)"
        >
          <PiIcon icon="trash-can" />
        </button>
      </template>
    </div>
  </div>
</template>
```

- [ ] **Step 2 : Commit**

```bash
git add src/vue/components/Sidebar/SidebarPanelNavigator.vue
git commit -m "feat(navigator): composant SidebarPanelNavigator (arbre, groupes dépliables)"
```

---

## Task 3 : Câbler le Navigator dans `NoteSidebar.vue`

**Files:**
- Modify: `src/vue/components/Sidebar/NoteSidebar.vue`
- Delete: `src/vue/components/Sidebar/SidebarPanelHistory.vue`

- [ ] **Step 1 : Remplacer l'import**

Dans `NoteSidebar.vue`, remplacer la ligne d'import (ligne 3) :

```ts
import SidebarPanelHistory from './SidebarPanelHistory.vue'
```

par :

```ts
import SidebarPanelNavigator from './SidebarPanelNavigator.vue'
```

- [ ] **Step 2 : Renommer la variable d'ouverture**

Dans `NoteSidebar.vue`, remplacer (ligne 12) :

```ts
const openHistory = ref(false)
```

par :

```ts
const openNavigator = ref(false)
```

- [ ] **Step 3 : Mettre à jour la section dans le template**

Dans `NoteSidebar.vue`, remplacer tout le bloc de la section Historique (les lignes du `<!-- 1. Historique -->` jusqu'à la fin de son `</div>`) :

```html
			<!-- 1. Historique ───────────────────────────────── -->
			<div class="sec sec-history">
				<div class="sec-header-row">
					<button
						class="sec-header-btn"
						@click="openHistory = !openHistory"
					>
						<span class="sec-title">Historique</span>
						<span
							class="chevron"
							:class="{ open: openHistory }"
						><PiIcon icon="chevron-right" /></span>
					</button>
				</div>
				<sidebar-panel-history v-show="openHistory" />
			</div>
```

par :

```html
			<!-- 1. Navigation ───────────────────────────────── -->
			<div class="sec sec-history">
				<div class="sec-header-row">
					<button
						class="sec-header-btn"
						@click="openNavigator = !openNavigator"
					>
						<span class="sec-title">Navigation</span>
						<span
							class="chevron"
							:class="{ open: openNavigator }"
						><PiIcon icon="chevron-right" /></span>
					</button>
				</div>
				<sidebar-panel-navigator v-show="openNavigator" />
			</div>
```

(La classe CSS `sec-history` est conservée : c'est le hook de mise en page — max-height 33vh — réutilisé tel quel.)

- [ ] **Step 4 : Supprimer l'ancien composant**

```bash
git rm src/vue/components/Sidebar/SidebarPanelHistory.vue
```

- [ ] **Step 5 : Vérifier la compilation**

Run: `npx vue-tsc --noEmit -p tsconfig.json`
Expected: aucune NOUVELLE erreur. (Dette pré-existante tolérée : `Engine._pointerDownStroke` `addPoint` sans `pressure` ; imports `'../../types'` dans `controls/{Color,Layer,Width}Selector.vue`.) Aucune erreur ne doit mentionner `SidebarPanelHistory`, `openHistory` ou `navigator-rows`.

- [ ] **Step 6 : Commit**

```bash
git add src/vue/components/Sidebar/NoteSidebar.vue
git commit -m "feat(navigator): remplace le panneau Historique par Navigation dans le sidebar"
```

---

## Task 4 : Styles de l'arbre

**Files:**
- Modify: `src/styles/pi-note.css`

- [ ] **Step 1 : Ajouter les classes d'arbre**

Dans `src/styles/pi-note.css`, juste après le bloc `.h-label.hidden { ... }` (~ligne 675, fin de la section `SidebarPanelHistory`), ajouter :

```css
/* ---- SidebarPanelNavigator (arbre) ----------------------- */
.nav-row { gap: 4px; }

/* Chevron d'expansion de groupe + espaceur d'alignement pour les non-groupes. */
.nav-toggle { flex-shrink: 0; opacity: 0.7; }
.nav-toggle-spacer { width: 18px; flex-shrink: 0; }

/* Icône de groupe (remplace la pastille couleur). */
.nav-group-icon { width: 13px; height: 13px; flex-shrink: 0; opacity: 0.8; }

/* Lignes enfants : indentées, légèrement atténuées, non éditables. */
.nav-child { padding-left: 26px; }
.nav-child .h-label { font-size: 11.5px; color: var(--pn-text-muted); }
```

- [ ] **Step 2 : Build de vérification**

Run: `npm run build`
Expected: build OK (`dist/pi-note.*`), pas d'erreur de template/CSS.

- [ ] **Step 3 : Commit**

```bash
git add src/styles/pi-note.css
git commit -m "feat(navigator): styles de l'arbre (indentation, chevron, ligne enfant)"
```

---

## Task 5 : Vérification preview (manuelle)

**Files:** aucun (vérification fonctionnelle).

- [ ] **Step 1 : Lancer le dev server**

Run: `npm run dev`
Ouvrir l'URL locale. Rafraîchir la page (éviter un état HMR périmé). Ouvrir le sidebar, déplier la section « Navigation ».

- [ ] **Step 2 : Checklist de vérification preview** (à confirmer par l'utilisateur)

1. La section du sidebar s'appelle « Navigation » (plus « Historique »).
2. Les formes de premier niveau sont listées (plus récente en haut), avec pastille couleur + libellé + œil + poubelle.
3. Un groupe apparaît comme une ligne « Groupe (N) » avec une icône de groupe et un chevron d'expansion.
4. Cliquer le chevron déplie/replie le groupe : ses enfants s'affichent indentés en lecture seule (pas d'œil ni poubelle sur les enfants).
5. Cliquer une ligne sélectionne l'élément sur le canvas (mono). La barre flottante apparaît.
6. Shift+clic sur des lignes ajoute/retire de la sélection (multi).
7. Cliquer un enfant de groupe sélectionne le groupe entier (premier niveau).
8. Sélectionner sur le canvas surligne la (les) ligne(s) correspondante(s) dans le panneau (bidirectionnel) ; sélection multi → plusieurs lignes actives.
9. L'œil cache/affiche la forme (ou le groupe entier) ; la poubelle la supprime.
10. Les boutons undo/redo de la topbar du sidebar fonctionnent toujours.

- [ ] **Step 3 : Attendre la confirmation explicite de l'utilisateur** (ne pas cocher sans « oui »).

---

## Task 6 : Documentation et mémoire

**Files:**
- Modify: `.claude/docs/pinote.md`
- Modify: `C:\Users\basil\.claude\projects\C--websites-PiNote\memory\project_selection_multiple.md`

- [ ] **Step 1 : Mettre à jour `.claude/docs/pinote.md`**

Remplacer/compléter la mention du panneau Historique : le panneau « Navigation » (`SidebarPanelNavigator.vue`) remplace l'Historique — arbre des éléments de premier niveau via le helper pur `src/core/navigator-rows.ts` (`buildNavigatorRows`), groupes dépliables (état local `expanded`), sélection bidirectionnelle (`store.selectedIds`, Shift = multi), clic enfant → sélectionne le groupe parent, œil/suppr sur les lignes de premier niveau, undo/redo provisoirement dans la topbar du sidebar. `NoteHistory.vue` (autonome) reste du legacy non monté.

- [ ] **Step 2 : Mettre à jour la mémoire projet**

Marquer l'étape 6 comme terminée dans `project_selection_multiple.md` (avancement + ordre des étapes), prochaine étape = 7 (Drag-drop z-order).

- [ ] **Step 3 : Commit**

```bash
git add .claude/docs/pinote.md
git commit -m "docs(navigator): panneau Navigation (étape 6)"
```

---

## Self-Review (effectué à l'écriture)

- **Couverture spec §7 :** arbre des éléments de premier niveau (Task 1+2) ✓ ; groupes dépliables, enfants en lecture seule (Task 2, `depth===0` pour les actions) ✓ ; clic ↔ sélection bidirectionnelle, multi via Shift (Task 2, `highlightShape`/`toggleInSelection` + `store.selectedIds` pour l'état actif) ✓ ; œil + poubelle par ligne (Task 2) ✓ ; ordre figé (création), structure prête pour le z-order étape 7 (helper aplati réutilisable) ✓ ; ancien Historique muet/caché (Task 3, supprimé) ✓ ; undo/redo provisoires dans l'en-tête (déjà en topbar, inchangé) ✓.
- **Sélection premier niveau :** clic sur enfant → `selectionTarget` renvoie `parentId` (Task 2) ✓, cohérent avec le canvas.
- **Placeholders :** aucun — tout le code est fourni.
- **Cohérence des types :** `buildNavigatorRows(shapes, expanded): NavigatorRow[]` (Task 1) consommé tel quel par le composant (Task 2). `NavigatorRow` champs `{shape, depth, isGroup, childCount, parentId}` utilisés de façon cohérente.
- **Contrainte de test :** le composant Vue nécessite DOM + Pinia (indisponible en node) → seul le helper `navigator-rows.ts` est testé unitairement ; le composant est vérifié en preview (Task 5), conforme aux phases précédentes.
- **Risque :** la classe CSS `.sec-history` est volontairement conservée (hook de mise en page) malgré le renommage en « Navigation » — documenté en Task 3 Step 3.
