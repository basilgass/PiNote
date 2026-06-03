<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import ToolSelector from '@pi-vue/components/controls/ToolSelector.vue'
import {useNoteStore} from '../store/useNoteStore'
import PiIcon from '@pi-vue/components/PiIcon.vue'
import Popover from '@pi-vue/components/Popover.vue'
import ColorRibbon from '@pi-vue/components/ColorRibbon.vue'
import ToolSettingsPanel from '@pi-vue/components/ToolSettingsPanel.vue'
import {ShapeFactory} from '@core/ShapeFactory'
import type {ToolType} from '../types'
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
// Une forme est active : le bouton scindé entier (face + caret) prend l'état sélectionné.
const shapeActive = computed(() => isShapeTool(store.tool.tool))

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

// Liste verticale du sélecteur : une forme par ligne + boutons de mode inline (line/segment/circle/rectangle).
const SHAPE_LABEL: Record<string, string> = {
  line: 'Droite', segment: 'Segment', vector: 'Vecteur', circle: 'Cercle',
  rectangle: 'Rectangle', polygon: 'Polygone', arc: 'Arc',
}
const BASE_ICON: Record<string, string> = {
  vector: 'tool-vector', polygon: 'draw-polygon', arc: 'arc',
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

/** Icône de tête d'une ligne : variante du mode courant pour les formes multi-modes. */
function leadIcon(tool: ToolType): string {
  const modes = ShapeFactory.getModes(tool)
  if (modes.length > 1) {
    const cur = store.tool.toolModes[tool] ?? modes[0].id
    return modes.find(m => m.id === cur)?.icon ?? modes[0].icon
  }
  return BASE_ICON[tool] ?? tool
}

function isActiveMode(tool: ToolType, modeId: string): boolean {
  if (store.tool.tool !== tool) return false
  const modes = ShapeFactory.getModes(tool)
  const cur = store.tool.toolModes[tool] ?? modes[0]?.id
  return cur === modeId
}

function pickShape(tool: ToolType) {
  if (store.tool.tool === tool) { shapeSelectorOpen.value = false; return }
  store.selectTool(tool)
}

function pickMode(tool: ToolType, modeId: string) {
  store.setToolMode(tool, modeId)
}
</script>

<template>
	<div class="note-tools">
		<ToolSettingsPanel v-if="store.toolSettingsOpen" />
		<ColorRibbon />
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
				:class="{ active: shapeActive }"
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

	<!-- Sélecteur de formes (▾) : liste verticale, une forme par ligne + modes inline -->
	<Popover
		v-model="shapeSelectorOpen"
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
</template>
