<script setup lang="ts">
import {ref} from 'vue'
import SidebarPanelNavigator from './SidebarPanelNavigator.vue'
import SidebarPanelCanvas from './SidebarPanelCanvas.vue'
import SidebarPanelLayers from './SidebarPanelLayers.vue'
import PiIcon from '../PiIcon.vue'
import {useNoteStore} from "../../../store/useNoteStore"

const store = useNoteStore()

const openNavigator = ref(false)
const openLayers    = ref(false)
const openDocument  = ref(false)
</script>

<template>
	<div class="sidebar">
		<!-- Topbar -->
		<div class="sidebar-topbar">
			<span class="sidebar-title">PiNote</span>
			<div class="sidebar-topbar-panel">
				<button
					class="close-btn"
					title="Fermer le panneau"
					@click="store.sidebarOpen = false"
				>
					<PiIcon icon="chevron-right" />
				</button>
			</div>
		</div>

		<!-- 1. Navigation -->
		<div class="sec sec-history">
			<div class="sec-header-row">
				<button class="sec-header-btn" @click="openNavigator = !openNavigator">
					<span class="sec-title">Navigation</span>
					<span class="chevron" :class="{ open: openNavigator }"><PiIcon icon="chevron-right" /></span>
				</button>
			</div>
			<sidebar-panel-navigator v-show="openNavigator" />
		</div>

		<!-- 2. Calques -->
		<div class="sec">
			<button class="sec-header" @click="openLayers = !openLayers">
				<span class="sec-title">Calques</span>
				<span class="chevron" :class="{ open: openLayers }"><PiIcon icon="chevron-right" /></span>
			</button>
			<sidebar-panel-layers v-show="openLayers" />
		</div>

		<!-- 3. Document -->
		<div class="sec">
			<button class="sec-header" @click="openDocument = !openDocument">
				<span class="sec-title">Document</span>
				<span class="chevron" :class="{ open: openDocument }"><PiIcon icon="chevron-right" /></span>
			</button>
			<sidebar-panel-canvas v-show="openDocument" />
		</div>
	</div>
</template>
