<script setup lang="ts">
import {ShapeFactory} from "@core/ShapeFactory"
import PiIcon from "../PiIcon.vue"
import {useNoteStore} from "../../../store/useNoteStore"
import {ToolType} from "../../../types"
import {nextModeId} from "@core/dock-tools"

const store = useNoteStore()

const props = withDefaults(defineProps<{ tools?: ToolType[] }>(), {
  tools: () => ['pen', 'highlighter', 'eraser', 'line', 'segment', 'circle', 'rectangle']
})

const TOOL_ICON: Record<string, string> = {
  select:      'arrow-pointer',
  pen:         'pen-nib',
  highlighter: 'highlighter',
  eraser:      'eraser',
  move:        'arrows-up-down-left-right',
  text:        'tool-text',
  line:        'tool-line',
  segment:     'tool-segment',
  vector:      'tool-vector',
  polygon:     'draw-polygon',
  arc:         'arc',
  graph:       'tool-graph',
}

function toolIcon(tool: string): string {
  const modes = ShapeFactory.getModes(tool as ToolType)
  if (modes.length > 1) {
    const cur = store.tool.toolModes[tool as ToolType] ?? modes[0].id
    return modes.find(m => m.id === cur)?.icon ?? tool
  }
  return TOOL_ICON[tool] ?? tool
}

/** Vrai si l'outil a plusieurs modes : il porte alors le badge « + ». */
function hasModes(tool: ToolType): boolean {
  return ShapeFactory.getModes(tool).length > 1
}

/**
 * Clic sur un bouton d'outil (règle unique du dock) :
 * - inactif → sélectionne l'outil ;
 * - actif multi-mode → cycle sur le mode suivant ;
 * - actif sans mode → rien (les réglages vivent dans la rangée étendue).
 */
function onClick(tool: ToolType) {
  const isActive = store.tool.tool === tool
  if (isActive && hasModes(tool)) {
    const modes = ShapeFactory.getModes(tool)
    const cur = store.tool.toolModes[tool] ?? modes[0].id
    store.setToolMode(tool, nextModeId(modes.map(m => m.id), cur))
    return
  }
  if (isActive) return
  store.selectTool(tool)
}
</script>

<template>
	<div class="tool-selector">
		<button
			v-for="tool in props.tools"
			:key="tool"
			class="tool-button"
			:class="{ active: store.tool.tool === tool }"
			@click="onClick(tool)"
		>
			<span class="icon-wrapper">
				<PiIcon :icon="toolIcon(tool)" />
			</span>
			<span
				v-if="hasModes(tool)"
				class="tb-badge"
			>+</span>
		</button>
	</div>
</template>
