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

			<!-- WIDTH : inline (large), bouton (étroit), ou désactivé (select/move) -->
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
					:style="{ height: Math.min(12, Math.max(2, store.tool.width / 2)) + 'px', background: store.tool.color }"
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
