<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useNoteStore} from '../../store/useNoteStore'
import PiIcon from './PiIcon.vue'
import Popover from './Popover.vue'
import ColorPalette from './ColorPalette.vue'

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

// Bouton transform : tap = cycle le pivot (corner ⇄ center). Le type scale/rotate
// (rotation déférée) n'a pas de contrôle pour l'instant.
const pivotIcon = computed(() => store.selectionPivotMode === 'corner' ? 'pivot-corner' : 'pivot-center')
const pivotTitle = computed(() =>
  store.selectionPivotMode === 'corner'
    ? 'Transformer : pivot coin opposé (toucher pour centrer)'
    : 'Transformer : pivot centre (toucher pour coin opposé)'
)

// Bouton mode : tap = bascule resize ⇄ rotation.
const modeIcon = computed(() => store.selectionTransformMode === 'rotate' ? 'rotate-right' : 'expand')
const modeTitle = computed(() =>
  store.selectionTransformMode === 'rotate'
    ? 'Mode rotation (toucher pour redimensionner)'
    : 'Mode redimensionner (toucher pour tourner)'
)

// Menu (bottom-sheet) : actions secondaires, extensible.
const menuOpen = ref(false)
const paletteOpen = ref(false)

/** Ouvre la palette de couleur de la sélection (ferme le menu). */
function openPalette() {
  menuOpen.value = false
  paletteOpen.value = true
}

/** Exécute une action de menu puis ferme le menu. */
function run(fn: () => void) {
  fn()
  menuOpen.value = false
}
</script>

<template>
  <div
    v-if="visible"
    class="selection-toolbar"
    :style="style"
  >
    <!-- Mode : tap = bascule resize ⇄ rotation -->
    <button
      class="btn"
      :class="{ 'btn-active': store.selectionTransformMode === 'rotate' }"
      :title="modeTitle"
      @click="store.toggleSelectionTransformMode()"
    >
      <PiIcon :icon="modeIcon" />
    </button>
    <!-- Pivot : tap = cycle coin ⇄ centre (partagé resize/rotation) -->
    <button
      class="btn"
      :title="pivotTitle"
      @click="store.toggleSelectionPivotMode()"
    >
      <PiIcon :icon="pivotIcon" />
    </button>
    <!-- Dupliquer -->
    <button
      class="btn"
      title="Dupliquer la sélection"
      @click="store.duplicateSelection()"
    >
      <PiIcon icon="clone" />
    </button>
    <!-- Supprimer -->
    <button
      class="btn"
      title="Supprimer la sélection"
      @click="store.deleteSelection()"
    >
      <PiIcon icon="trash-can" />
    </button>
    <!-- Menu (actions secondaires, extensible) -->
    <button
      class="btn"
      title="Plus d'actions"
      @click="menuOpen = true"
    >
      <PiIcon icon="ellipsis" />
    </button>

    <Popover
      v-model="menuOpen"
      title="Actions"
    >
      <!-- Z-order -->
      <button class="pn-menu-item" @click="run(() => store.reorderSelection('front'))">
        <PiIcon icon="z-front" /><span>Premier plan</span>
      </button>
      <button class="pn-menu-item" @click="run(() => store.reorderSelection('forward'))">
        <PiIcon icon="z-forward" /><span>Avancer</span>
      </button>
      <button class="pn-menu-item" @click="run(() => store.reorderSelection('backward'))">
        <PiIcon icon="z-backward" /><span>Reculer</span>
      </button>
      <button class="pn-menu-item" @click="run(() => store.reorderSelection('back'))">
        <PiIcon icon="z-back" /><span>Arrière-plan</span>
      </button>

      <!-- Grouper / Dégrouper (contextuels) -->
      <button
        v-if="store.selectedIds.length >= 2"
        class="pn-menu-item"
        @click="run(() => store.groupSelection())"
      >
        <PiIcon icon="group" /><span>Grouper</span>
      </button>
      <button
        v-if="store.selectionHasGroup"
        class="pn-menu-item"
        @click="run(() => store.ungroupSelection())"
      >
        <PiIcon icon="ungroup" /><span>Dégrouper</span>
      </button>

      <!-- Couleur de la sélection : palette complète (recolore via store.setColor) -->
      <button
        class="pn-menu-item"
        @click="openPalette()"
      >
        <PiIcon icon="palette" /><span>Couleur de la sélection</span>
      </button>
    </Popover>

    <Popover
      v-model="paletteOpen"
      title="Couleur de la sélection"
    >
      <ColorPalette @picked="paletteOpen = false" />
    </Popover>
  </div>
</template>
