# Dock adaptatif (responsive largeur × densité) — Plan d'implémentation

> **Statut : LIVRÉ** (branche `feature/dock-adaptatif`). Les 9 tasks ont été exécutées. Des
> ajustements issus de la revue preview (poignée glissable, badge discret, manipulation sous le
> dock, niveau ultra-compact, déclencheur `window.resize`) sont consignés dans la spec, section
> « Écarts à l'implémentation ».

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rendre le dock utilisable sur mobile et desktop en le repliant automatiquement selon la largeur disponible et en réglant manuellement sa densité (nombre de rangées), avec des boutons multi-mode (badge `+`) et des tiroirs pour les groupes repliés.

**Architecture:** Le helper pur `dock-tools.ts` décrit les jeux d'outils et la logique de cycle de mode (testée en unitaire). Le store gagne `dockDensity` (persisté) et `lastPenTool`. `ToolSelector.vue` gère le badge `+` et le cycle de mode au re-tap. `NoteTools.vue` est réécrit : une rangée outils qui se replie via `ResizeObserver` (formes → `forme+`, puis stylos → `stylo+`), plus des rangées conditionnelles (ruban couleur, manipulation) pilotées par la densité. La sidebar perd sa section Zoom (migrée au dock).

**Tech Stack:** Vue 3 `<script setup>`, Pinia (`useNoteStore`), Vitest, CSS centralisé dans `src/styles/pi-note.css` (zéro `<style>` dans les `.vue`).

**Référence spec :** `.claude/docs/specs/2026-06-14-dock-adaptatif-design.md`

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/dock-tools.ts` | Jeux d'outils (`META_TOOLS`/`PEN_TOOLS`/`WIDGET_TOOLS`/`SHAPE_TOOLS`), `isPenTool`, `nextModeId` | **Modifier** |
| `tests/core/dock-tools.test.ts` | Tests unitaires du helper | **Modifier** |
| `src/store/useNoteStore.ts` | `dockDensity` persisté + `cycleDockDensity` + `lastPenTool` | **Modifier** |
| `src/vue/components/controls/ToolSelector.vue` | Badge `+` + cycle de mode au re-tap de l'outil actif | **Modifier** |
| `src/vue/NoteTools.vue` | Réécriture : repli responsive + rangées par densité + tiroirs | **Remplacer** |
| `src/styles/pi-note.css` | Badge `+`, bouton « barre », rangée manipulation, pastille couleur compacte, rangée outils non-wrappante | **Modifier** |
| `src/vue/components/Sidebar/NoteSidebar.vue` | Retrait de la section Zoom (migrée au dock) | **Modifier** |

**Ordre de sécurité :** `dockToolsFor`/`DockCategory` (catégories) et le re-tap `toolSettingsOpen` restent en place jusqu'à ce que `NoteTools.vue` soit réécrit (Task 5), puis sont retirés au nettoyage (Task 8). Le build reste vert après chaque task.

---

### Task 1 : Helper `dock-tools.ts` — jeux d'outils + cycle de mode

**Files:**
- Modify: `src/core/dock-tools.ts`
- Test: `tests/core/dock-tools.test.ts`

- [ ] **Step 1: Ajouter les cas de test (en plus de l'existant)**

Dans `tests/core/dock-tools.test.ts`, remplacer la ligne d'import du haut par :

```ts
import {
  SHAPE_TOOLS, isShapeTool, dockToolsFor, toolHasSettings,
  META_TOOLS, PEN_TOOLS, WIDGET_TOOLS, isPenTool, nextModeId,
} from '../../src/core/dock-tools'
```

Puis ajouter, après le `describe('toolHasSettings', ...)` existant :

```ts
describe('jeux d\'outils du dock', () => {
  it('META_TOOLS = select/move/eraser', () => {
    expect(META_TOOLS).toEqual(['select', 'move', 'eraser'])
  })
  it('PEN_TOOLS = pen/highlighter', () => {
    expect(PEN_TOOLS).toEqual(['pen', 'highlighter'])
  })
  it('WIDGET_TOOLS = text/graph', () => {
    expect(WIDGET_TOOLS).toEqual(['text', 'graph'])
  })
  it('isPenTool : vrai pour pen/highlighter, faux sinon', () => {
    expect(isPenTool('pen')).toBe(true)
    expect(isPenTool('highlighter')).toBe(true)
    expect(isPenTool('line')).toBe(false)
    expect(isPenTool('select')).toBe(false)
  })
})

describe('nextModeId', () => {
  it('cycle sur le mode suivant', () => {
    expect(nextModeId(['a', 'b', 'c'], 'a')).toBe('b')
    expect(nextModeId(['a', 'b', 'c'], 'b')).toBe('c')
  })
  it('revient au premier après le dernier', () => {
    expect(nextModeId(['a', 'b', 'c'], 'c')).toBe('a')
  })
  it('mode courant inconnu → premier mode', () => {
    // indexOf('z') = -1 → (-1 + 1) % 2 = 0 → premier mode
    expect(nextModeId(['a', 'b'], 'z')).toBe('a')
  })
  it('liste vide → renvoie le courant', () => {
    expect(nextModeId([], 'x')).toBe('x')
  })
})
```

- [ ] **Step 2: Lancer le test pour vérifier qu'il échoue**

Run: `npx vitest run tests/core/dock-tools.test.ts`
Expected: FAIL — `META_TOOLS`/`PEN_TOOLS`/`WIDGET_TOOLS`/`isPenTool`/`nextModeId` non exportés.

- [ ] **Step 3: Ajouter les exports dans `dock-tools.ts`**

Dans `src/core/dock-tools.ts`, juste après la ligne `export const SHAPE_TOOLS: ToolType[] = [...]`, ajouter :

```ts
/** Outils transverses, toujours à plat dans le dock. */
export const META_TOOLS: ToolType[] = ['select', 'move', 'eraser']

/** Stylos (groupe repliable « stylo+ »). */
export const PEN_TOOLS: ToolType[] = ['pen', 'highlighter']

/** Widgets (tiroir dédié, extensible). */
export const WIDGET_TOOLS: ToolType[] = ['text', 'graph']

/** Vrai si l'outil est un stylo (groupe repliable « stylo+ »). */
export function isPenTool(tool: ToolType): boolean {
  return PEN_TOOLS.includes(tool)
}

/**
 * Mode suivant dans le cycle (re-tap d'un outil multi-mode actif).
 * Liste vide → renvoie le mode courant inchangé.
 */
export function nextModeId(modeIds: string[], current: string): string {
  if (modeIds.length === 0) return current
  const i = modeIds.indexOf(current)
  return modeIds[(i + 1) % modeIds.length]
}
```

- [ ] **Step 4: Lancer le test pour vérifier qu'il passe**

Run: `npx vitest run tests/core/dock-tools.test.ts`
Expected: PASS (cas existants + nouveaux).

- [ ] **Step 5: Commit**

```bash
git add src/core/dock-tools.ts tests/core/dock-tools.test.ts
git commit -m "feat(dock): jeux d'outils meta/pen/widget + nextModeId (cycle)"
```

---

### Task 2 : Store — densité persistée + dernier stylo

**Files:**
- Modify: `src/store/useNoteStore.ts`

> Pas de test unitaire : instancier le store en Node tire des imports navigateur (pdf.js). Le câblage est vérifié en preview (Task 5) ; `nextModeId`/`isPenTool` sont déjà testés (Task 1). On vérifie ici la non-régression de la suite complète.

- [ ] **Step 1: Importer `isPenTool`**

Dans `src/store/useNoteStore.ts`, remplacer la ligne :

```ts
import {isShapeTool, toolHasSettings} from '@core/dock-tools'
```

par :

```ts
import {isShapeTool, isPenTool, toolHasSettings} from '@core/dock-tools'
```

- [ ] **Step 2: Déclarer la clé de persistance de densité**

Juste après la ligne `const COLORS_KEY = 'pi_note_colors'` (vers la ligne 30), ajouter :

```ts
const DOCK_DENSITY_KEY = 'pi_note_dock_density'
```

- [ ] **Step 3: Déclarer `dockDensity`, `cycleDockDensity` et `lastPenTool`**

Juste après la ligne `const lastShapeTool = ref<ToolType>('line')` (vers la ligne 136), ajouter :

```ts
  /** Dernier stylo choisi ; réactivé d'un tap par le bouton « stylo+ » replié. */
  const lastPenTool = ref<ToolType>('pen')

  /**
   * Densité du dock : 0 = compact (1 rangée), 1 = défaut (2 rangées), 2 = étendu (3 rangées).
   * Persistée ; défaut compact sur petit écran, défaut sinon.
   */
  function _loadDensity(): 0 | 1 | 2 {
    const raw = localStorage.getItem(DOCK_DENSITY_KEY)
    if (raw === '0' || raw === '1' || raw === '2') return Number(raw) as 0 | 1 | 2
    return (typeof window !== 'undefined' && window.innerWidth < 600) ? 0 : 1
  }
  const dockDensity = ref<0 | 1 | 2>(_loadDensity())

  /** Passe à la densité suivante (compact → défaut → étendu → compact) et persiste. */
  function cycleDockDensity() {
    dockDensity.value = ((dockDensity.value + 1) % 3) as 0 | 1 | 2
    localStorage.setItem(DOCK_DENSITY_KEY, String(dockDensity.value))
  }
```

- [ ] **Step 4: Mémoriser le dernier stylo dans `selectTool`**

Au début de `selectTool`, juste après la ligne `if (isShapeTool(newTool)) lastShapeTool.value = newTool` (vers la ligne 143), ajouter :

```ts
    if (isPenTool(newTool)) lastPenTool.value = newTool
```

- [ ] **Step 5: Exposer les nouveaux membres dans le `return`**

Dans le bloc `// Outil` de l'objet retourné (vers la ligne 797), remplacer la ligne :

```ts
    lastShapeTool, setToolMode, toolSettingsOpen, toolOptionsMemory,
```

par :

```ts
    lastShapeTool, lastPenTool, setToolMode, toolSettingsOpen, toolOptionsMemory,
    dockDensity, cycleDockDensity,
```

- [ ] **Step 6: Vérifier la non-régression de la suite**

Run: `npx vitest run`
Expected: PASS (suite complète inchangée).

- [ ] **Step 7: Commit**

```bash
git add src/store/useNoteStore.ts
git commit -m "feat(dock): densite persistee (dockDensity) + lastPenTool"
```

---

### Task 3 : `ToolSelector.vue` — badge `+` et cycle de mode au re-tap

**Files:**
- Modify: `src/vue/components/controls/ToolSelector.vue`

- [ ] **Step 1: Remplacer le contenu de `ToolSelector.vue`**

```vue
<script setup lang="ts">
import {ShapeFactory} from "@core/ShapeFactory"
import PiIcon from "../PiIcon.vue"
import {useNoteStore} from "../../../store/useNoteStore"
import {ToolType} from "../../../types"
import {nextModeId} from "@core/dock-tools"

const store = useNoteStore()

const props = withDefaults(defineProps<{ tools?: ToolType[] }>(), {
  tools: () => ['pen', 'highlighter', 'eraser', 'line', 'segment', 'circle', 'rectangle']
})

const TOOL_ICON: Record<string, string> = {
  select:      'arrow-pointer',
  pen:         'pen-nib',
  highlighter: 'highlighter',
  eraser:      'eraser',
  move:        'arrows-up-down-left-right',
  text:        'tool-text',
  line:        'tool-line',
  segment:     'tool-segment',
  vector:      'tool-vector',
  polygon:     'draw-polygon',
  arc:         'arc',
  graph:       'tool-graph',
}

function toolIcon(tool: string): string {
  const modes = ShapeFactory.getModes(tool as ToolType)
  if (modes.length > 1) {
    const cur = store.tool.toolModes[tool as ToolType] ?? modes[0].id
    return modes.find(m => m.id === cur)?.icon ?? tool
  }
  return TOOL_ICON[tool] ?? tool
}

/** Vrai si l'outil a plusieurs modes : il porte alors le badge « + ». */
function hasModes(tool: ToolType): boolean {
  return ShapeFactory.getModes(tool).length > 1
}

/**
 * Clic sur un bouton d'outil (règle unique du dock) :
 * - inactif → sélectionne l'outil ;
 * - actif multi-mode → cycle sur le mode suivant ;
 * - actif sans mode → rien (les réglages vivent dans la rangée étendue).
 */
function onClick(tool: ToolType) {
  const isActive = store.tool.tool === tool
  if (isActive && hasModes(tool)) {
    const modes = ShapeFactory.getModes(tool)
    const cur = store.tool.toolModes[tool] ?? modes[0].id
    store.setToolMode(tool, nextModeId(modes.map(m => m.id), cur))
    return
  }
  if (isActive) return
  store.selectTool(tool)
}
</script>

<template>
	<div class="tool-selector">
		<button
			v-for="tool in props.tools"
			:key="tool"
			class="tool-button"
			:class="{ active: store.tool.tool === tool }"
			@click="onClick(tool)"
		>
			<span class="icon-wrapper">
				<PiIcon :icon="toolIcon(tool)" />
			</span>
			<span
				v-if="hasModes(tool)"
				class="tb-badge"
			>+</span>
		</button>
	</div>
</template>
```

- [ ] **Step 2: Vérifier la compilation dev**

Run: `npm run dev`
Expected: démarrage Vite sans erreur ; le dock actuel s'affiche (badge `+` pas encore stylé, normal avant Task 6).

- [ ] **Step 3: Commit**

```bash
git add src/vue/components/controls/ToolSelector.vue
git commit -m "feat(dock): ToolSelector badge + et cycle de mode au re-tap"
```

---

### Task 4 : (préparation) — vérifier les composants réutilisés

**Files:** aucun (lecture seule)

- [ ] **Step 1: Confirmer les composants disponibles pour la réécriture**

Vérifier que ces fichiers existent et exposent ce que `NoteTools` va utiliser :
- `src/vue/components/ColorRibbon.vue` (ruban + popover palette interne)
- `src/vue/components/ZoomControls.vue` (slider zoom + fit/reset)
- `src/vue/components/ToolSettingsPanel.vue` (épaisseur/calque/options)
- `src/vue/components/Popover.vue` (feuille bas d'écran, `v-model:open`)
- `src/core/ShapeFactory.ts` → `getModes(tool)`

Aucune modification : cette task documente les dépendances de la Task 5.

---

### Task 5 : Réécriture de `NoteTools.vue`

**Files:**
- Replace: `src/vue/NoteTools.vue`

> Réécriture complète : suppression des onglets catégories et du bouton formes scindé. La rangée outils se replie via `ResizeObserver` (formes → `forme+`, puis stylos → `stylo+`). Les rangées ruban/manipulation suivent `store.dockDensity`. Tiroirs (`Popover`) : formes (liste verticale + modes inline, reprise de l'existant), widgets, palette couleur compacte (réutilise `ColorRibbon`).

- [ ] **Step 1: Remplacer le contenu de `src/vue/NoteTools.vue`**

```vue
<script setup lang="ts">
import {computed, nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import ToolSelector from '@pi-vue/components/controls/ToolSelector.vue'
import {useNoteStore} from '../store/useNoteStore'
import PiIcon from '@pi-vue/components/PiIcon.vue'
import Popover from '@pi-vue/components/Popover.vue'
import ColorRibbon from '@pi-vue/components/ColorRibbon.vue'
import ZoomControls from '@pi-vue/components/ZoomControls.vue'
import ToolSettingsPanel from '@pi-vue/components/ToolSettingsPanel.vue'
import {ShapeFactory} from '@core/ShapeFactory'
import type {ToolType} from '../types'
import {META_TOOLS, PEN_TOOLS, SHAPE_TOOLS, WIDGET_TOOLS, isPenTool, isShapeTool} from '@core/dock-tools'

const store = useNoteStore()

// ── Repli responsive (axe largeur) ───────────────────────────────────────────
// collapseLevel : 0 = tout déplié · 1 = formes repliées · 2 = formes + stylos repliés
const toolsRow = ref<HTMLElement | null>(null)
const collapseLevel = ref(0)
let measuring = false
let ro: ResizeObserver | null = null

async function measure() {
  const el = toolsRow.value
  if (!el || measuring) return
  measuring = true
  collapseLevel.value = 0           // repart du tout-déplié
  await nextTick()
  while (el.scrollWidth > el.clientWidth + 1 && collapseLevel.value < 2) {
    collapseLevel.value++           // replie d'un cran tant que ça déborde
    await nextTick()
  }
  measuring = false
}

onMounted(() => {
  ro = new ResizeObserver(() => { void measure() })
  if (toolsRow.value) ro.observe(toolsRow.value)
  void measure()
})
onBeforeUnmount(() => ro?.disconnect())

const collapseShapes = computed(() => collapseLevel.value >= 1)
const collapsePens = computed(() => collapseLevel.value >= 2)
// Re-mesurer quand la composition de la rangée change (densité, sélection d'outil).
watch(() => [store.dockDensity, store.tool.tool], () => { void measure() })

// ── Densité (axe hauteur) ────────────────────────────────────────────────────
const showRibbon = computed(() => store.dockDensity >= 1)
const showManip = computed(() => store.dockDensity === 2)

// ── Boutons groupe repliés (face = dernier outil, badge +) ───────────────────
const penActive = computed(() => isPenTool(store.tool.tool))
const shapeActive = computed(() => isShapeTool(store.tool.tool))

const FACE_ICON: Record<string, string> = {
  pen: 'pen-nib', highlighter: 'highlighter',
  line: 'tool-line', segment: 'tool-segment', vector: 'tool-vector',
  circle: 'circle', rectangle: 'square', polygon: 'draw-polygon', arc: 'arc',
}
/** Icône de face d'un bouton groupe : variante du mode courant si multi-mode. */
function faceIcon(tool: ToolType): string {
  const modes = ShapeFactory.getModes(tool)
  if (modes.length > 1) {
    const cur = store.tool.toolModes[tool] ?? modes[0].id
    return modes.find(m => m.id === cur)?.icon ?? modes[0].icon
  }
  return FACE_ICON[tool] ?? tool
}

// Tap groupe : inactif → sélectionne le dernier outil du groupe ; actif → ouvre le tiroir.
function onPenGroupTap() {
  if (penActive.value) penDrawerOpen.value = true
  else store.selectTool(store.lastPenTool)
}
function onShapeGroupTap() {
  if (shapeActive.value) shapeDrawerOpen.value = true
  else store.selectTool(store.lastShapeTool)
}

// ── Tiroirs ──────────────────────────────────────────────────────────────────
const shapeDrawerOpen = ref(false)
const penDrawerOpen = ref(false)
const widgetDrawerOpen = ref(false)
const colorDrawerOpen = ref(false)
// Toute sélection d'outil ferme les tiroirs d'outils.
watch(() => store.toolSelectCount, () => {
  shapeDrawerOpen.value = false
  penDrawerOpen.value = false
  widgetDrawerOpen.value = false
})

// Liste verticale du tiroir de formes (reprise de l'existant) : une forme/ligne + modes inline.
const SHAPE_LABEL: Record<string, string> = {
  line: 'Droite', segment: 'Segment', vector: 'Vecteur', circle: 'Cercle',
  rectangle: 'Rectangle', polygon: 'Polygone', arc: 'Arc',
}
const MODE_LABEL: Record<string, string> = {
  line: 'Droite', ray: 'Demi-droite',
  '2pts': '2 points', '3pts': '3 points',
  'center-vertex': 'Centre · sommet', 'center-radius': 'Centre · rayon',
}
const shapeRows = SHAPE_TOOLS.map(tool => ({
  tool,
  label: SHAPE_LABEL[tool] ?? tool,
  modes: ShapeFactory.getModes(tool),
}))
function leadIcon(tool: ToolType): string { return faceIcon(tool) }
function isActiveMode(tool: ToolType, modeId: string): boolean {
  if (store.tool.tool !== tool) return false
  const modes = ShapeFactory.getModes(tool)
  const cur = store.tool.toolModes[tool] ?? modes[0]?.id
  return cur === modeId
}
function pickShape(tool: ToolType) {
  if (store.tool.tool === tool) { shapeDrawerOpen.value = false; return }
  store.selectTool(tool)
}
function pickMode(tool: ToolType, modeId: string) { store.setToolMode(tool, modeId) }

const WIDGET_LABEL: Record<string, string> = { text: 'Texte', graph: 'Graphique' }
const WIDGET_ICON: Record<string, string> = { text: 'tool-text', graph: 'tool-graph' }
</script>

<template>
	<div class="note-tools">
		<!-- Rangée manipulation (densité étendue) : zoom + réglages outil -->
		<template v-if="showManip">
			<ToolSettingsPanel />
			<ZoomControls />
		</template>

		<!-- Rangée couleur (densité ≥ défaut) -->
		<ColorRibbon v-if="showRibbon" />

		<!-- Rangée outils (toujours présente, non-wrappante, mesurée) -->
		<div
			ref="toolsRow"
			class="nt-row"
		>
			<!-- Méta -->
			<ToolSelector :tools="META_TOOLS" />

			<div class="nt-tools-divider" />

			<!-- Stylos : à plat ou repliés en stylo+ -->
			<ToolSelector
				v-if="!collapsePens"
				:tools="PEN_TOOLS"
			/>
			<button
				v-else
				class="tool-button nt-group"
				:class="{ active: penActive }"
				title="Stylos"
				@click="onPenGroupTap"
			>
				<span class="icon-wrapper"><PiIcon :icon="faceIcon(store.lastPenTool)" /></span>
				<span class="tb-badge">+</span>
			</button>

			<!-- Formes : à plat ou repliées en forme+ -->
			<ToolSelector
				v-if="!collapseShapes"
				:tools="SHAPE_TOOLS"
			/>
			<button
				v-else
				class="tool-button nt-group"
				:class="{ active: shapeActive }"
				title="Formes"
				@click="onShapeGroupTap"
			>
				<span class="icon-wrapper"><PiIcon :icon="faceIcon(store.lastShapeTool)" /></span>
				<span class="tb-badge">+</span>
			</button>

			<!-- Widgets : un bouton → tiroir -->
			<button
				class="nt-chip"
				title="Widgets"
				@click="widgetDrawerOpen = true"
			>
				<PiIcon icon="tool-graph" />
			</button>

			<div class="nt-tools-divider" />

			<!-- Couleur (compact uniquement) : pastille → rouvre le ruban -->
			<button
				v-if="store.dockDensity === 0"
				class="nt-chip nt-color-dot"
				:style="{ background: store.currentColor }"
				title="Couleur"
				@click="colorDrawerOpen = true"
			/>

			<!-- Annuler / Rétablir (toujours visibles) -->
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

			<!-- Densité (bouton « barre ») -->
			<button
				class="nt-chip nt-bar-toggle"
				title="Hauteur de la barre"
				@click="store.cycleDockDensity()"
			>
				<PiIcon icon="grip" />
			</button>

			<!-- Menu -->
			<button
				class="nt-chip"
				title="Menu"
				@click="store.sidebarOpen = true"
			>
				<PiIcon icon="ellipsis" />
			</button>
		</div>
	</div>

	<!-- Tiroir formes (liste verticale + modes inline) -->
	<Popover
		v-model="shapeDrawerOpen"
		title="Forme"
	>
		<div class="nt-shape-list">
			<div
				v-for="row in shapeRows"
				:key="row.tool"
				class="nt-shape-row"
			>
				<button
					class="nt-shape-pick"
					:class="{ active: store.tool.tool === row.tool }"
					@click="pickShape(row.tool)"
				>
					<PiIcon :icon="leadIcon(row.tool)" />
					<span>{{ row.label }}</span>
				</button>
				<div
					v-if="row.modes.length > 1"
					class="nt-shape-modes"
				>
					<button
						v-for="m in row.modes"
						:key="m.id"
						class="nt-shape-mode"
						:class="{ active: isActiveMode(row.tool, m.id) }"
						:title="MODE_LABEL[m.id] ?? m.id"
						@click="pickMode(row.tool, m.id)"
					>
						<PiIcon :icon="m.icon" />
					</button>
				</div>
			</div>
		</div>
	</Popover>

	<!-- Tiroir stylos -->
	<Popover
		v-model="penDrawerOpen"
		title="Stylo"
	>
		<ToolSelector :tools="PEN_TOOLS" />
	</Popover>

	<!-- Tiroir widgets -->
	<Popover
		v-model="widgetDrawerOpen"
		title="Widgets"
	>
		<div class="nt-shape-list">
			<button
				v-for="w in WIDGET_TOOLS"
				:key="w"
				class="nt-shape-pick"
				:class="{ active: store.tool.tool === w }"
				@click="store.selectTool(w)"
			>
				<PiIcon :icon="WIDGET_ICON[w] ?? w" />
				<span>{{ WIDGET_LABEL[w] ?? w }}</span>
			</button>
		</div>
	</Popover>

	<!-- Tiroir couleur compact : réutilise le ruban -->
	<Popover
		v-model="colorDrawerOpen"
		title="Couleur"
	>
		<ColorRibbon />
	</Popover>
</template>
```

- [ ] **Step 2: Vérifier la compilation dev**

Run: `npm run dev`
Expected: démarrage Vite sans erreur ; aucun import non résolu. (Le style fin viendra Task 6 ; ici on valide la logique.)

- [ ] **Step 3: Vérifier le comportement en preview (avant style)**

Dans le navigateur, fenêtre **large** :
1. Méta `sel/dépl/gom`, puis stylo + surligneur, puis les 7 formes à plat, puis widgets, undo/redo, barre, menu.
2. Re-taper une forme active à modes (ex. Droite) → cycle son mode (l'icône change).
3. Bouton « barre » → 2 → 3 rangées (ruban, puis manipulation zoom + réglages) → retour à compact ; recharger la page conserve la densité.

Fenêtre **étroite** (réduire la largeur) :
4. Les 7 formes se replient en un bouton `forme+` ; en réduisant encore, les stylos se replient en `stylo+`.
5. `forme+` : si une forme est active → ouvre le tiroir vertical ; sinon → sélectionne la dernière forme (re-tap → tiroir).
6. En compact, une pastille couleur ouvre le ruban.
7. Widgets ouvre le tiroir texte/graphe.

- [ ] **Step 4: Commit**

```bash
git add src/vue/NoteTools.vue
git commit -m "feat(dock): NoteTools adaptatif (repli responsive + densite + tiroirs)"
```

---

### Task 6 : Styles du dock adaptatif (`pi-note.css`)

**Files:**
- Modify: `src/styles/pi-note.css`

- [ ] **Step 1: Rendre la rangée outils non-wrappante (mesurable)**

Dans `src/styles/pi-note.css`, remplacer le bloc `.nt-row { ... }` existant (vers la ligne 262) par :

```css
.nt-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: nowrap;
  overflow: hidden;
}
```

- [ ] **Step 2: Ajouter badge `+`, bouton groupe, bouton barre, pastille couleur**

Juste après le bloc `.nt-chip svg { ... }` (vers la ligne 316), insérer :

```css
/* Badge « + » : le bouton cache des modes (cycle au re-tap) */
.note-tools .tool-button { position: relative; }
.tb-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 14px;
  height: 14px;
  padding: 0 2px;
  border-radius: 7px;
  background: var(--pn-primary);
  color: #fff;
  font-size: 10px;
  line-height: 14px;
  text-align: center;
  pointer-events: none;
}

/* Bouton groupe replié (stylo+ / forme+) : même gabarit qu'un tool-button */
.nt-group { position: relative; flex-shrink: 0; }

/* Bouton « barre » (densité) */
.nt-bar-toggle svg { width: 16px; height: 16px; }

/* Pastille couleur (compact) : rouvre le ruban */
.nt-color-dot {
  border: 2px solid #fff;
  box-shadow: 0 0 0 1px var(--pn-border);
}
.nt-color-dot:hover { border-color: #fff; }
```

- [ ] **Step 3: Vérifier en preview**

Dans le navigateur (`npm run dev`) :
- Le badge `+` se loge dans le coin haut-droit des formes/stylos multi-mode et des boutons groupe.
- La rangée outils reste sur une seule ligne et déclenche le repli au lieu de wrapper.
- La pastille couleur compacte affiche la couleur active.
- Le bouton « barre » est lisible (icône grip).

- [ ] **Step 4: Commit**

```bash
git add src/styles/pi-note.css
git commit -m "style(dock): badge +, bouton groupe, bouton barre, pastille couleur"
```

---

### Task 7 : Retrait de la section Zoom de la sidebar

**Files:**
- Modify: `src/vue/components/Sidebar/NoteSidebar.vue`

> Le zoom vit désormais dans la rangée manipulation du dock. On retire son doublon de la sidebar.

- [ ] **Step 1: Supprimer la section Zoom du template**

Dans `src/vue/components/Sidebar/NoteSidebar.vue`, supprimer entièrement le bloc :

```html
			<!-- Zoom (déplié, ne ferme pas) -->
			<div class="sec">
				<button class="sec-header" @click="openZoom = !openZoom">
					<span class="sec-title">Zoom</span>
					<span class="chevron" :class="{ open: openZoom }"><PiIcon icon="chevron-right" /></span>
				</button>
				<ZoomControls v-show="openZoom" />
			</div>
```

- [ ] **Step 2: Retirer l'import et l'état devenus inutiles**

Dans le `<script setup>` du même fichier :
- supprimer la ligne `import ZoomControls from '../ZoomControls.vue'`
- supprimer la ligne `const openZoom      = ref(false)`

- [ ] **Step 3: Vérifier en preview**

Dans le navigateur, ouvrir le menu (`⋯`) : la section Zoom a disparu ; les autres sections (Exporter, Document, Calques, Navigation) restent fonctionnelles. Le zoom est accessible via la rangée manipulation du dock (bouton « barre » → 3 rangées).

- [ ] **Step 4: Commit**

```bash
git add src/vue/components/Sidebar/NoteSidebar.vue
git commit -m "refactor(dock): zoom retire de la sidebar (migre au dock)"
```

---

### Task 8 : Nettoyage des catégories et du re-tap réglages

**Files:**
- Modify: `src/core/dock-tools.ts`
- Modify: `tests/core/dock-tools.test.ts`
- Modify: `src/store/useNoteStore.ts`

> `dockToolsFor`/`DockCategory`/`DockTools` ne sont plus importés nulle part (NoteTools réécrit). `toolSettingsOpen` n'est plus piloté par le re-tap (réglages dans la rangée manipulation). On nettoie.

- [ ] **Step 1: Vérifier qu'aucun usage ne subsiste**

Run: `npx vitest run` puis rechercher les usages restants :
- `dockToolsFor` / `DockCategory` ne doivent apparaître que dans `dock-tools.ts` et son test.
- `toolSettingsOpen` ne doit apparaître que dans `useNoteStore.ts` (plus dans aucun `.vue`).

(Si un usage subsiste ailleurs, le traiter avant de continuer.)

- [ ] **Step 2: Retirer `dockToolsFor`/`DockCategory`/`DockTools` du helper**

Dans `src/core/dock-tools.ts`, supprimer l'interface `DockTools`, le type `DockCategory` et la fonction `dockToolsFor` (les blocs correspondants). Conserver `SHAPE_TOOLS`, `isShapeTool`, `META_TOOLS`, `PEN_TOOLS`, `WIDGET_TOOLS`, `isPenTool`, `nextModeId`, `toolHasSettings`.

- [ ] **Step 3: Retirer les cas de test des catégories**

Dans `tests/core/dock-tools.test.ts` :
- retirer `dockToolsFor` de l'import du haut ;
- supprimer les deux `it('dockToolsFor(drawing) ...')` et `it('dockToolsFor(widgets) ...')`.

- [ ] **Step 4: Retirer le re-tap réglages et `toolSettingsOpen`**

Dans `src/store/useNoteStore.ts` :
- dans `selectTool`, supprimer le bloc de re-tap réglages :
  ```ts
      // Re-tap de l'outil actif : bascule le panneau de réglages (épaisseur / calque).
      if (toolHasSettings(newTool)) toolSettingsOpen.value = !toolSettingsOpen.value
      return
  ```
  et le remplacer par un simple retour si l'outil est déjà actif :
  ```ts
      return
  ```
  (le `if (newTool === tool.tool) { ... }` ne fait plus que `return`)
- supprimer la ligne `toolSettingsOpen.value = false   // changement d'outil : referme le panneau` ;
- supprimer la déclaration `const toolSettingsOpen = ref(false)` et son commentaire ;
- retirer `toolSettingsOpen` du `return` du store ;
- si `toolHasSettings` n'est plus utilisé dans le store, retirer son import (`import {isShapeTool, isPenTool, toolHasSettings}` → `import {isShapeTool, isPenTool}`). `toolHasSettings` reste exporté pour usage éventuel ; il reste couvert par son test.

- [ ] **Step 5: Vérifier compilation et tests**

Run: `npm run dev` (compile sans erreur) puis `npx vitest run` (PASS).
Expected: aucune référence cassée ; le dock fonctionne comme en Task 5/6.

- [ ] **Step 6: Commit**

```bash
git add src/core/dock-tools.ts tests/core/dock-tools.test.ts src/store/useNoteStore.ts
git commit -m "refactor(dock): retrait categories + re-tap reglages (obsoletes)"
```

---

### Task 9 : Vérification finale

**Files:** aucun (vérification)

- [ ] **Step 1: Suite de tests verte**

Run: `npm run test`
Expected: PASS — y compris `tests/core/dock-tools.test.ts`.

- [ ] **Step 2: Build de la librairie**

Run: `npm run build`
Expected: build `dist/pi-note.*` sans erreur.

- [ ] **Step 3: Revue preview des critères de la spec**

Dans `npm run dev`, vérifier les critères de validation de la spec :
- [ ] Large : stylos + 7 formes à plat ; les 4 formes à modes (line/segment/circle/rectangle) portent `+` ; re-tap cycle le mode.
- [ ] Réduction de largeur : formes → `forme+`, puis stylos → `stylo+` ; `forme+` ouvre le tiroir (≤ 1 tap pour toute forme/mode).
- [ ] Bouton « barre » : 1/2/3 rangées ; choix conservé après rechargement ; défaut compact sur petit écran.
- [ ] Compact : pastille couleur rouvre le ruban.
- [ ] Étendu : zoom + réglages outil (épaisseur/calque/options) accessibles ; sidebar sans section Zoom.
- [ ] Undo/redo accessibles dans toutes les densités et tous les états de repli.

---

## Self-review

**Couverture spec :**
- Largeur auto + repli progressif (formes → stylos) → Task 5 (`measure`, `collapseLevel`).
- Densité manuelle persistée + défaut mobile → Task 2 (`dockDensity`, `_loadDensity`, `cycleDockDensity`) + Task 5 (rangées) + Task 6 (bouton).
- Onglets supprimés, widgets en tiroir → Task 5 + Task 8 (retrait `dockToolsFor`).
- Undo/redo toujours visibles → Task 5 (rangée outils).
- Règle unique du `+` (cycle à plat / tiroir si replié) → Task 3 (ToolSelector) + Task 5 (boutons groupe).
- Couleur compacte rouvre le ruban → Task 5 (pastille + `colorDrawerOpen` + `ColorRibbon`) + Task 6.
- Réglages d'outil dans la rangée manipulation, re-tap libéré → Task 5 (`showManip` + `ToolSettingsPanel`) + Task 8 (retrait re-tap).
- Zoom au dock + retiré de la sidebar → Task 5 (`ZoomControls`) + Task 7.

**Cohérence des types :** `META_TOOLS`/`PEN_TOOLS`/`WIDGET_TOOLS`/`SHAPE_TOOLS`, `isPenTool`, `isShapeTool`, `nextModeId` définis Task 1, utilisés à l'identique Tasks 2-5. `dockDensity: ref<0|1|2>` et `cycleDockDensity` exposés Task 2, lus Task 5 (`store.dockDensity`, `store.cycleDockDensity`). `lastPenTool`/`lastShapeTool` lus Task 5 via `store.*`. `store.toolSelectCount`/`setToolMode`/`selectTool`/`canUndo`/`canRedo`/`undo`/`redo`/`currentColor`/`sidebarOpen` réutilisés (existants).

**Placeholders :** chaque step de code fournit le contenu complet (helper, tests, composant, CSS, éditions ciblées). Aucune référence à un symbole non défini.

**Notes de portabilité :** zéro `<style>` dans les `.vue` (tout en `pi-note.css`), priorité au store, réutilisation de `Popover`/`ColorRibbon`/`ZoomControls`/`ToolSettingsPanel`/`ToolSelector`, IDs via `ShapeFactory` inchangés.

---

## Execution Handoff

Plan complet, sauvegardé dans `.claude/docs/plans/2026-06-14-dock-adaptatif.md`.
