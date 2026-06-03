# Phase 1 — Barre du bas (dock unique) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fusionner `NoteTools.vue` (deux rangées + onglets + pastilles + popovers) en une **barre unique en bas** : `catégories | méta | outils + bouton formes scindé | ↶ ↷ | ⋮`.

**Architecture:** Un helper pur `dock-tools.ts` décrit la composition du dock (catégories, outils méta/principaux, liste des formes) et est testé en unitaire. Le store gagne un état `lastShapeTool`. `NoteTools.vue` est réécrit en une seule rangée ; le bouton formes scindé réutilise `ToolSelector` (icônes correctes, modes gérés) pour sa face principale et son sélecteur `▾`. L'undo/redo migre dans le dock et quitte la topbar de la sidebar + le mini-panneau.

**Tech Stack:** Vue 3 `<script setup>`, Pinia (`useNoteStore`), Vitest, CSS centralisé dans `src/styles/pi-note.css` (zéro `<style>` dans les `.vue`).

**Décision produit (validée par l'utilisateur le 2026-06-03) :** les contrôles que le dock cible abandonne — **couleur (2 slots), épaisseur, calque, zoom/fit, effacer** — sont **retirés dès la phase 1**. Leur foyer définitif arrive aux phases 2-4 (ruban, panneau réglages, tiroir). Régression transitoire assumée sur la branche `feature/redesign-interface` : couleur/épaisseur/calque indisponibles entre P1 et P2-P3. Le dock final est donc atteint immédiatement.

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/dock-tools.ts` | Logique pure : catégories, outils méta/principaux, `SHAPE_TOOLS`, `isShapeTool` | **Créer** |
| `tests/core/dock-tools.test.ts` | Tests unitaires du helper | **Créer** |
| `src/store/useNoteStore.ts` | Ajout de l'état `lastShapeTool` + suivi dans `selectTool` | **Modifier** |
| `src/vue/NoteTools.vue` | Réécriture complète en dock une rangée | **Remplacer** |
| `src/styles/pi-note.css` | Styles du bouton formes scindé + état désactivé des pastilles | **Modifier** |
| `src/vue/components/Sidebar/NoteSidebar.vue` | Retrait de l'undo/redo de la topbar | **Modifier** |
| `src/vue/NoteCanvas.vue` | Retrait du mini-panneau (undo/redo + ouvrir devenus redondants) | **Modifier** |

**Hors-scope phase 1 :** ruban couleur (P2), panneau réglages re-tap (P3), tiroir `⋮` repliable (P4), nettoyage du CSS mort et du code couleur 2 slots (P5). Le `⋮` se contente d'ouvrir la sidebar actuelle (`store.sidebarOpen = true`).

---

### Task 1 : Helper pur `dock-tools.ts`

**Files:**
- Create: `src/core/dock-tools.ts`
- Test: `tests/core/dock-tools.test.ts`

- [ ] **Step 1: Écrire le test qui échoue**

Créer `tests/core/dock-tools.test.ts` :

```ts
import {describe, it, expect} from 'vitest'
import {SHAPE_TOOLS, isShapeTool, dockToolsFor} from '../../src/core/dock-tools'

describe('dock-tools', () => {
  it('SHAPE_TOOLS liste les 7 formes dans l\'ordre du sélecteur', () => {
    expect(SHAPE_TOOLS).toEqual(['line', 'segment', 'vector', 'circle', 'rectangle', 'polygon', 'arc'])
  })

  it('isShapeTool : vrai pour une forme, faux pour pen/select/text', () => {
    expect(isShapeTool('circle')).toBe(true)
    expect(isShapeTool('vector')).toBe(true)
    expect(isShapeTool('pen')).toBe(false)
    expect(isShapeTool('select')).toBe(false)
    expect(isShapeTool('text')).toBe(false)
  })

  it('dockToolsFor(drawing) : méta = select/move/eraser, main = pen/highlighter (sans formes)', () => {
    const {meta, main} = dockToolsFor('drawing')
    expect(meta).toEqual(['select', 'move', 'eraser'])
    expect(main).toEqual(['pen', 'highlighter'])
    expect(main.some(isShapeTool)).toBe(false)
  })

  it('dockToolsFor(widgets) : méta = select/move, main = text/graph', () => {
    const {meta, main} = dockToolsFor('widgets')
    expect(meta).toEqual(['select', 'move'])
    expect(main).toEqual(['text', 'graph'])
  })
})
```

- [ ] **Step 2: Lancer le test pour vérifier qu'il échoue**

Run: `npx vitest run tests/core/dock-tools.test.ts`
Expected: FAIL — `Failed to resolve import '../../src/core/dock-tools'` (le module n'existe pas).

- [ ] **Step 3: Écrire l'implémentation minimale**

Créer `src/core/dock-tools.ts` :

```ts
import type {ToolType} from '../types'

/** Catégorie d'outils du dock : commute le jeu d'outils de dessin. */
export type DockCategory = 'drawing' | 'widgets'

/**
 * Outils géométriques, regroupés derrière le bouton « formes scindé » du dock.
 * Ordre = ordre d'affichage dans le sélecteur (▾).
 */
export const SHAPE_TOOLS: ToolType[] = ['line', 'segment', 'vector', 'circle', 'rectangle', 'polygon', 'arc']

/** Vrai si l'outil est une forme géométrique (représentée par le bouton scindé). */
export function isShapeTool(tool: ToolType): boolean {
  return SHAPE_TOOLS.includes(tool)
}

/** Jeu d'outils d'une catégorie. `main` exclut les formes (portées par le bouton scindé). */
export interface DockTools {
  meta: ToolType[]
  main: ToolType[]
}

/**
 * Outils visibles dans le dock pour une catégorie.
 * - meta : outils transverses (sélection, déplacer, gomme) présents dans les deux catégories.
 * - main : outils principaux de la catégorie, hors formes.
 */
export function dockToolsFor(category: DockCategory): DockTools {
  if (category === 'widgets') {
    return {meta: ['select', 'move'], main: ['text', 'graph']}
  }
  return {meta: ['select', 'move', 'eraser'], main: ['pen', 'highlighter']}
}
```

- [ ] **Step 4: Lancer le test pour vérifier qu'il passe**

Run: `npx vitest run tests/core/dock-tools.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/dock-tools.ts tests/core/dock-tools.test.ts
git commit -m "feat(dock): helper pur composition du dock (catégories, formes)"
```

---

### Task 2 : État `lastShapeTool` dans le store

**Files:**
- Modify: `src/store/useNoteStore.ts`

> Pas de test unitaire : instancier le store en Node tire des imports navigateur (pdf.js via `usePdfStore`/`PdfRenderer`). La logique de suivi repose sur `isShapeTool` (déjà testé Task 1) ; le câblage est vérifié en preview à la Task 3.

- [ ] **Step 1: Importer `isShapeTool`**

Dans `src/store/useNoteStore.ts`, juste après la ligne `import {ShapeFactory} from '@core/ShapeFactory'` :

```ts
import {ShapeFactory} from '@core/ShapeFactory'
import {isShapeTool} from '@core/dock-tools'
```

- [ ] **Step 2: Déclarer la référence `lastShapeTool`**

Juste après la ligne `const primaryColor = ref<string>(_cfg.defaults.colors.global)` :

```ts
  const primaryColor = ref<string>(_cfg.defaults.colors.global)

  /** Dernière forme géométrique choisie ; réactivée d'un tap par le bouton formes scindé du dock. */
  const lastShapeTool = ref<ToolType>('line')
```

- [ ] **Step 3: Mémoriser la forme dans `selectTool`**

Au tout début de `selectTool`, avant le `if (newTool === tool.tool) {` existant :

```ts
  function selectTool(newTool: ToolType) {
    if (isShapeTool(newTool)) lastShapeTool.value = newTool
    if (newTool === tool.tool) {
```

- [ ] **Step 4: Exposer `lastShapeTool` dans le `return`**

Dans le bloc `// Outil` de l'objet retourné, ajouter `lastShapeTool` :

```ts
    // Outil
    tool, toolMemory, toolSelectCount, selectTool, setToolWidth, setToolColor,
    lastShapeTool,
    primaryColor, activeColorSlot, setActiveColorSlot,
```

- [ ] **Step 5: Vérifier la compilation et la non-régression des tests**

Run: `npx vitest run`
Expected: PASS (suite complète inchangée, aucun test cassé).

- [ ] **Step 6: Commit**

```bash
git add src/store/useNoteStore.ts
git commit -m "feat(dock): état lastShapeTool (dernière forme utilisée)"
```

---

### Task 3 : Réécriture de `NoteTools.vue` en dock une rangée

**Files:**
- Modify (remplacement complet): `src/vue/NoteTools.vue`

> Réécriture totale : on supprime onglets-deux-rangées, pastilles couleur/épaisseur/calque/zoom/effacer, leurs popovers et la logique d'overflow mobile (les formes sont désormais repliées dans un seul bouton scindé, l'overflow ne sert plus). `ColorSelector` / `WidthSelector` / `ZoomControls` restent utilisés ailleurs (sidebar) : on retire seulement leur usage ici.

- [ ] **Step 1: Remplacer le contenu de `src/vue/NoteTools.vue`**

```vue
<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import ToolSelector from '@pi-vue/components/controls/ToolSelector.vue'
import {useNoteStore} from '../store/useNoteStore'
import PiIcon from '@pi-vue/components/PiIcon.vue'
import Popover from '@pi-vue/components/Popover.vue'
import {SHAPE_TOOLS, dockToolsFor, isShapeTool, type DockCategory} from '@core/dock-tools'

const store = useNoteStore()

// ── Catégories (Dessin / Widgets) ─────────────────────────────────────────────
const categories: { id: DockCategory; label: string; icon: string }[] = [
  {id: 'drawing', label: 'Dessin',  icon: 'pen-nib'},
  {id: 'widgets', label: 'Widgets', icon: 'tool-graph'},
]
const activeCategory = ref<DockCategory>('drawing')

const metaTools = computed(() => dockToolsFor(activeCategory.value).meta)
const mainTools = computed(() => dockToolsFor(activeCategory.value).main)
const showShapeButton = computed(() => activeCategory.value === 'drawing')

function selectCategory(cat: DockCategory) {
  activeCategory.value = cat
  const {meta, main} = dockToolsFor(cat)
  const tools = [...meta, ...main]
  const stillValid = tools.includes(store.tool.tool) || (cat === 'drawing' && isShapeTool(store.tool.tool))
  if (!stillValid) store.selectTool(tools[0])
}

// ── Bouton formes scindé (Dessin) ─────────────────────────────────────────────
// Face principale : ToolSelector avec la seule lastShapeTool (icône mode-aware + clic = sélection).
// Caret ▾ : ouvre le sélecteur des 7 formes. Toute sélection d'outil ferme le sélecteur.
const shapeSelectorOpen = ref(false)
watch(() => store.toolSelectCount, () => { shapeSelectorOpen.value = false })
</script>

<template>
	<div class="note-tools">
		<div class="nt-row">
			<!-- Catégories -->
			<button
				v-for="c in categories"
				:key="c.id"
				class="nt-tab"
				:class="{ active: activeCategory === c.id }"
				:title="c.label"
				@click="selectCategory(c.id)"
			>
				<PiIcon :icon="c.icon" />
				<span class="nt-tab-label">{{ c.label }}</span>
			</button>

			<div class="nt-tools-divider" />

			<!-- Outils méta (sélection, déplacer, gomme) -->
			<ToolSelector :tools="metaTools" />

			<div class="nt-tools-divider" />

			<!-- Outils principaux + bouton formes scindé -->
			<ToolSelector :tools="mainTools" />
			<div
				v-if="showShapeButton"
				class="nt-shape-split"
			>
				<ToolSelector :tools="[store.lastShapeTool]" />
				<button
					class="nt-chip nt-shape-caret"
					title="Choisir une forme"
					@click="shapeSelectorOpen = true"
				>
					<PiIcon icon="chevron-down" />
				</button>
			</div>

			<div class="nt-tools-divider" />

			<!-- Annuler / Rétablir -->
			<button
				class="nt-chip"
				:disabled="!store.canUndo"
				title="Annuler"
				@click="store.undo()"
			>
				<PiIcon icon="rotate-left" />
			</button>
			<button
				class="nt-chip"
				:disabled="!store.canRedo"
				title="Rétablir"
				@click="store.redo()"
			>
				<PiIcon icon="rotate-right" />
			</button>

			<div class="nt-tools-divider" />

			<!-- Menu (ouvre la sidebar ; tiroir repliable en phase 4) -->
			<button
				class="nt-chip"
				title="Menu"
				@click="store.sidebarOpen = true"
			>
				<PiIcon icon="ellipsis" />
			</button>
		</div>
	</div>

	<!-- Sélecteur de formes (▾) -->
	<Popover
		v-model="shapeSelectorOpen"
		title="Forme"
	>
		<ToolSelector
			class="nt-shape-grid"
			:tools="SHAPE_TOOLS"
		/>
	</Popover>
</template>
```

- [ ] **Step 2: Vérifier la compilation du bundle dev**

Run: `npm run dev`
Expected: démarrage Vite sans erreur de compilation TypeScript/Vue ; aucun import non résolu (`ColorSelector`, `WidthSelector`, `ZoomControls`, `reactive`, `LayerName` ne doivent plus apparaître dans le fichier).

- [ ] **Step 3: Vérifier en preview le critère de la phase**

Dans le navigateur (dev server) :
1. **Dessiner** au crayon, puis au surligneur — les deux faces s'activent.
2. **Bouton formes scindé** : taper la face principale → active la dernière forme ; taper `▾` → le sélecteur liste les 7 formes ; en choisir une (ex. cercle) → elle devient active ET la face principale affiche désormais le cercle.
3. **Catégories** : passer à `Widgets` → outils `texte`/`graphe` + méta `sélection`/`déplacer` ; revenir à `Dessin`.
4. **Annuler / Rétablir** depuis le dock : `↶` après un trait l'efface, `↷` le rétablit ; les boutons se grisent quand l'historique est vide.
5. **⋮** ouvre la sidebar.

- [ ] **Step 4: Commit**

```bash
git add src/vue/NoteTools.vue
git commit -m "feat(dock): NoteTools devient une barre unique en bas"
```

---

### Task 4 : Styles du dock (`pi-note.css`)

**Files:**
- Modify: `src/styles/pi-note.css`

> On ajoute uniquement les classes nouvelles (bouton scindé, état désactivé des pastilles). Le nettoyage du CSS devenu mort (pastilles couleur/épaisseur/calque, `nt-chip-fit-large`, transition `mini`) est reporté à la phase 5.

- [ ] **Step 1: Ajouter les styles du bouton formes scindé et de l'état désactivé**

Juste après le bloc `.nt-chip-more { ... }` (qui se termine par `}` vers la ligne 299 de `src/styles/pi-note.css`), insérer :

```css
/* Bouton formes scindé : face principale (ToolSelector) + caret ▾ */
.nt-shape-split {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}
.nt-shape-caret {
  width: 20px;
}
.nt-shape-caret svg { width: 12px; height: 12px; }

/* Grille du sélecteur de formes (popover ▾) */
.nt-shape-grid {
  flex-wrap: wrap;
  justify-content: center;
  max-width: 220px;
}

/* Pastilles désactivées (annuler / rétablir sans historique) */
.nt-chip:disabled {
  opacity: 0.4;
  cursor: default;
}
.nt-chip:disabled:hover {
  background: var(--pn-bg);
  border-color: var(--pn-border);
}
```

- [ ] **Step 2: Vérifier en preview**

Dans le navigateur (`npm run dev` toujours actif) :
- Le dock tient sur **une seule rangée**.
- Le caret `▾` est collé à la face principale du bouton formes.
- Les boutons `↶`/`↷` apparaissent estompés quand undo/redo est indisponible.
- Le popover `Forme` affiche les 7 formes en grille.

- [ ] **Step 3: Commit**

```bash
git add src/styles/pi-note.css
git commit -m "style(dock): bouton formes scindé et pastilles désactivées"
```

---

### Task 5 : Retrait de l'undo/redo redondant (sidebar + mini-panneau)

**Files:**
- Modify: `src/vue/components/Sidebar/NoteSidebar.vue`
- Modify: `src/vue/NoteCanvas.vue`

> L'undo/redo vit désormais dans le dock. On supprime ses doublons : le bloc `.undo-redo` de la topbar de la sidebar et le mini-panneau (dont le bouton « ouvrir » est remplacé par le `⋮` du dock).

- [ ] **Step 1: Retirer l'undo/redo de la topbar de la sidebar**

Dans `src/vue/components/Sidebar/NoteSidebar.vue`, supprimer le bloc `<div class="undo-redo"> ... </div>` (les deux boutons Annuler/Rétablir), ne laissant que le bouton de fermeture dans `sidebar-topbar-panel`. Le résultat doit être :

```html
				<div class="sidebar-topbar-panel">
					<button
						class="close-btn"
						title="Fermer le panneau"
						@click="store.sidebarOpen = false"
					>
						<PiIcon icon="chevron-right" />
					</button>
				</div>
```

- [ ] **Step 2: Retirer le mini-panneau de `NoteCanvas.vue`**

Dans `src/vue/NoteCanvas.vue`, supprimer entièrement le bloc commenté `<!-- Mini panel quand sidebar fermé -->` :

```html
		<!-- Mini panel quand sidebar fermé -->
		<transition name="mini">
			<div
				v-if="!store.sidebarOpen"
				class="mini-panel"
			>
				... (tout le contenu jusqu'au </transition>)
			</div>
		</transition>
```

La sidebar reste réouvrable via le bouton `⋮` du dock (`store.sidebarOpen = true`).

- [ ] **Step 3: Vérifier en preview**

Dans le navigateur :
- La topbar de la sidebar n'affiche plus l'undo/redo (seul le bouton de fermeture reste) ; aucun doublon avec le dock.
- Fermer la sidebar (bouton `>`), puis la rouvrir avec `⋮` du dock : aucune zone fantôme du mini-panneau.
- Annuler/Rétablir fonctionne toujours, exclusivement depuis le dock.

- [ ] **Step 4: Commit**

```bash
git add src/vue/components/Sidebar/NoteSidebar.vue src/vue/NoteCanvas.vue
git commit -m "refactor(dock): undo/redo migrent dans le dock (retrait des doublons)"
```

---

### Task 6 : Vérification finale de la phase

**Files:** aucun (vérification)

- [ ] **Step 1: Suite de tests verte**

Run: `npm run test`
Expected: PASS — y compris `tests/core/dock-tools.test.ts` ; aucune régression.

- [ ] **Step 2: Build de la librairie**

Run: `npm run build`
Expected: build `dist/pi-note.*` sans erreur.

- [ ] **Step 3: Revue preview du critère de phase (spec §Découpage, ligne « 1 »)**

Critère : « dessiner, changer d'outil, annuler, ouvrir le menu depuis la barre ». Vérifier les 4 dans `npm run dev` :
- [ ] Dessiner (crayon + surligneur)
- [ ] Changer d'outil (méta, principaux, bouton formes + `▾`, catégories Dessin/Widgets)
- [ ] Annuler / Rétablir depuis le dock
- [ ] Ouvrir le menu (`⋮` → sidebar)

> Rappel : couleur / épaisseur / calque sont volontairement indisponibles à ce stade (restaurés P2-P3). Ce n'est pas une régression à corriger en phase 1.

---

## Self-review

**Couverture spec (phase 1 = `catégories + méta + outils + formes scindé + ↶ ↷ + ⋮`) :**
- Catégories Dessin/Widgets → Task 3 (`categories`, `selectCategory`).
- Outils méta (select/move/eraser) → Task 1 (`dockToolsFor`) + Task 3 (`ToolSelector :tools="metaTools"`).
- Outils principaux (pen/highlighter ; text/graph) → Task 1 + Task 3.
- Bouton formes scindé (face = dernière forme, `▾` = sélecteur 7 formes) → Task 1 (`SHAPE_TOOLS`/`isShapeTool`) + Task 2 (`lastShapeTool`) + Task 3 (split + popover) + Task 4 (CSS).
- ↶ ↷ dans le dock → Task 3 ; retrait des doublons sidebar/mini-panneau → Task 5 (spec §6 « l'undo/redo quitte la topbar »).
- ⋮ ouvre la sidebar → Task 3 (`store.sidebarOpen = true`).

**Cohérence des types :** `DockCategory`, `SHAPE_TOOLS`, `isShapeTool`, `dockToolsFor`, `DockTools` définis Task 1 et utilisés à l'identique Tasks 2-3. `lastShapeTool: ref<ToolType>` exposé Task 2, lu Task 3 via `store.lastShapeTool`. `store.toolSelectCount` (existant) réutilisé pour fermer le popover.

**Absence de placeholders :** chaque étape de code fournit le contenu complet (helper, test, composant, CSS, éditions ciblées). Aucune référence à un symbole non défini.

**Notes de portabilité respectées :** zéro `<style>` dans les `.vue` (tout en `pi-note.css`), priorité au store (pas de prop drilling), réutilisation de `Popover.vue` et `ToolSelector.vue`, IDs via `ShapeFactory` inchangés.

---

## Execution Handoff

Plan complet, sauvegardé dans `.claude/docs/plans/2026-06-03-redesign-phase1-dock.md`.
