<script setup lang="ts">
import {computed, ref} from 'vue'
import {useNoteStore} from '../../store/useNoteStore'
import {BASE_COLORS, isBaseColor} from '@core/color-presets'
import Popover from './Popover.vue'
import ColorPalette from './ColorPalette.vue'

const store = useNoteStore()
const paletteOpen = ref(false)

const activeValue = computed(() => store.currentColor)
/** Dernière couleur custom utilisée (hors palette de base), depuis les récents. */
const lastCustom = computed(() => store.recentColors.find(c => !isBaseColor(c)) ?? null)

/** Tap sur le swatch custom : applique la dernière custom, ou ouvre la palette s'il n'y en a pas. */
function onCustomTap() {
  if (lastCustom.value) store.setColor(lastCustom.value)
  else paletteOpen.value = true
}
</script>

<template>
	<div class="color-ribbon">
		<button
			v-for="c in BASE_COLORS"
			:key="c"
			class="cr-seg"
			:class="{ active: activeValue === c }"
			:style="{ background: c }"
			@click="store.setColor(c)"
		/>
		<!-- 6e couleur : custom (tap = applique la dernière couleur personnalisée) -->
		<button
			class="cr-seg cr-custom"
			:class="{ active: !!lastCustom && activeValue === lastCustom, 'cr-custom-empty': !lastCustom }"
			:style="lastCustom ? { background: lastCustom } : {}"
			title="Dernière couleur personnalisée"
			@click="onCustomTap"
		/>
		<!-- bouton demi-largeur : ouvre la palette complète -->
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
