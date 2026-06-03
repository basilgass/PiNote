<script setup lang="ts">
import {useNoteStore} from '../../store/useNoteStore'
import WidthSelector from './controls/WidthSelector.vue'
import LayerSelector from './controls/LayerSelector.vue'
import ToolOptions from './ToolOptions.vue'
import {hasToolOptions} from '@core/tool-options'
import type {LayerName} from '../../types'

const store = useNoteStore()

function onWidth(v: number | undefined) {
  if (v === undefined) return
  store.setToolWidth(v)
}

function onLayer(v: LayerName | null | undefined) {
  store.tool.layer = v ?? null
}
</script>

<template>
	<div class="tool-settings">
		<div class="ts-section">
			<span class="ts-label">Épaisseur</span>
			<WidthSelector
				:model-value="store.tool.width"
				:tool="store.tool.tool"
				:color="store.tool.color"
				:show-slider="true"
				@update:model-value="onWidth"
			/>
		</div>
		<div class="ts-section">
			<span class="ts-label">Calque</span>
			<LayerSelector
				:model-value="store.tool.layer"
				@update:model-value="onLayer"
			/>
		</div>
		<ToolOptions v-if="hasToolOptions(store.tool.tool)" />
	</div>
</template>
