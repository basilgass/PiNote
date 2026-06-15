# Refonte du dock « tableau blanc d'abord » — Plan d'implémentation

> **Statut : LIVRÉ** (branche `feature/dock-tableau-blanc`). Les 8 tasks ont été exécutées, plus
> des ajustements de preview (jauge d'épaisseur 1×3 cumulative via `src/core/tool-widths.ts`,
> gomme 20/50/100, préréglages trait 1/2/4, défaut = préréglage du milieu, jauge toujours visible).
> Voir la spec, section « Écarts à l'implémentation ».

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Recentrer le dock sur l'usage tableau blanc : bandeau couleur + rangée principale toujours visibles, palette formes/widgets dépliée par paliers, épaisseur inline, configuration d'outil dans un tiroir au re-tap.

**Architecture:** Le helper pur `dock-tools.ts` décrit l'appartenance à la rangée principale et la stratégie de repli (ordre de chute), testé en unitaire. Le store gagne `lastSecondaryTool` et `toolConfigOpen`, re-sémantise `dockDensity` en palier (0 base / 1 +maths / 2 +widgets). `NoteTools.vue` est réécrit (rangée principale repliable par débordement, lignes secondaires par palier, bouton WIDTH inline/popover, tiroir de config). `ToolSelector` perd le badge `+`/cycle ; le re-tap ouvre le tiroir de config.

**Tech Stack:** Vue 3 `<script setup>`, Pinia (`useNoteStore`), Vitest, CSS centralisé dans `src/styles/pi-note.css`.

**Référence spec :** `.claude/docs/specs/2026-06-14-dock-refonte-tableau-blanc-design.md`

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/dock-tools.ts` | `isMainRowTool`, `OVERFLOW_ORDER`, `dockCollapse` | **Modifier** |
| `tests/core/dock-tools.test.ts` | Tests des nouveaux helpers | **Modifier** |
| `src/store/useNoteStore.ts` | `lastSecondaryTool`, `toolConfigOpen`, `dockDensity` (palier) | **Modifier** |
| `src/vue/components/controls/WidthSelector.vue` | Tailles gomme relevées | **Modifier** |
| `src/vue/components/controls/ToolSelector.vue` | Retrait badge/cycle ; re-tap → tiroir config | **Modifier** |
| `src/vue/NoteTools.vue` | Réécriture (rangée principale + débordement + lignes secondaires + WIDTH + tiroir config) | **Remplacer** |
| `src/styles/pi-note.css` | Styles WIDTH inline, popover « outils », tiroir config ; retrait styles morts | **Modifier** |

**Ordre de sécurité :** `lastShapeTool`/`lastPenTool` et `nextModeId` restent jusqu'à ce que `NoteTools`/`ToolSelector` ne les utilisent plus (retirés au nettoyage, Task 7). Le build reste vert après chaque task.

---

### Task 1 : Helper `dock-tools.ts` — appartenance rangée principale + repli

**Files:**
- Modify: `src/core/dock-tools.ts`
- Test: `tests/core/dock-tools.test.ts`

- [ ] **Step 1: Ajouter les cas de test**

Dans `tests/core/dock-tools.test.ts`, remplacer la ligne d'import du haut par :

```ts
import {
  SHAPE_TOOLS, isShapeTool, toolHasSettings,
  META_TOOLS, PEN_TOOLS, WIDGET_TOOLS, isPenTool, nextModeId,
  isMainRowTool, OVERFLOW_ORDER, dockCollapse,
} from '../../src/core/dock-tools'
```

Puis ajouter à la fin du fichier :

```ts
describe('isMainRowTool', () => {
  it('vrai pour méta, stylos et segment', () => {
    expect(isMainRowTool('select')).toBe(true)
    expect(isMainRowTool('move')).toBe(true)
    expect(isMainRowTool('eraser')).toBe(true)
    expect(isMainRowTool('pen')).toBe(true)
    expect(isMainRowTool('highlighter')).toBe(true)
    expect(isMainRowTool('segment')).toBe(true)
  })
  it('faux pour les autres formes et widgets', () => {
    expect(isMainRowTool('circle')).toBe(false)
    expect(isMainRowTool('line')).toBe(false)
    expect(isMainRowTool('text')).toBe(false)
  })
})

describe('dockCollapse', () => {
  it('niveau 0 : tout inline, rien de débordé', () => {
    expect(dockCollapse(0)).toEqual({widthCompact: false, overflowed: []})
  })
  it('niveau 1 : WIDTH se réduit, rien de débordé', () => {
    expect(dockCollapse(1)).toEqual({widthCompact: true, overflowed: []})
  })
  it('niveau 2 : WIDTH réduit + 1er item débordé (lastUsed)', () => {
    expect(dockCollapse(2)).toEqual({widthCompact: true, overflowed: ['lastUsed']})
  })
  it('ordre de chute respecté', () => {
    expect(OVERFLOW_ORDER).toEqual(['lastUsed', 'zoom', 'redo', 'move', 'highlighter', 'eraser'])
    expect(dockCollapse(4).overflowed).toEqual(['lastUsed', 'zoom', 'redo'])
  })
  it('niveau max : tout l\'ordre est débordé', () => {
    expect(dockCollapse(99).overflowed).toEqual(OVERFLOW_ORDER)
  })
})
```

- [ ] **Step 2: Lancer le test pour vérifier qu'il échoue**

Run: `npx vitest run tests/core/dock-tools.test.ts`
Expected: FAIL — `isMainRowTool`/`OVERFLOW_ORDER`/`dockCollapse` non exportés.

- [ ] **Step 3: Ajouter les helpers dans `dock-tools.ts`**

Dans `src/core/dock-tools.ts`, juste après la fonction `nextModeId` (avant `NO_SETTINGS_TOOLS`), insérer :

```ts
/** Outils qui ont une place fixe dans la rangée principale (exclus du slot « dernier outil »). */
export function isMainRowTool(tool: ToolType): boolean {
  return META_TOOLS.includes(tool) || PEN_TOOLS.includes(tool) || tool === 'segment'
}

/**
 * Ordre de chute des éléments de la rangée principale quand la place manque (repli stratégie A).
 * Identifiants de slots (pas tous des ToolType : `zoom`/`redo` sont des contrôles).
 */
export const OVERFLOW_ORDER: string[] = ['lastUsed', 'zoom', 'redo', 'move', 'highlighter', 'eraser']

/** État de repli de la rangée principale pour un niveau donné.
 * - niveau 0 : tout inline.
 * - niveau 1 : le bouton WIDTH passe en mode compact (1 bouton au lieu de 3 préréglages).
 * - niveau ≥ 2 : déborde `OVERFLOW_ORDER[0 .. niveau-2]` dans le popover « outils ».
 */
export function dockCollapse(level: number): {widthCompact: boolean; overflowed: string[]} {
  const widthCompact = level >= 1
  const k = Math.max(0, level - 1)
  return {widthCompact, overflowed: OVERFLOW_ORDER.slice(0, k)}
}
```

- [ ] **Step 4: Lancer le test pour vérifier qu'il passe**

Run: `npx vitest run tests/core/dock-tools.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/dock-tools.ts tests/core/dock-tools.test.ts
git commit -m "feat(dock): isMainRowTool + dockCollapse (repli rangee principale)"
```

---

### Task 2 : Store — dernier outil secondaire, tiroir config, palier

**Files:**
- Modify: `src/store/useNoteStore.ts`

> Non testé en Node (imports navigateur). Câblage vérifié en preview (Task 5) ; helpers testés Task 1. On vérifie la non-régression de la suite.

- [ ] **Step 1: Importer `isMainRowTool`**

Remplacer la ligne d'import dock-tools :

```ts
import {isShapeTool, isPenTool} from '@core/dock-tools'
```

par :

```ts
import {isShapeTool, isPenTool, isMainRowTool} from '@core/dock-tools'
```

- [ ] **Step 2: Déclarer `lastSecondaryTool` et `toolConfigOpen`**

Juste après la ligne `const lastPenTool = ref<ToolType>('pen')` (vers la ligne 140), insérer :

```ts
  /** Dernier outil choisi hors rangée principale (formes non-segment, widgets) ; alimente le slot du dock. Défaut : cercle. */
  const lastSecondaryTool = ref<ToolType>('circle')

  /** Tiroir de configuration de l'outil actif (modes / options / calque), ouvert au re-tap. */
  const toolConfigOpen = ref(false)
```

- [ ] **Step 3: Re-sémantiser le défaut de densité (palier)**

Remplacer le bloc `_loadDensity` (commentaire + fonction, vers les lignes 142-150) par :

```ts
  /**
   * Palier de hauteur du dock : 0 = base (couleur + rangée principale),
   * 1 = + ligne maths, 2 = + ligne widgets. Persisté. Défaut : base (tableau blanc).
   */
  function _loadDensity(): 0 | 1 | 2 {
    const raw = localStorage.getItem(DOCK_DENSITY_KEY)
    if (raw === '0' || raw === '1' || raw === '2') return Number(raw) as 0 | 1 | 2
    return 0
  }
```

- [ ] **Step 4: Mémoriser le dernier outil secondaire dans `selectTool`**

Juste après la ligne `if (isPenTool(newTool)) lastPenTool.value = newTool` (vers la ligne 167), insérer :

```ts
    if (!isMainRowTool(newTool)) lastSecondaryTool.value = newTool
```

- [ ] **Step 5: Fermer le tiroir config au changement d'outil**

Dans `selectTool`, juste après la ligne `tool.tool = newTool` (vers la ligne 172), insérer :

```ts
    toolConfigOpen.value = false
```

- [ ] **Step 6: Exposer les nouveaux membres dans le `return`**

Remplacer la ligne (bloc `// Outil`) :

```ts
    lastShapeTool, lastPenTool, setToolMode, toolOptionsMemory,
    dockDensity, cycleDockDensity, setDockDensity,
```

par :

```ts
    lastShapeTool, lastPenTool, lastSecondaryTool, setToolMode, toolOptionsMemory,
    toolConfigOpen, dockDensity, cycleDockDensity, setDockDensity,
```

- [ ] **Step 7: Vérifier la non-régression**

Run: `npx vitest run`
Expected: PASS (suite complète).

- [ ] **Step 8: Commit**

```bash
git add src/store/useNoteStore.ts
git commit -m "feat(dock): lastSecondaryTool + toolConfigOpen + palier de densite"
```

---

### Task 3 : `WidthSelector.vue` — tailles de gomme relevées

**Files:**
- Modify: `src/vue/components/controls/WidthSelector.vue`

- [ ] **Step 1: Relever les préréglages et le max de la gomme**

Dans `src/vue/components/controls/WidthSelector.vue`, remplacer le cas `eraser` des préréglages :

```ts
    case 'eraser':
      return [10, 20, 30]
```

par :

```ts
    case 'eraser':
      return [20, 40, 60]
```

Puis remplacer la ligne du `maxWidth` gomme :

```ts
  if (props.tool === 'eraser') return 60
```

par :

```ts
  if (props.tool === 'eraser') return 120
```

- [ ] **Step 2: Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur.

- [ ] **Step 3: Commit**

```bash
git add src/vue/components/controls/WidthSelector.vue
git commit -m "feat(dock): tailles de gomme relevees (20/40/60, max 120)"
```

---

### Task 4 : `ToolSelector.vue` — retrait badge/cycle, re-tap ouvre le tiroir config

**Files:**
- Modify: `src/vue/components/controls/ToolSelector.vue`

- [ ] **Step 1: Remplacer le contenu de `ToolSelector.vue`**

```vue
<script setup lang="ts">
import {ShapeFactory} from "@core/ShapeFactory"
import PiIcon from "../PiIcon.vue"
import {useNoteStore} from "../../../store/useNoteStore"
import {ToolType} from "../../../types"
import {toolHasSettings} from "@core/dock-tools"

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

/**
 * Clic sur un bouton d'outil :
 * - inactif → sélectionne ;
 * - actif avec config (modes/options/calque) → ouvre le tiroir de config ;
 * - actif sans config (select/move) → rien.
 */
function onClick(tool: ToolType) {
  if (store.tool.tool === tool) {
    if (toolHasSettings(tool)) store.toolConfigOpen = true
    return
  }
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
		</button>
	</div>
</template>
```

- [ ] **Step 2: Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur (le badge `+` a disparu, le tiroir config sera rendu par `NoteTools` en Task 5).

- [ ] **Step 3: Commit**

```bash
git add src/vue/components/controls/ToolSelector.vue
git commit -m "feat(dock): ToolSelector re-tap ouvre le tiroir config (retrait badge/cycle)"
```

---

### Task 5 : Réécriture de `NoteTools.vue`

**Files:**
- Replace: `src/vue/NoteTools.vue`

> Réécriture complète. Rangée principale repliable par débordement (`dockCollapse`), lignes secondaires par palier, bouton WIDTH inline/popover, tiroir de config (re-tap), popover « outils » (débordement). Réutilise `ColorRibbon`, `WidthSelector`, `ZoomControls`, `ToolOptions`, `LayerSelector`, `Popover`, `ToolSelector`.

- [ ] **Step 1: Remplacer le contenu de `src/vue/NoteTools.vue`**

```vue
<script setup lang="ts">
import {computed, nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import ToolSelector from '@pi-vue/components/controls/ToolSelector.vue'
import WidthSelector from '@pi-vue/components/controls/WidthSelector.vue'
import LayerSelector from '@pi-vue/components/controls/LayerSelector.vue'
import ToolOptions from '@pi-vue/components/ToolOptions.vue'
import ColorRibbon from '@pi-vue/components/ColorRibbon.vue'
import ZoomControls from '@pi-vue/components/ZoomControls.vue'
import PiIcon from '@pi-vue/components/PiIcon.vue'
import Popover from '@pi-vue/components/Popover.vue'
import {useNoteStore} from '../store/useNoteStore'
import {ShapeFactory} from '@core/ShapeFactory'
import {hasToolOptions} from '@core/tool-options'
import type {ToolType, LayerName} from '../types'
import {SHAPE_TOOLS, WIDGET_TOOLS, dockCollapse} from '@core/dock-tools'

const store = useNoteStore()

// ── Repli en largeur de la rangée principale (auto) ───────────────────────────
const mainRow = ref<HTMLElement | null>(null)
const collapseLevel = ref(0)            // 0..7 (1 = WIDTH compact, puis 1 item débordé par cran)
let measuring = false
let pending = false

async function measure() {
  if (measuring) { pending = true; return }
  measuring = true
  do {
    pending = false
    collapseLevel.value = 0
    await nextTick()
    const el = mainRow.value
    if (el) {
      while (el.scrollWidth > el.clientWidth + 1 && collapseLevel.value < 7) {
        collapseLevel.value++
        await nextTick()
      }
    }
  } while (pending)
  measuring = false
}
function onWinResize() { void measure() }
onMounted(() => {
  window.addEventListener('resize', onWinResize)
  window.addEventListener('orientationchange', onWinResize)
  void measure()
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', onWinResize)
  window.removeEventListener('orientationchange', onWinResize)
})

const collapse = computed(() => dockCollapse(collapseLevel.value))
const widthCompact = computed(() => collapse.value.widthCompact)
function over(id: string): boolean { return collapse.value.overflowed.includes(id) }
const hasOverflow = computed(() => collapse.value.overflowed.length > 0)
watch(() => [store.dockDensity, store.tool.tool], () => { void measure() })

// ── Jeux d'outils visibles dans la rangée principale ──────────────────────────
const metaVisible = computed<ToolType[]>(() => {
  const a: ToolType[] = ['select']
  if (!over('move')) a.push('move')
  if (!over('eraser')) a.push('eraser')
  return a
})
const pensVisible = computed<ToolType[]>(() => {
  const a: ToolType[] = ['pen']
  if (!over('highlighter')) a.push('highlighter')
  return a
})
const overflowMetaTools = computed<ToolType[]>(() => {
  const a: ToolType[] = []
  if (over('move')) a.push('move')
  if (over('highlighter')) a.push('highlighter')
  if (over('eraser')) a.push('eraser')
  return a
})

// ── Slot « dernier outil utilisé » (hors rangée principale) ───────────────────
const FACE_ICON: Record<string, string> = {
  pen: 'pen-nib', highlighter: 'highlighter',
  line: 'tool-line', segment: 'tool-segment', vector: 'tool-vector',
  circle: 'circle', rectangle: 'square', polygon: 'draw-polygon', arc: 'arc',
  text: 'tool-text', graph: 'tool-graph',
}
function faceIcon(tool: ToolType): string {
  const modes = ShapeFactory.getModes(tool)
  if (modes.length > 1) {
    const cur = store.tool.toolModes[tool] ?? modes[0].id
    return modes.find(m => m.id === cur)?.icon ?? modes[0].icon
  }
  return FACE_ICON[tool] ?? tool
}
function onToolTap(tool: ToolType) {
  if (store.tool.tool === tool) { store.toolConfigOpen = true; return }
  store.selectTool(tool)
}

// ── Bouton WIDTH ──────────────────────────────────────────────────────────────
const widthDisabled = computed(() => store.tool.tool === 'select' || store.tool.tool === 'move')
const widthPopoverOpen = ref(false)
const zoomPopoverOpen = ref(false)
function onWidth(v: number | undefined) { if (v !== undefined) store.setToolWidth(v) }

// ── Tiroir de configuration (re-tap) ──────────────────────────────────────────
const activeModes = computed(() => ShapeFactory.getModes(store.tool.tool))
const MODE_LABEL: Record<string, string> = {
  line: 'Droite', ray: 'Demi-droite',
  '2pts': '2 points', '3pts': '3 points',
  'center-vertex': 'Centre · sommet', 'center-radius': 'Centre · rayon',
}
function isActiveMode(modeId: string): boolean {
  const m = activeModes.value
  const cur = store.tool.toolModes[store.tool.tool] ?? m[0]?.id
  return cur === modeId
}
function onLayer(v: LayerName | null | undefined) { store.tool.layer = v ?? null }

// ── Lignes secondaires (paliers) + popover débordement ────────────────────────
const showMath = computed(() => store.dockDensity >= 1)
const showWidgets = computed(() => store.dockDensity >= 2)
const overflowOpen = ref(false)
watch(() => store.toolSelectCount, () => { overflowOpen.value = false })

// ── Poignée (densité par paliers) ─────────────────────────────────────────────
let dragging = false
let dragMoved = false
let dragStartY = 0
let dragStartDensity = 0
const DENSITY_STEP_PX = 28
function onHandleDown(e: PointerEvent) {
  dragging = true; dragMoved = false
  dragStartY = e.clientY; dragStartDensity = store.dockDensity
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function onHandleMove(e: PointerEvent) {
  if (!dragging) return
  const up = dragStartY - e.clientY
  if (Math.abs(up) > 4) dragMoved = true
  store.setDockDensity(dragStartDensity + up / DENSITY_STEP_PX)
}
function onHandleUp(e: PointerEvent) {
  if (!dragging) return
  dragging = false
  if (!dragMoved) store.cycleDockDensity()
  ;(e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId)
}
</script>

<template>
	<div class="note-tools">
		<!-- Poignée : densité par paliers -->
		<div
			class="nt-handle"
			title="Glisser pour afficher plus d'outils"
			@pointerdown="onHandleDown"
			@pointermove="onHandleMove"
			@pointerup="onHandleUp"
			@pointercancel="onHandleUp"
		>
			<span class="nt-handle-bar" />
		</div>

		<!-- Bandeau couleur (toujours visible) -->
		<ColorRibbon />

		<!-- Rangée principale (mesurée, non-wrappante) -->
		<div
			ref="mainRow"
			class="nt-row"
		>
			<ToolSelector :tools="metaVisible" />

			<div class="nt-tools-divider" />

			<ToolSelector :tools="pensVisible" />

			<div class="nt-tools-divider" />

			<!-- Formes rapides : segment (fixe) + dernier outil (dynamique) -->
			<ToolSelector :tools="['segment']" />
			<button
				v-if="!over('lastUsed')"
				class="tool-button"
				:class="{ active: store.tool.tool === store.lastSecondaryTool }"
				title="Dernier outil"
				@click="onToolTap(store.lastSecondaryTool)"
			>
				<span class="icon-wrapper"><PiIcon :icon="faceIcon(store.lastSecondaryTool)" /></span>
			</button>

			<div class="nt-tools-divider" />

			<!-- WIDTH : inline (large) ou bouton (étroit) ou désactivé (select/move) -->
			<button
				v-if="widthDisabled"
				class="nt-chip"
				disabled
				title="Épaisseur"
			>
				<span class="nt-width-line" />
			</button>
			<button
				v-else-if="widthCompact"
				class="nt-chip"
				title="Épaisseur"
				@click="widthPopoverOpen = true"
			>
				<span
					class="nt-width-line"
					:style="{ height: Math.max(2, store.tool.width / 2) + 'px', background: store.tool.color }"
				/>
			</button>
			<div
				v-else
				class="nt-width-inline"
			>
				<WidthSelector
					:model-value="store.tool.width"
					:tool="store.tool.tool"
					:color="store.tool.color"
					@update:model-value="onWidth"
				/>
				<button
					class="nt-chip nt-width-caret"
					title="Épaisseur libre"
					@click="widthPopoverOpen = true"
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
				v-if="!over('redo')"
				class="nt-chip"
				:disabled="!store.canRedo"
				title="Rétablir"
				@click="store.redo()"
			>
				<PiIcon icon="rotate-right" />
			</button>

			<!-- Zoom -->
			<button
				v-if="!over('zoom')"
				class="nt-chip"
				title="Zoom"
				@click="zoomPopoverOpen = true"
			>
				<PiIcon icon="magnifying-glass-plus" />
			</button>

			<!-- Débordement « outils » -->
			<button
				v-if="hasOverflow"
				class="nt-chip"
				title="Plus d'outils"
				@click="overflowOpen = true"
			>
				<PiIcon icon="grip" />
			</button>

			<div class="nt-tools-divider" />

			<!-- Menu appli -->
			<button
				class="nt-chip"
				title="Menu"
				@click="store.sidebarOpen = true"
			>
				<PiIcon icon="ellipsis" />
			</button>
		</div>

		<!-- Ligne maths (palier ≥ 1) -->
		<div
			v-if="showMath"
			class="nt-row nt-row-secondary"
		>
			<ToolSelector :tools="SHAPE_TOOLS" />
		</div>

		<!-- Ligne widgets (palier 2) -->
		<div
			v-if="showWidgets"
			class="nt-row nt-row-secondary"
		>
			<ToolSelector :tools="WIDGET_TOOLS" />
		</div>
	</div>

	<!-- Popover WIDTH (valeur libre) -->
	<Popover
		v-model="widthPopoverOpen"
		title="Épaisseur"
	>
		<WidthSelector
			:model-value="store.tool.width"
			:tool="store.tool.tool"
			:color="store.tool.color"
			:show-slider="true"
			@update:model-value="onWidth"
		/>
	</Popover>

	<!-- Popover Zoom -->
	<Popover
		v-model="zoomPopoverOpen"
		title="Zoom"
	>
		<ZoomControls />
	</Popover>

	<!-- Popover « outils » (débordement) -->
	<Popover
		v-model="overflowOpen"
		title="Outils"
	>
		<div class="nt-overflow">
			<ToolSelector
				v-if="overflowMetaTools.length"
				:tools="overflowMetaTools"
			/>
			<button
				v-if="over('lastUsed')"
				class="tool-button"
				:class="{ active: store.tool.tool === store.lastSecondaryTool }"
				title="Dernier outil"
				@click="onToolTap(store.lastSecondaryTool)"
			>
				<span class="icon-wrapper"><PiIcon :icon="faceIcon(store.lastSecondaryTool)" /></span>
			</button>
			<button
				v-if="over('redo')"
				class="nt-chip"
				:disabled="!store.canRedo"
				title="Rétablir"
				@click="store.redo()"
			>
				<PiIcon icon="rotate-right" />
			</button>
			<ZoomControls v-if="over('zoom')" />
		</div>
	</Popover>

	<!-- Tiroir de configuration de l'outil actif (re-tap) -->
	<Popover
		v-model="store.toolConfigOpen"
		title="Réglages de l'outil"
	>
		<div class="tool-settings">
			<div
				v-if="activeModes.length > 1"
				class="ts-section"
			>
				<span class="ts-label">Variante</span>
				<div class="nt-shape-modes">
					<button
						v-for="m in activeModes"
						:key="m.id"
						class="nt-shape-mode"
						:class="{ active: isActiveMode(m.id) }"
						:title="MODE_LABEL[m.id] ?? m.id"
						@click="store.setToolMode(store.tool.tool, m.id)"
					>
						<PiIcon :icon="m.icon" />
					</button>
				</div>
			</div>
			<ToolOptions v-if="hasToolOptions(store.tool.tool)" />
			<div class="ts-section">
				<span class="ts-label">Calque</span>
				<LayerSelector
					:model-value="store.tool.layer"
					@update:model-value="onLayer"
				/>
			</div>
		</div>
	</Popover>
</template>
```

- [ ] **Step 2: Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur ; aucun import non résolu.

- [ ] **Step 3: Vérifier le comportement en preview**

Dans `npm run dev`, fenêtre large :
1. Bandeau couleur + rangée principale visibles ; `select move erase | pen highlight | segment lastUsed | [fin simple double ▾] | undo redo zoom menu`.
2. Tirer la poignée vers le haut → ligne maths apparaît (palier 1), puis ligne widgets (palier 2) ; recharger conserve le palier.
3. Choisir une forme dans la ligne maths (ex. rectangle) → `lastUsed` affiche désormais le rectangle.
4. Re-taper l'outil actif (ex. un stylo) → tiroir « Réglages de l'outil » (variante si applicable + options + calque).
5. WIDTH : 3 préréglages + caret `▾` (slider) ; désactivé sur select/move ; gomme avec tailles 20/40/60.

Fenêtre étroite :
6. WIDTH se réduit en 1 bouton (popover) ; en réduisant encore, `lastUsed`, puis `zoom`, `redo`, `move`, `highlight`, `erase` basculent dans le popover « outils » ; `select pen segment WIDTH undo menu` restent.

- [ ] **Step 4: Commit**

```bash
git add src/vue/NoteTools.vue
git commit -m "feat(dock): NoteTools tableau-blanc (rangee principale + paliers + tiroir config)"
```

---

### Task 6 : Styles du dock (`pi-note.css`)

**Files:**
- Modify: `src/styles/pi-note.css`

- [ ] **Step 1: Ajouter les styles WIDTH inline, lignes secondaires et popovers**

Juste après le bloc `.nt-color-dot:hover { ... }` (vers la ligne 360 de `src/styles/pi-note.css`), insérer :

```css
/* WIDTH inline (préréglages + caret) dans la rangée principale */
.nt-width-inline {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.nt-width-inline .width-selector { flex-direction: row; gap: 4px; }
.nt-width-inline .slider-row { display: none; }
.nt-width-caret { width: 22px; }
.nt-width-caret svg { width: 12px; height: 12px; }

/* Trait d'épaisseur dans le bouton WIDTH compact / désactivé */
.nt-width-line {
  display: inline-block;
  width: 18px;
  height: 2px;
  border-radius: 2px;
  background: var(--pn-text-muted);
}

/* Lignes secondaires (maths / widgets) : centrées sous la rangée principale */
.nt-row-secondary { justify-content: center; }

/* Popover « outils » (débordement) */
.nt-overflow {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: center;
}
```

- [ ] **Step 2: Vérifier en preview**

Dans `npm run dev` :
- Les 3 préréglages d'épaisseur s'affichent en ligne (le slider est masqué inline, accessible via le caret `▾`).
- Le bouton WIDTH compact / désactivé montre un trait.
- Les lignes maths/widgets sont centrées.
- Le popover « outils » empile proprement les items débordés.

- [ ] **Step 3: Commit**

```bash
git add src/styles/pi-note.css
git commit -m "style(dock): WIDTH inline, lignes secondaires, popover outils"
```

---

### Task 7 : Nettoyage des mécanismes obsolètes

**Files:**
- Modify: `src/core/dock-tools.ts`, `tests/core/dock-tools.test.ts`
- Modify: `src/store/useNoteStore.ts`
- Modify: `src/styles/pi-note.css`

> `nextModeId` (cycle) et `lastShapeTool`/`lastPenTool` ne sont plus utilisés. Styles `.tb-badge`, `.nt-group`, `.nt-color-dot` devenus morts.

- [ ] **Step 1: Vérifier qu'aucun usage ne subsiste**

Run: `npx vitest run` puis rechercher :
- `nextModeId` : seulement dans `dock-tools.ts` + son test.
- `lastShapeTool` / `lastPenTool` : seulement dans `useNoteStore.ts`.
- `tb-badge` / `nt-group` / `nt-color-dot` : seulement dans `pi-note.css`.

(Si un usage subsiste, le traiter avant de continuer.)

- [ ] **Step 2: Retirer `nextModeId` et son test**

Dans `src/core/dock-tools.ts`, supprimer la fonction `nextModeId` (et son commentaire).
Dans `tests/core/dock-tools.test.ts`, retirer `nextModeId` de l'import du haut et supprimer le bloc `describe('nextModeId', ...)`.

- [ ] **Step 3: Retirer `lastShapeTool` / `lastPenTool` du store**

Dans `src/store/useNoteStore.ts` :
- supprimer les déclarations `const lastShapeTool = ref<ToolType>('line')` et `const lastPenTool = ref<ToolType>('pen')` (avec leurs commentaires) ;
- supprimer les lignes `if (isShapeTool(newTool)) lastShapeTool.value = newTool` et `if (isPenTool(newTool)) lastPenTool.value = newTool` dans `selectTool` ;
- retirer `lastShapeTool, lastPenTool,` du `return` ;
- si `isShapeTool`/`isPenTool` ne sont plus utilisés, alléger l'import : `import {isMainRowTool} from '@core/dock-tools'`.

- [ ] **Step 4: Retirer les styles morts**

Dans `src/styles/pi-note.css`, supprimer les blocs `.tb-badge` (+ `.note-tools .tool-button.active .tb-badge`), `.nt-group`, et `.nt-color-dot` (+ `.nt-color-dot:hover`).

- [ ] **Step 5: Vérifier compilation + tests**

Run: `npm run build` (sans erreur) puis `npx vitest run` (PASS).

- [ ] **Step 6: Commit**

```bash
git add src/core/dock-tools.ts tests/core/dock-tools.test.ts src/store/useNoteStore.ts src/styles/pi-note.css
git commit -m "refactor(dock): retrait cycle/badge + lastShape/PenTool (obsoletes)"
```

---

### Task 8 : Vérification finale

**Files:** aucun (vérification)

- [ ] **Step 1: Suite de tests verte**

Run: `npm run test`
Expected: PASS — y compris `tests/core/dock-tools.test.ts`.

- [ ] **Step 2: Build de la librairie**

Run: `npm run build`
Expected: build `dist/pi-note.*` sans erreur.

- [ ] **Step 3: Revue preview des critères de la spec**

Dans `npm run dev`, vérifier :
- [ ] Palier 0 par défaut : bandeau couleur + rangée principale uniquement.
- [ ] Poignée : palier 1 (ligne maths), palier 2 (ligne widgets) ; persiste au rechargement.
- [ ] Rangée étroite : WIDTH se réduit, puis `lastUsed → zoom → redo → move → highlight → erase` débordent ; `select pen segment WIDTH undo menu` restent.
- [ ] WIDTH : 3 préréglages + slider quand large ; bouton + popover quand étroit ; désactivé select/move ; gomme 20/40/60.
- [ ] `lastUsed` reflète le dernier outil hors rangée principale (défaut cercle).
- [ ] Re-tap d'un outil actif → tiroir config (variante + options + calque) ; aucun badge `+`.
- [ ] Couleur au bandeau, épaisseur au WIDTH (absents du tiroir config).

- [ ] **Step 4: Synchroniser la doc**

Lancer le skill `/sync-doc` (met à jour `.claude/docs/pinote.md` : §10 store, §13 NoteTools) et marquer la spec LIVRÉE.

---

## Self-review

**Couverture spec :**
- Bandeau couleur toujours visible → Task 5 (`<ColorRibbon />` hors condition).
- Rangée principale + ordre → Task 5.
- Paliers de hauteur (poignée) → Task 2 (`dockDensity` palier) + Task 5 (`showMath`/`showWidgets`, poignée).
- Repli largeur stratégie A + ordre de chute → Task 1 (`dockCollapse`/`OVERFLOW_ORDER`) + Task 5 (`over`, popover « outils »).
- `segment` fixe + `lastUsed` dynamique (exclusions) → Task 1 (`isMainRowTool`) + Task 2 (`lastSecondaryTool`) + Task 5.
- WIDTH inline/popover, désactivé select/move, gomme relevée → Task 3 + Task 5 + Task 6.
- Tiroir config (modes + options + calque) au re-tap, sans cycle/badge → Task 2 (`toolConfigOpen`) + Task 4 (ToolSelector) + Task 5 (tiroir).
- Nettoyage cycle/badge/lastShape-Pen → Task 7.

**Placeholders :** aucun ; chaque step de code est complet.

**Cohérence des types :** `dockCollapse`/`OVERFLOW_ORDER`/`isMainRowTool` (Task 1) utilisés à l'identique Task 5. `lastSecondaryTool`/`toolConfigOpen` (Task 2) lus Task 4/5 via `store.*`. `dockDensity` reste `0|1|2` (sémantique = palier). `setDockDensity`/`cycleDockDensity` réutilisés (existants).

**Portabilité :** zéro `<style>` dans les `.vue` ; réutilisation de `ColorRibbon`/`WidthSelector`/`ZoomControls`/`ToolOptions`/`LayerSelector`/`Popover`/`ToolSelector` ; priorité au store.

---

## Execution Handoff

Plan complet, sauvegardé dans `.claude/docs/plans/2026-06-14-dock-refonte-tableau-blanc.md`.
