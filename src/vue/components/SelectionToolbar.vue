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

const pivotIcon = computed(() => store.selectionPivotMode === 'corner' ? 'pivot-corner' : 'pivot-center')
const pivotTitle = computed(() =>
  store.selectionPivotMode === 'corner'
    ? 'Pivot : coin opposé (cliquer pour centrer)'
    : 'Pivot : centre (cliquer pour coin opposé)'
)
</script>

<template>
  <div
    v-if="visible"
    class="selection-toolbar"
    :style="style"
  >
    <!-- Section transformation : mode (resize actif / rotation grisée) + toggle de pivot -->
    <button
      class="btn"
      :class="{ 'btn-active': store.selectionTransformMode === 'resize' }"
      title="Redimensionner"
      @click="store.setSelectionTransformMode('resize')"
    >
      <PiIcon icon="expand" />
    </button>
    <button
      class="btn"
      disabled
      title="Rotation (à venir)"
    >
      <PiIcon icon="rotate-right" />
    </button>
    <button
      v-if="store.selectionTransformMode === 'resize'"
      class="btn"
      :title="pivotTitle"
      @click="store.toggleSelectionPivotMode()"
    >
      <PiIcon :icon="pivotIcon" />
    </button>

    <span class="selection-toolbar-sep" />

    <!-- Section z-order -->
    <button class="btn" title="Premier plan" @click="store.reorderSelection('front')">
      <PiIcon icon="z-front" />
    </button>
    <button class="btn" title="Avancer" @click="store.reorderSelection('forward')">
      <PiIcon icon="z-forward" />
    </button>
    <button class="btn" title="Reculer" @click="store.reorderSelection('backward')">
      <PiIcon icon="z-backward" />
    </button>
    <button class="btn" title="Arrière-plan" @click="store.reorderSelection('back')">
      <PiIcon icon="z-back" />
    </button>

    <span class="selection-toolbar-sep" />

    <!-- Section actions -->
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
