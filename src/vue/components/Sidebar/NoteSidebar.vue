<script setup lang="ts">
import {ref, watch} from 'vue'
import SidebarPanelNavigator from './SidebarPanelNavigator.vue'
import SidebarPanelCanvas from './SidebarPanelCanvas.vue'
import SidebarPanelProperties from './SidebarPanelProperties.vue'
import SidebarPanelLayers from './SidebarPanelLayers.vue'
import PiIcon from '../PiIcon.vue'
import {useNoteStore} from "../../../store/useNoteStore"

const store = useNoteStore()

const openNavigator = ref(false)
const openCanvas  = ref(false)
const openProps   = ref(false)
const openLayers  = ref(false)

// Ouvre automatiquement le panel Propriétés quand une shape est sélectionnée
watch(() => store.selectedShapeId, (id) => {
  if (id) openProps.value = true
})
</script>

<template>
	<div class="sidebar">
		<!-- Topbar ──────────────────────────────────────── -->
		<div class="sidebar-topbar">
			<span class="sidebar-title">PiNote</span>

			<div class="sidebar-topbar-panel">
				<div class="undo-redo">
					<button
						class="btn"
						:disabled="!store.canUndo"
						title="Annuler"
						@click="store.undo()"
					>
						<PiIcon icon="rotate-left" />
					</button>
					<button
						class="btn"
						:disabled="!store.canRedo"
						title="Rétablir"
						@click="store.redo()"
					>
						<PiIcon icon="rotate-right" />
					</button>
				</div>

				<button
					class="close-btn"
					title="Fermer le panneau"
					@click="store.sidebarOpen = false"
				>
					<PiIcon icon="chevron-right" />
				</button>
			</div>
		</div>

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

		<!-- 2. Canvas ───────────────────────────────────── -->
		<div class="sec">
			<button
				class="sec-header"
				@click="openCanvas = !openCanvas"
			>
				<span class="sec-title">Canvas</span>
				<span
					class="chevron"
					:class="{ open: openCanvas }"
				><PiIcon icon="chevron-right" /></span>
			</button>
			<sidebar-panel-canvas v-show="openCanvas" />
		</div>

		<!-- 3. Calques ─────────────────────────────────── -->
		<div class="sec">
			<button
				class="sec-header"
				@click="openLayers = !openLayers"
			>
				<span class="sec-title">Calques</span>
				<span
					class="chevron"
					:class="{ open: openLayers }"
				><PiIcon icon="chevron-right" /></span>
			</button>
			<sidebar-panel-layers v-show="openLayers" />
		</div>

		<!-- 4. Propriétés ───────────────────────────────── -->
		<div class="sec sec-props">
			<button
				class="sec-header"
				@click="openProps = !openProps"
			>
				<span class="sec-title">Propriétés</span>
				<span
					class="chevron"
					:class="{ open: openProps }"
				><PiIcon icon="chevron-right" /></span>
			</button>
			<sidebar-panel-properties v-show="openProps" />
		</div>
	</div>
</template>

