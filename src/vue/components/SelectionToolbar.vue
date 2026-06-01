<script lang="ts" setup>
import {computed} from 'vue'
import {useNoteStore} from '../../store/useNoteStore'
import PiIcon from './PiIcon.vue'

const store = useNoteStore()

/** Visible quand la sélection est non vide et qu'aucun glissé n'est en cours. */
const visible = computed(() => store.selectionBounds !== null && !store.selectionInteracting)

/** Position écran : centre du bord supérieur de la bbox (projection monde→écran). */
const style = computed(() => {
  const b = store.selectionBounds
  if (!b) return {}
  const left = (b.minX + b.maxX) / 2 * store.viewScale + store.viewX
  const top = b.minY * store.viewScale + store.viewY
  return {left: `${left}px`, top: `${top}px`}
})
</script>

<template>
  <div
    v-if="visible"
    class="selection-toolbar"
    :style="style"
  >
    <button
      v-if="store.selectedIds.length >= 2"
      class="btn"
      title="Grouper la sélection"
      @click="store.groupSelection()"
    >
      <PiIcon icon="group" />
    </button>
    <button
      v-if="store.selectionHasGroup"
      class="btn"
      title="Dégrouper"
      @click="store.ungroupSelection()"
    >
      <PiIcon icon="ungroup" />
    </button>
    <button
      class="btn"
      title="Dupliquer la sélection"
      @click="store.duplicateSelection()"
    >
      <PiIcon icon="clone" />
    </button>
    <button
      class="btn"
      title="Supprimer la sélection"
      @click="store.deleteSelection()"
    >
      <PiIcon icon="trash-can" />
    </button>
  </div>
</template>
