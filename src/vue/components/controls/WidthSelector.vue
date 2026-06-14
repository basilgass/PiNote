<script setup lang="ts">
import {computed} from 'vue'
import {ToolType} from "../../types"

const selectedWidth = defineModel<number>()

interface Props {
  tool: ToolType
  color?: string
  showSlider?: boolean
}

const props = defineProps<Props>()

const widths = computed<number[]>(() => {
  switch (props.tool) {
    case 'highlighter':
      return [16, 24, 32]
    case 'eraser':
      return [20, 50, 100]
    case 'text':
      return [16, 24, 32]
    default:
      return [2, 4, 6]
  }
})

const maxWidth = computed(() => {
  if (props.tool === 'eraser') return 120
  if (props.tool === 'text')   return 72
  return 30
})

/**
 * Niveau allumé de la jauge (0..3) : nombre de préréglages ≤ valeur courante.
 * Une valeur libre allume jusqu'au préréglage inférieur le plus proche.
 */
const activeLevel = computed(() => {
  const v = selectedWidth.value ?? 0
  let lvl = 0
  widths.value.forEach((w, i) => { if (v >= w) lvl = i + 1 })
  return lvl
})

function onInput(e: Event) {
  const v = Number((e.target as HTMLInputElement).value)
  if (v > 0) selectedWidth.value = v
}
</script>

<template>
	<div class="width-selector">
		<!-- Jauge cumulative 1×3 : cliquer la cellule i allume 1..i (fin / normal / large) -->
		<div class="width-gauge">
			<button
				v-for="(w, i) in widths"
				:key="w"
				class="wg-cell"
				:class="{ on: i < activeLevel }"
				:title="i === 0 ? 'Fin' : i === 1 ? 'Normal' : 'Large'"
				@click="selectedWidth = w"
			>
				<span
					class="wg-bar"
					:style="{ height: (i + 1) * 2 + 'px' }"
				/>
			</button>
		</div>

		<div
			v-if="showSlider"
			class="slider-row"
		>
			<input
				type="range"
				class="slider"
				:min="1"
				:max="maxWidth"
				:value="selectedWidth"
				@input="onInput"
			>
			<input
				type="number"
				class="number-input"
				:min="1"
				:max="maxWidth"
				:value="selectedWidth"
				@change="onInput"
			>
		</div>
	</div>
</template>
