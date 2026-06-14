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
// collapseLevel : 0 = tout déplié · 1 = formes repliées · 2 = + stylos repliés · 3 = ultra-compact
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
  while (el.scrollWidth > el.clientWidth + 1 && collapseLevel.value < 3) {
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
// Ultra-compact (très petit mobile) : strict minimum = sélection · stylo · couleur · menu.
const ultraCompact = computed(() => collapseLevel.value >= 3)
// Re-mesurer quand la composition de la rangée change (densité, sélection d'outil).
watch(() => [store.dockDensity, store.tool.tool], () => { void measure() })

const metaTools = computed<ToolType[]>(() => ultraCompact.value ? ['select'] : META_TOOLS)

// ── Densité (axe hauteur) ────────────────────────────────────────────────────
const showRibbon = computed(() => store.dockDensity >= 1)
const showManip = computed(() => store.dockDensity === 2)

// ── Poignée glissable (règle la densité) ─────────────────────────────────────
// Glisser vers le haut = plus de rangées ; vers le bas = moins. Tap = cycle.
let dragging = false
let dragMoved = false
let dragStartY = 0
let dragStartDensity = 0
const DENSITY_STEP_PX = 28

function onHandleDown(e: PointerEvent) {
  dragging = true
  dragMoved = false
  dragStartY = e.clientY
  dragStartDensity = store.dockDensity
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function onHandleMove(e: PointerEvent) {
  if (!dragging) return
  const up = dragStartY - e.clientY            // vers le haut = positif
  if (Math.abs(up) > 4) dragMoved = true
  store.setDockDensity(dragStartDensity + up / DENSITY_STEP_PX)
}
function onHandleUp(e: PointerEvent) {
  if (!dragging) return
  dragging = false
  if (!dragMoved) store.cycleDockDensity()     // tap simple = cycle
  ;(e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId)
}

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
		<!-- Poignée : glisser haut/bas pour la densité (tap = cycle) -->
		<div
			class="nt-handle"
			title="Glisser pour régler la hauteur de la barre"
			@pointerdown="onHandleDown"
			@pointermove="onHandleMove"
			@pointerup="onHandleUp"
			@pointercancel="onHandleUp"
		>
			<span class="nt-handle-bar" />
		</div>

		<!-- Rangée couleur (densité ≥ défaut) -->
		<ColorRibbon v-if="showRibbon" />

		<!-- Rangée outils (toujours présente, non-wrappante, mesurée) -->
		<div
			ref="toolsRow"
			class="nt-row"
		>
			<!-- Méta -->
			<ToolSelector :tools="metaTools" />

			<div
				v-if="!ultraCompact"
				class="nt-tools-divider"
			/>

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

			<!-- Formes : à plat, repliées en forme+, ou masquées (ultra-compact) -->
			<ToolSelector
				v-if="!collapseShapes"
				:tools="SHAPE_TOOLS"
			/>
			<button
				v-else-if="!ultraCompact"
				class="tool-button nt-group"
				:class="{ active: shapeActive }"
				title="Formes"
				@click="onShapeGroupTap"
			>
				<span class="icon-wrapper"><PiIcon :icon="faceIcon(store.lastShapeTool)" /></span>
				<span class="tb-badge">+</span>
			</button>

			<!-- Widgets : un bouton → tiroir (masqué en ultra-compact) -->
			<button
				v-if="!ultraCompact"
				class="nt-chip"
				title="Widgets"
				@click="widgetDrawerOpen = true"
			>
				<PiIcon icon="tool-graph" />
			</button>

			<div
				v-if="!ultraCompact"
				class="nt-tools-divider"
			/>

			<!-- Couleur (compact uniquement) : pastille → rouvre le ruban -->
			<button
				v-if="store.dockDensity === 0"
				class="nt-chip nt-color-dot"
				:style="{ background: store.currentColor }"
				title="Couleur"
				@click="colorDrawerOpen = true"
			/>

			<!-- Annuler / Rétablir (masqués en ultra-compact) -->
			<button
				v-if="!ultraCompact"
				class="nt-chip"
				:disabled="!store.canUndo"
				title="Annuler"
				@click="store.undo()"
			>
				<PiIcon icon="rotate-left" />
			</button>
			<button
				v-if="!ultraCompact"
				class="nt-chip"
				:disabled="!store.canRedo"
				title="Rétablir"
				@click="store.redo()"
			>
				<PiIcon icon="rotate-right" />
			</button>

			<div
				v-if="!ultraCompact"
				class="nt-tools-divider"
			/>

			<!-- Menu -->
			<button
				class="nt-chip"
				title="Menu"
				@click="store.sidebarOpen = true"
			>
				<PiIcon icon="ellipsis" />
			</button>
		</div>

		<!-- Rangée manipulation (densité étendue) : réglages outil + zoom, sous le dock -->
		<template v-if="showManip">
			<ToolSettingsPanel />
			<ZoomControls />
		</template>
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
