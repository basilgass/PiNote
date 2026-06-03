<script setup lang="ts">
import {useNoteStore} from '../../store/useNoteStore'
import ColorSelector from './controls/ColorSelector.vue'

const store = useNoteStore()

const emit = defineEmits<{ picked: [color: string] }>()

function onPick(color: string) {
  store.setColor(color)
  emit('picked', color)
}
</script>

<template>
	<div class="color-palette">
		<div
			v-if="store.recentColors.length"
			class="cp-recents"
		>
			<button
				v-for="c in store.recentColors"
				:key="c"
				class="cp-recent"
				:style="{ background: c }"
				:title="c"
				@click="onPick(c)"
			/>
		</div>
		<ColorSelector
			:model-value="store.currentColor"
			:tool="store.tool.tool"
			@pick="onPick"
		/>
	</div>
</template>
