<script setup lang="ts">
import {computed, ref} from 'vue'
import {useNoteStore} from '../../store/useNoteStore'
import {getConfig} from '../../config/PiNoteConfig'
import Popover from './Popover.vue'
import ColorPalette from './ColorPalette.vue'

const store = useNoteStore()
const presets = getConfig().colorPresets
const paletteOpen = ref(false)

/** Segment actif : le preset dont la valeur correspond à la couleur de dessin courante. */
const activeValue = computed(() => store.currentColor)
</script>

<template>
	<div class="color-ribbon">
		<button
			v-for="p in presets"
			:key="p.value"
			class="cr-seg"
			:class="{ active: activeValue === p.value }"
			:style="{ background: p.value }"
			:title="p.label"
			@click="store.setColor(p.value)"
		/>
		<button
			class="cr-more"
			title="Palette complète"
			@click="paletteOpen = true"
		>+</button>
	</div>

	<Popover
		v-model="paletteOpen"
		title="Couleur"
	>
		<ColorPalette @picked="paletteOpen = false" />
	</Popover>
</template>
