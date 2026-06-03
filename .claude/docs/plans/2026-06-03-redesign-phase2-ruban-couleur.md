# Phase 2 — Ruban couleur + modèle couleur global — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remplacer le modèle couleur à 2 slots par une **couleur unique partagée** (`currentColor`) + **récents** (`recentColors`), et exposer un **ruban de couleur** fin collé au-dessus du dock : 1 tap change la couleur de dessin, ou recolore la sélection si elle est active (annulable).

**Architecture:** Logique pure des récents extraite et testée (`recent-colors.ts`). L'Engine gagne une opération annulable `setSelectionColor` (nouveau type d'historique `recolor` stockant les couleurs avant/après par shape, car la recoloration mutate en place). Le store centralise `currentColor`/`recentColors` + `setColor` (aiguille vers sélection ou dessin) et persiste globalement. Un composant `ColorRibbon` (presets + `+`) et un `ColorPalette` réutilisable (récents + `ColorSelector`) couvrent l'UI ; le ruban se monte dans `NoteTools`, la palette est aussi branchée sur le `⋯` de la barre flottante.

**Tech Stack:** Vue 3 `<script setup>`, Pinia, Vitest, CSS dans `src/styles/pi-note.css` (zéro `<style>`).

**Spec :** `.claude/docs/specs/2026-06-02-redesign-interface-design.md` §2, §3, §5 (articulation « couleur commune » étape 9). Voir [[project_redesign_interface]].

**Rappels d'état (phase 1 déjà livrée) :** les 2 pastilles couleur et le popover couleur de `NoteTools` ont **déjà** été retirés. Le dessin lit la couleur via `store.tool.color` (`NoteCanvas.vue:168`). Les API 2 slots (`primaryColor`, `activeColorSlot`, `setActiveColorSlot`, `setToolColor`) n'ont plus aucun consommateur hors du store.

**Hors-scope (déféré phase 5) :** suppression du champ `color` dans le type `ToolMemory` (devient inerte ici), retrait de la section Propriétés, des bottom-sheets obsolètes, des presets `colorPresets` par utilisateur (appui long), nettoyage CSS mort.

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/recent-colors.ts` | Logique pure : insertion d'une couleur dans la liste des récents (dédup + plafond) | **Créer** |
| `tests/core/recent-colors.test.ts` | Tests unitaires | **Créer** |
| `src/core/Engine.ts` | `setSelectionColor` + type d'historique `recolor` + undo/redo | **Modifier** |
| `src/store/useNoteStore.ts` | `currentColor`/`recentColors`/`setColor`/`setSelectionColor` + persistance ; rewire `selectTool` ; retrait des API 2 slots | **Modifier** |
| `src/vue/components/ColorPalette.vue` | Palette réutilisable : récents + `ColorSelector` → `store.setColor` | **Créer** |
| `src/vue/components/ColorRibbon.vue` | Ruban : segments presets + `+` ouvrant la palette | **Créer** |
| `src/vue/NoteTools.vue` | Monte `<ColorRibbon />` au-dessus de la rangée du dock | **Modifier** |
| `src/vue/components/SelectionToolbar.vue` | Entrée couleur du `⋯` → palette (recolore la sélection) | **Modifier** |
| `src/styles/pi-note.css` | Styles ruban + palette + récents | **Modifier** |

---

### Task 1 : Helper pur `recent-colors.ts`

**Files:**
- Create: `src/core/recent-colors.ts`
- Test: `tests/core/recent-colors.test.ts`

- [ ] **Step 1: Écrire le test qui échoue**

Créer `tests/core/recent-colors.test.ts` :

```ts
import {describe, it, expect} from 'vitest'
import {pushRecentColor} from '../../src/core/recent-colors'

describe('pushRecentColor', () => {
  it('insère une nouvelle couleur en tête', () => {
    expect(pushRecentColor(['#aaa'], '#bbb', 8)).toEqual(['#bbb', '#aaa'])
  })

  it('déduplique : une couleur déjà présente remonte en tête sans doublon', () => {
    expect(pushRecentColor(['#aaa', '#bbb', '#ccc'], '#ccc', 8)).toEqual(['#ccc', '#aaa', '#bbb'])
  })

  it('plafonne la liste à `max`', () => {
    const list = ['#1', '#2', '#3', '#4', '#5', '#6', '#7', '#8']
    expect(pushRecentColor(list, '#9', 8)).toEqual(['#9', '#1', '#2', '#3', '#4', '#5', '#6', '#7'])
  })

  it('ne mute pas la liste d\'entrée', () => {
    const list = ['#aaa']
    pushRecentColor(list, '#bbb', 8)
    expect(list).toEqual(['#aaa'])
  })
})
```

- [ ] **Step 2: Lancer le test pour vérifier qu'il échoue**

Run: `npx vitest run tests/core/recent-colors.test.ts`
Expected: FAIL — `Cannot find module '../../src/core/recent-colors'`.

- [ ] **Step 3: Écrire l'implémentation**

Créer `src/core/recent-colors.ts` :

```ts
/**
 * Insère une couleur en tête de la liste des récents : déduplique (la couleur
 * remonte en tête si déjà présente) et plafonne à `max`. Ne mute pas l'entrée.
 */
export function pushRecentColor(list: readonly string[], color: string, max: number): string[] {
  const next = [color, ...list.filter(c => c !== color)]
  return next.slice(0, Math.max(0, max))
}
```

- [ ] **Step 4: Lancer le test pour vérifier qu'il passe**

Run: `npx vitest run tests/core/recent-colors.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/recent-colors.ts tests/core/recent-colors.test.ts
git commit -m "feat(color): helper pur récents (dédup + plafond)"
```

---

### Task 2 : Engine — `setSelectionColor` annulable (historique `recolor`)

**Files:**
- Modify: `src/core/Engine.ts` (union d'historique ~60-65, undo ~1182, redo ~1215, nouvelle méthode après `updateShapeProps` ~946)

> Pas de test unitaire : l'Engine dépend du canvas DOM et n'est pas instancié dans la suite (les tests core ciblent des helpers purs). Recoloration + undo/redo vérifiés en preview à la Task 8. Le nouveau type d'historique stocke les couleurs **avant/après par shape** (la recoloration mutate en place ; on ne peut pas réutiliser le motif `before/after` des arrays de références).

- [ ] **Step 1: Ajouter le type d'historique `recolor`**

Dans `src/core/Engine.ts`, dans l'union `HistoryEntry` (après la ligne `| { type: 'scale'; ids: string[]; factor: number; pivot: Point }`) :

```ts
    | { type: 'scale'; ids: string[]; factor: number; pivot: Point }
    | { type: 'recolor'; changes: { shape: Adaptable; before: string; after: string }[]; ids: string[] }
```

- [ ] **Step 2: Ajouter la méthode `setSelectionColor`**

Juste après la méthode `updateShapeProps(...) { ... }` (qui se termine par `this._safeSave()` puis `}` vers la ligne 946) :

```ts
    /**
     * Applique une couleur à toute la sélection, récursivement dans les groupes
     * (seules les feuilles se dessinent). Annulable. No-op si rien ne change.
     */
    setSelectionColor(color: string): void {
        if (this._selection.size === 0) return
        const leaves: Adaptable[] = []
        const collect = (s: Adaptable) => {
            if (s instanceof Group) s.children.forEach(collect)
            else leaves.push(s)
        }
        for (const id of this._selection) {
            const shape = this._shapes.find(s => s.id === id)
            if (shape) collect(shape)
        }
        const changes = leaves
            .filter(s => s.color !== color)
            .map(s => ({shape: s, before: s.color, after: color}))
        if (changes.length === 0) return
        for (const c of changes) c.shape.color = color
        this._history.push({type: 'recolor', changes, ids: [...this._selection]})
        this._redoStack = []
        this.draw()
        this._drawSelectionOverlay()
        this._safeSave()
    }
```

- [ ] **Step 3: Gérer `recolor` dans `undo()`**

Dans `undo()`, ajouter une branche avant le `} else {` final (après la branche `'scale'`) :

```ts
        } else if (entry.type === 'scale') {
            const inv = 1 / entry.factor
            for (const id of entry.ids) {
                const shape = this._shapes.find(s => s.id === id)
                if (shape) shape.scale(inv, entry.pivot)
            }
            this._selection = new Set(entry.ids)
        } else if (entry.type === 'recolor') {
            for (const c of entry.changes) c.shape.color = c.before
            this._selection = new Set(entry.ids)
        } else {
```

- [ ] **Step 4: Gérer `recolor` dans `redo()`**

Dans `redo()`, ajouter une branche avant le `} else {` final (après la branche `'scale'`) :

```ts
        } else if (entry.type === 'scale') {
            for (const id of entry.ids) {
                const shape = this._shapes.find(s => s.id === id)
                if (shape) shape.scale(entry.factor, entry.pivot)
            }
            this._selection = new Set(entry.ids)
        } else if (entry.type === 'recolor') {
            for (const c of entry.changes) c.shape.color = c.after
            this._selection = new Set(entry.ids)
        } else {
```

- [ ] **Step 5: Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur TypeScript.

- [ ] **Step 6: Commit**

```bash
git add src/core/Engine.ts
git commit -m "feat(color): Engine.setSelectionColor annulable (historique recolor)"
```

---

### Task 3 : Store — modèle couleur global

**Files:**
- Modify: `src/store/useNoteStore.ts`

> Vérifié en preview (le store tire des imports navigateur via pdf.js, non instanciable en Node). La logique pure des récents est couverte Task 1.

- [ ] **Step 1: Importer `watch` et le helper récents**

Ligne 2, ajouter `watch` :

```ts
import {reactive, ref, shallowRef, watch} from 'vue'
```

Après `import {isShapeTool} from '@core/dock-tools'` :

```ts
import {isShapeTool} from '@core/dock-tools'
import {pushRecentColor} from '@core/recent-colors'
```

- [ ] **Step 2: Ajouter les constantes et le chargement des préférences couleur**

Juste après la ligne `const COUNTER_KEY = 'pi_note_page_counter'` (~ligne 25), ajouter au niveau module :

```ts
const COLORS_KEY = 'pi_note_colors'
const RECENT_MAX = 8

/** Charge les préférences couleur globales (hors page). Tolère un stockage absent/corrompu. */
function _loadColors(fallback: string): { current: string; recent: string[] } {
  try {
    const raw = localStorage.getItem(COLORS_KEY)
    if (raw) {
      const p = JSON.parse(raw)
      if (typeof p?.current === 'string') {
        const recent = Array.isArray(p?.recent) ? p.recent.filter((c: unknown) => typeof c === 'string') : []
        return {current: p.current, recent}
      }
    }
  } catch { /* prefs invalides → défaut */ }
  return {current: fallback, recent: []}
}
```

- [ ] **Step 3: Remplacer le bloc des 2 slots par la couleur unique + récents**

Remplacer ce bloc (~lignes 96-101) :

```ts
  /** Slot de couleur actif : 'global' (primaryColor partagé) ou 'dynamic' (toolMemory[tool].color) */
  type ColorSlot = 'global' | 'dynamic'
  const activeColorSlot = ref<ColorSlot>('dynamic')
  /** Couleur globale partagée entre tous les outils (slot 'global') */
  const primaryColor = ref<string>(_cfg.defaults.colors.global)
```

par :

```ts
  /** Couleur unique partagée par tous les outils (remplace primaryColor + le slot dynamique). */
  const _initColors = _loadColors(_cfg.defaults.colors.global)
  const currentColor = ref<string>(_initColors.current)
  /** Couleurs récemment choisies (plafonnées), pour la palette. Persistées globalement. */
  const recentColors = ref<string[]>(_initColors.recent)
  tool.color = currentColor.value

  // Persistance globale des préférences couleur (indépendante de la page courante).
  watch([currentColor, recentColors], () => {
    localStorage.setItem(COLORS_KEY, JSON.stringify({current: currentColor.value, recent: recentColors.value}))
  })
```

- [ ] **Step 4: Rewire `selectTool` (couleur unique, plus de slot)**

Remplacer ce bloc dans `selectTool` :

```ts
    // On ne mémorise tool.color → toolMemory que si on était sur le slot dynamic ;
    // sinon tool.color venait de primaryColor et n'a pas à polluer toolMemory.
    if (activeColorSlot.value === 'dynamic') {
      toolMemory[tool.tool].color = tool.color
    }
    toolMemory[tool.tool].width = tool.width

    tool.tool = newTool
    tool.color = activeColorSlot.value === 'global'
      ? primaryColor.value
      : toolMemory[newTool].color
    tool.width = toolMemory[newTool].width
    toolSelectCount.value++
```

par :

```ts
    toolMemory[tool.tool].width = tool.width

    tool.tool = newTool
    tool.color = currentColor.value     // couleur unique partagée
    tool.width = toolMemory[newTool].width
    toolSelectCount.value++
```

- [ ] **Step 5: Remplacer `setToolColor`/`setActiveColorSlot` par `setColor`/`setSelectionColor`**

Remplacer ce bloc (~lignes 154-170) :

```ts
  /** Met à jour la couleur du slot actif (et de tool.color). La gomme ne mémorise jamais. */
  function setToolColor(color: string) {
    tool.color = color
    if (tool.tool === 'eraser') return
    if (activeColorSlot.value === 'global') {
      primaryColor.value = color
    } else {
      toolMemory[tool.tool].color = color
    }
  }

  /** Bascule sur un slot de couleur : active la couleur correspondante pour l'outil courant. */
  function setActiveColorSlot(slot: ColorSlot) {
    activeColorSlot.value = slot
    if (tool.tool === 'eraser') return
    tool.color = slot === 'global' ? primaryColor.value : toolMemory[tool.tool].color
  }
```

par :

```ts
  /** Recolore la sélection (annulable) via l'Engine, puis resynchronise. */
  function setSelectionColor(color: string) {
    engine.value?.setSelectionColor(color)
    syncFromEngine()
    refreshSelectionBounds()
  }

  /**
   * Point d'entrée unique de choix de couleur (ruban / palette).
   * Sélection active → recolore la sélection ; sinon → couleur de dessin courante.
   * Dans les deux cas, alimente les récents.
   */
  function setColor(color: string) {
    if (selectedIds.value.length > 0) {
      setSelectionColor(color)
    } else {
      currentColor.value = color
      tool.color = color
    }
    recentColors.value = pushRecentColor(recentColors.value, color, RECENT_MAX)
  }
```

- [ ] **Step 6: Mettre à jour l'objet retourné**

Remplacer ces lignes du `return` :

```ts
    tool, toolMemory, toolSelectCount, selectTool, setToolWidth, setToolColor,
    lastShapeTool, setToolMode,
    primaryColor, activeColorSlot, setActiveColorSlot,
```

par :

```ts
    tool, toolMemory, toolSelectCount, selectTool, setToolWidth,
    lastShapeTool, setToolMode,
    currentColor, recentColors, setColor, setSelectionColor,
```

- [ ] **Step 7: Vérifier compilation + non-régression**

Run: `npm run build && npx vitest run`
Expected: build sans erreur ; 76 tests passent (72 existants + 4 récents).

- [ ] **Step 8: Commit**

```bash
git add src/store/useNoteStore.ts
git commit -m "feat(color): modèle couleur global (currentColor + recents), retrait des 2 slots"
```

---

### Task 4 : Composant `ColorPalette.vue` (réutilisable)

**Files:**
- Create: `src/vue/components/ColorPalette.vue`
- Modify: `src/styles/pi-note.css`

> Palette complète = récents + `ColorSelector` (presets de base + dégradé custom). Émet `picked` pour que le parent ferme son popover. `store.setColor` aiguille seul vers sélection ou dessin.

- [ ] **Step 1: Créer le composant**

Créer `src/vue/components/ColorPalette.vue` :

```vue
<script setup lang="ts">
import {useNoteStore} from '../../store/useNoteStore'
import ColorSelector from './controls/ColorSelector.vue'

const store = useNoteStore()

const emit = defineEmits<{ picked: [color: string] }>()

function onPick(color: string) {
  store.setColor(color)
  emit('picked', color)
}
</script>

<template>
	<div class="color-palette">
		<div
			v-if="store.recentColors.length"
			class="cp-recents"
		>
			<button
				v-for="c in store.recentColors"
				:key="c"
				class="cp-recent"
				:style="{ background: c }"
				:title="c"
				@click="onPick(c)"
			/>
		</div>
		<ColorSelector
			:model-value="store.currentColor"
			:tool="store.tool.tool"
			@pick="onPick"
		/>
	</div>
</template>
```

- [ ] **Step 2: Ajouter les styles de la palette**

Dans `src/styles/pi-note.css`, à la fin du fichier, ajouter :

```css
/* === Palette couleur réutilisable (ruban « + » et barre flottante) === */
.color-palette { display: flex; flex-direction: column; gap: 12px; }
.cp-recents { display: flex; flex-wrap: wrap; gap: 6px; }
.cp-recent {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  border: 1px solid rgba(0, 0, 0, 0.15);
  cursor: pointer;
  padding: 0;
}
```

- [ ] **Step 3: Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur.

- [ ] **Step 4: Commit**

```bash
git add src/vue/components/ColorPalette.vue src/styles/pi-note.css
git commit -m "feat(color): composant ColorPalette (récents + sélecteur custom)"
```

---

### Task 5 : Ruban de couleur `ColorRibbon.vue` + montage dans le dock

**Files:**
- Create: `src/vue/components/ColorRibbon.vue`
- Modify: `src/vue/NoteTools.vue`
- Modify: `src/styles/pi-note.css`

> Le ruban se monte **dans** `NoteTools` (`.note-tools` est en `flex-direction: column`) : placé au-dessus de `.nt-row`, il hérite de la largeur du dock. Segments = `getConfig().colorPresets`, toujours visibles ; `+` ouvre la palette.

- [ ] **Step 1: Créer le composant**

Créer `src/vue/components/ColorRibbon.vue` :

```vue
<script setup lang="ts">
import {computed, ref} from 'vue'
import {useNoteStore} from '../../store/useNoteStore'
import {getConfig} from '../../config/PiNoteConfig'
import Popover from './Popover.vue'
import ColorPalette from './ColorPalette.vue'

const store = useNoteStore()
const presets = getConfig().colorPresets
const paletteOpen = ref(false)

/** Segment actif : le preset dont la valeur correspond à la couleur de dessin courante. */
const activeValue = computed(() => store.currentColor)
</script>

<template>
	<div class="color-ribbon">
		<button
			v-for="p in presets"
			:key="p.value"
			class="cr-seg"
			:class="{ active: activeValue === p.value }"
			:style="{ background: p.value }"
			:title="p.label"
			@click="store.setColor(p.value)"
		/>
		<button
			class="cr-more"
			title="Palette complète"
			@click="paletteOpen = true"
		>+</button>
	</div>

	<Popover
		v-model="paletteOpen"
		title="Couleur"
	>
		<ColorPalette @picked="paletteOpen = false" />
	</Popover>
</template>
```

- [ ] **Step 2: Monter le ruban dans `NoteTools.vue`**

Dans `src/vue/NoteTools.vue`, ajouter l'import après `import Popover from '@pi-vue/components/Popover.vue'` :

```ts
import Popover from '@pi-vue/components/Popover.vue'
import ColorRibbon from '@pi-vue/components/ColorRibbon.vue'
```

Puis insérer `<ColorRibbon />` comme premier enfant de `.note-tools`, au-dessus de la rangée :

```html
	<div class="note-tools">
		<ColorRibbon />
		<div class="nt-row">
```

- [ ] **Step 3: Ajouter les styles du ruban**

Dans `src/styles/pi-note.css`, juste avant le bloc `/* === Palette couleur réutilisable ... === */` ajouté à la Task 4, insérer :

```css
/* === Ruban de couleur : bande fine collée au-dessus du dock === */
.color-ribbon {
  display: flex;
  align-items: stretch;
  height: 14px;
  gap: 2px;
}
.cr-seg {
  flex: 1;
  min-width: 0;
  border: none;
  border-radius: 3px;
  cursor: pointer;
  padding: 0;
}
/* Segment actif : encadré + ergot intérieur, sans décalage de mise en page */
.cr-seg.active {
  box-shadow: inset 0 0 0 2px var(--pn-bg), inset 0 0 0 3px var(--pn-text);
}
.cr-more {
  flex: 0 0 auto;
  width: 18px;
  border: 1px solid var(--pn-border);
  border-radius: 3px;
  background: var(--pn-bg);
  cursor: pointer;
  font-size: 13px;
  line-height: 1;
  color: var(--pn-text-muted);
  padding: 0;
}
.cr-more:hover { background: var(--pn-bg-hover); }
```

- [ ] **Step 4: Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur.

- [ ] **Step 5: Vérifier en preview**

Run: `npm run dev`
1. Le ruban fin apparaît collé au-dessus du dock, largeur du dock, presets visibles.
2. Taper un segment change la couleur de dessin (dessiner ensuite → nouvelle couleur) ; le segment actif porte le repère.
3. Le `+` ouvre la palette (récents + presets de base + dégradé custom).

- [ ] **Step 6: Commit**

```bash
git add src/vue/components/ColorRibbon.vue src/vue/NoteTools.vue src/styles/pi-note.css
git commit -m "feat(color): ruban de couleur collé au dock (presets 1 tap + palette)"
```

---

### Task 6 : Barre flottante — entrée couleur de la sélection

**Files:**
- Modify: `src/vue/components/SelectionToolbar.vue`

> Remplace l'item désactivé « Couleur commune (à venir) » par un accès à la palette : sélection active → `store.setColor` recolore (annulable). La couleur commune par presets passe surtout par le ruban ; le `⋯` donne accès à la **palette complète** (custom) pour la sélection.

- [ ] **Step 1: Importer la palette et ajouter l'état d'ouverture**

Dans `src/vue/components/SelectionToolbar.vue`, après `import Popover from './Popover.vue'` :

```ts
import Popover from './Popover.vue'
import ColorPalette from './ColorPalette.vue'
```

Après `const menuOpen = ref(false)` :

```ts
const menuOpen = ref(false)
const paletteOpen = ref(false)

/** Ouvre la palette de couleur de la sélection (ferme le menu). */
function openPalette() {
  menuOpen.value = false
  paletteOpen.value = true
}
```

- [ ] **Step 2: Remplacer l'item désactivé par l'ouverture de la palette**

Remplacer ce bloc :

```html
      <!-- Couleur commune : emplacement réservé (étape 8) -->
      <button
        class="pn-menu-item"
        disabled
        title="Bientôt disponible"
      >
        <PiIcon icon="palette" /><span>Couleur commune <em>(à venir)</em></span>
      </button>
```

par :

```html
      <!-- Couleur de la sélection : palette complète (recolore via store.setColor) -->
      <button
        class="pn-menu-item"
        @click="openPalette()"
      >
        <PiIcon icon="palette" /><span>Couleur de la sélection</span>
      </button>
```

- [ ] **Step 3: Ajouter le popover palette après le popover menu**

Juste après la balise fermante `</Popover>` du menu (avant `</div>`) :

```html
    </Popover>

    <Popover
      v-model="paletteOpen"
      title="Couleur de la sélection"
    >
      <ColorPalette @picked="paletteOpen = false" />
    </Popover>
  </div>
```

- [ ] **Step 4: Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur.

- [ ] **Step 5: Commit**

```bash
git add src/vue/components/SelectionToolbar.vue
git commit -m "feat(color): entrée couleur de la sélection dans la barre flottante"
```

---

### Task 7 : Vérification finale de la phase

**Files:** aucun (vérification)

- [ ] **Step 1: Suite de tests verte**

Run: `npm run test`
Expected: PASS — dont `tests/core/recent-colors.test.ts` ; aucune régression.

- [ ] **Step 2: Build de la librairie**

Run: `npm run build`
Expected: build `dist/pi-note.*` sans erreur.

- [ ] **Step 3: Revue preview du critère de phase (spec §Découpage, ligne « 2 »)**

Critère : « changer de couleur en 1 tap ; recolorer une sélection ». Dans `npm run dev` :
- [ ] **1 tap couleur** : taper un segment du ruban, dessiner → la nouvelle couleur s'applique.
- [ ] **Recolorer une sélection** : sélectionner des objets, taper un segment du ruban → les objets changent de couleur ; `↶` annule, `↷` rétablit.
- [ ] **Palette `+`** : récents alimentés au fil des choix ; couleur custom via le dégradé.
- [ ] **Couleur de la sélection via `⋯`** : ouvre la palette, choisir une couleur custom → recolore la sélection (annulable).
- [ ] **Persistance** : recharger la page → `currentColor` et récents conservés.
- [ ] **Surligneur** : sa transparence de rendu survit au changement de couleur (on partage la teinte, pas l'alpha).

---

## Self-review

**Couverture spec :**
- §2 Ruban (presets contigus, segment actif repéré, `+` → palette presets+récents+custom) → Tasks 4-5.
- §2 Comportement au tap (sélection active → recolore ; sinon couleur de dessin) → Task 3 `setColor` + Task 2 `setSelectionColor`.
- §3 `currentColor` unique + `recentColors` plafonné + persistance → Task 3 ; alimentation des récents → `setColor` (Task 3) + helper (Task 1).
- §3 Suppression `activeColorSlot`/`setActiveColorSlot`/`primaryColor`/`setToolColor` → Task 3. (Champ `color` de `ToolMemory` rendu inerte ici, suppression du type **déférée phase 5** — noté en en-tête.)
- §3 Épaisseur/calque par outil inchangés → `selectTool` conserve `toolMemory[tool].width` (Task 3).
- §3 Transparence surligneur = propriété de rendu, survit → aucun code couleur ne touche l'alpha ; vérifié preview (Task 7).
- §5 articulation « couleur commune » (étape 9 sélection) absorbée par le ruban + entrée `⋯` → Tasks 5-6.

**Cohérence des types/signatures :** `pushRecentColor(list, color, max)` défini Task 1, utilisé Task 3. `Engine.setSelectionColor(color)` (Task 2) appelé par `store.setSelectionColor` (Task 3). `store.setColor`/`currentColor`/`recentColors` (Task 3) consommés par `ColorPalette`/`ColorRibbon` (Tasks 4-5) et `SelectionToolbar` (Task 6). Type d'historique `recolor` ajouté à l'union et géré dans undo() et redo() (Task 2). `ColorPalette` émet `picked` ; tous les parents l'écoutent pour fermer (`@picked="...=false"`).

**Placeholders :** aucun — chaque étape fournit le code complet ou l'édition exacte.

**Portabilité :** zéro `<style>` (CSS dans `pi-note.css`), réutilisation de `Popover.vue` et `ColorSelector.vue`, priorité au store. Drawing inchangé (lit toujours `store.tool.color`, maintenu = `currentColor`).

---

## Execution Handoff

Plan complet, sauvegardé dans `.claude/docs/plans/2026-06-03-redesign-phase2-ruban-couleur.md`.
