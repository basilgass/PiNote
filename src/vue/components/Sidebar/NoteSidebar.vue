<script setup lang="ts">
import {ref} from 'vue'
import SidebarPanelNavigator from './SidebarPanelNavigator.vue'
import SidebarPanelCanvas from './SidebarPanelCanvas.vue'
import SidebarPanelLayers from './SidebarPanelLayers.vue'
import ZoomControls from '../ZoomControls.vue'
import PiIcon from '../PiIcon.vue'
import {useNoteStore} from "../../../store/useNoteStore"

const store = useNoteStore()

const openExport    = ref(false)
const openZoom      = ref(false)
const openDocument  = ref(false)
const openLayers    = ref(false)
const openNavigator = ref(false)

const fileInput = ref<HTMLInputElement | null>(null)

async function onFileLoad(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  await store.importJSON(file)
  input.value = ''
  store.sidebarOpen = false
}

function newDocument() {
  if (confirm('Nouveau document : toutes les pages seront supprimées. Continuer ?')) {
    store.newDocument()
    store.sidebarOpen = false
  }
}

function save() {
  store.exportJSON()
  store.sidebarOpen = false
}

function exportPNG(format: 'screen' | 'a4-auto' | 'a4-portrait' | 'a4-landscape') {
  store.exportPNG(format)
  store.sidebarOpen = false
}
</script>

<template>
	<div class="sidebar">
		<!-- Topbar -->
		<div class="sidebar-topbar">
			<span class="sidebar-title">PiNote</span>
			<div class="sidebar-topbar-panel">
				<button class="close-btn" title="Fermer le panneau" @click="store.sidebarOpen = false">
					<PiIcon icon="chevron-right" />
				</button>
			</div>
		</div>

		<!-- Actions Fichier -->
		<button class="pn-menu-item" @click="newDocument()"><span>Nouveau document</span></button>
		<button class="pn-menu-item" @click="fileInput?.click()"><span>Ouvrir…</span></button>
		<button class="pn-menu-item" @click="save()"><span>Enregistrer</span></button>
		<input ref="fileInput" type="file" accept=".json,.pinote.json" style="display:none" @change="onFileLoad">

		<!-- Exporter (déplié inline) -->
		<div class="sec">
			<button class="sec-header" @click="openExport = !openExport">
				<span class="sec-title">Exporter</span>
				<span class="chevron" :class="{ open: openExport }"><PiIcon icon="chevron-right" /></span>
			</button>
			<div v-show="openExport" class="menu-export">
				<div class="menu-export-row">
					<button class="pn-menu-item menu-export-item" @click="exportPNG('screen')"><span>PNG</span></button>
				</div>
				<div class="menu-export-row">
					<button class="pn-menu-item menu-export-item" @click="exportPNG('a4-auto')"><span>A4 auto</span></button>
				</div>
				<div class="menu-export-row">
					<button class="pn-menu-item menu-export-item" @click="exportPNG('a4-portrait')"><span>A4 portrait</span></button>
					<button
						class="menu-eye"
						:class="{ active: store.pageFormat === 'a4-portrait' }"
						title="Afficher / cacher l'aperçu de page A4 portrait"
						@click="store.setPageFormat('a4-portrait')"
					>
						<PiIcon :icon="store.pageFormat === 'a4-portrait' ? 'eye' : 'eye-slash'" />
					</button>
				</div>
				<div class="menu-export-row">
					<button class="pn-menu-item menu-export-item" @click="exportPNG('a4-landscape')"><span>A4 paysage</span></button>
					<button
						class="menu-eye"
						:class="{ active: store.pageFormat === 'a4-landscape' }"
						title="Afficher / cacher l'aperçu de page A4 paysage"
						@click="store.setPageFormat('a4-landscape')"
					>
						<PiIcon :icon="store.pageFormat === 'a4-landscape' ? 'eye' : 'eye-slash'" />
					</button>
				</div>
			</div>
		</div>

		<!-- Zoom (déplié, ne ferme pas) -->
		<div class="sec">
			<button class="sec-header" @click="openZoom = !openZoom">
				<span class="sec-title">Zoom</span>
				<span class="chevron" :class="{ open: openZoom }"><PiIcon icon="chevron-right" /></span>
			</button>
			<ZoomControls v-show="openZoom" />
		</div>

		<div class="menu-sep" />

		<!-- Document -->
		<div class="sec">
			<button class="sec-header" @click="openDocument = !openDocument">
				<span class="sec-title">Document</span>
				<span class="chevron" :class="{ open: openDocument }"><PiIcon icon="chevron-right" /></span>
			</button>
			<sidebar-panel-canvas v-show="openDocument" />
		</div>

		<!-- Calques -->
		<div class="sec">
			<button class="sec-header" @click="openLayers = !openLayers">
				<span class="sec-title">Calques</span>
				<span class="chevron" :class="{ open: openLayers }"><PiIcon icon="chevron-right" /></span>
			</button>
			<sidebar-panel-layers v-show="openLayers" />
		</div>

		<!-- Navigation -->
		<div class="sec sec-history">
			<div class="sec-header-row">
				<button class="sec-header-btn" @click="openNavigator = !openNavigator">
					<span class="sec-title">Navigation</span>
					<span class="chevron" :class="{ open: openNavigator }"><PiIcon icon="chevron-right" /></span>
				</button>
			</div>
			<sidebar-panel-navigator v-show="openNavigator" />
		</div>
	</div>
</template>
