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
