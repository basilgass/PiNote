<script lang="ts" setup>
import {computed} from 'vue'
import {useNoteStore} from '../../store/useNoteStore'
import PiIcon from './PiIcon.vue'

const store = useNoteStore()

const ZOOM_MIN = 10
const ZOOM_MAX = 400

/** Pourcentage de zoom arrondi affiché. */
const zoomPercent = computed(() => Math.round(store.viewScale * 100))

function onSlider(e: Event) {
	const pct = Number((e.target as HTMLInputElement).value)
	store.setZoom(pct / 100)
}
</script>

<template>
	<div class="zoom-panel">
		<!-- Slider de zoom -->
		<div class="zoom-slider-row">
			<button
				class="btn"
				title="Zoom −"
				@click="store.zoomOut()"
			>
				<PiIcon icon="magnifying-glass-minus" />
			</button>
			<input
				class="zoom-slider"
				type="range"
				:min="ZOOM_MIN"
				:max="ZOOM_MAX"
				:value="zoomPercent"
				@input="onSlider"
			>
			<button
				class="btn"
				title="Zoom +"
				@click="store.zoomIn()"
			>
				<PiIcon icon="magnifying-glass-plus" />
			</button>
			<span class="zoom-value">{{ zoomPercent }}%</span>
		</div>

		<!-- Recadrage -->
		<div class="zoom-actions-row">
			<button
				class="btn"
				title="Tout afficher"
				@click="store.fitView()"
			>
				<PiIcon icon="expand" />
				<span>Tout afficher</span>
			</button>
			<button
				class="btn"
				title="Réinitialiser (100 %)"
				@click="store.resetView()"
			>
				<PiIcon icon="compress" />
				<span>100 %</span>
			</button>
		</div>

		<!-- Format de page -->
		<div class="zoom-format-row">
			<button
				class="btn"
				:class="{ 'btn-active': store.pageFormat === 'a4-portrait' }"
				title="A4 portrait"
				@click="store.setPageFormat('a4-portrait')"
			>
				<PiIcon icon="page-portrait" />
				<span>A4 portrait</span>
			</button>
			<button
				class="btn"
				:class="{ 'btn-active': store.pageFormat === 'a4-landscape' }"
				title="A4 paysage"
				@click="store.setPageFormat('a4-landscape')"
			>
				<PiIcon icon="page-landscape" />
				<span>A4 paysage</span>
			</button>
		</div>
	</div>
</template>
