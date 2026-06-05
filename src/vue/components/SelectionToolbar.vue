<script lang="ts" setup>
import {computed, ref} from 'vue'
import {useNoteStore} from '../../store/useNoteStore'
import {Group} from '../../shapes/Group'
import PiIcon from './PiIcon.vue'
import Popover from './Popover.vue'
import SelectionProperties from './SelectionProperties.vue'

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

// Bouton transform : tap = cycle le pivot (corner ⇄ center).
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

// Bouton groupe intelligent (option a) : Grouper dès ≥2, Dégrouper si exactement un groupe.
const groupAction = computed<'group' | 'ungroup' | null>(() => {
  const n = store.selectedIds.length
  if (n === 1 && store.selectionHasGroup) return 'ungroup'
  if (n >= 2) return 'group'
  return null
})
function runGroup() {
  if (groupAction.value === 'group') store.groupSelection()
  else if (groupAction.value === 'ungroup') store.ungroupSelection()
}

// En-tête du popover : libellé du type / nombre.
function shapeTypeLabel(): string {
  const ids = store.selectedIds
  if (ids.length !== 1) return `${ids.length} objets`
  const s = store.shapes.find(sh => sh.id === ids[0])
  if (!s) return '1 objet'
  if (s instanceof Group) return 'Groupe'
  const map: Record<string, string> = {
    pen: 'Tracé', highlighter: 'Tracé', line: 'Ligne', segment: 'Segment',
    vector: 'Vecteur', circle: 'Cercle', rectangle: 'Rectangle',
    polygon: 'Polygone', arc: 'Arc', text: 'Texte', graph: 'Graphique',
  }
  return map[s.tool] ?? 'Objet'
}
const headerLabel = computed(() => shapeTypeLabel())

// Popover.
const menuOpen = ref(false)
function deleteAndClose() {
  store.deleteSelection()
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
    <button class="btn" :class="{ 'btn-active': store.selectionTransformMode === 'rotate' }" :title="modeTitle" @click="store.toggleSelectionTransformMode()">
      <PiIcon :icon="modeIcon" />
    </button>
    <!-- Pivot : tap = cycle coin ⇄ centre -->
    <button class="btn" :title="pivotTitle" @click="store.toggleSelectionPivotMode()">
      <PiIcon :icon="pivotIcon" />
    </button>
    <!-- Grouper / Dégrouper (intelligent, contextuel) -->
    <button
      v-if="groupAction"
      class="btn"
      :title="groupAction === 'group' ? 'Grouper la sélection' : 'Dégrouper'"
      @click="runGroup()"
    >
      <PiIcon :icon="groupAction === 'group' ? 'group' : 'ungroup'" />
    </button>
    <!-- Dupliquer -->
    <button class="btn" title="Dupliquer la sélection" @click="store.duplicateSelection()">
      <PiIcon icon="clone" />
    </button>
    <!-- Supprimer -->
    <button class="btn" title="Supprimer la sélection" @click="store.deleteSelection()">
      <PiIcon icon="trash-can" />
    </button>
    <!-- Menu -->
    <button class="btn" title="Plus d'actions" @click="menuOpen = true">
      <PiIcon icon="ellipsis" />
    </button>

    <Popover v-model="menuOpen">
      <!-- En-tête : type / nombre + œil + dupliquer + supprimer -->
      <div class="pn-sel-header">
        <span class="pn-sel-title">{{ headerLabel }}</span>
        <div class="pn-sel-header-actions">
          <button
            class="btn-icon"
            :title="store.selectionAllHidden ? 'Afficher' : 'Masquer'"
            @click="store.setSelectionVisibility(!store.selectionAllHidden)"
          >
            <PiIcon :icon="store.selectionAllHidden ? 'eye-slash' : 'eye'" />
          </button>
          <button class="btn-icon" title="Dupliquer" @click="store.duplicateSelection()">
            <PiIcon icon="clone" />
          </button>
          <button class="btn-icon del" title="Supprimer" @click="deleteAndClose()">
            <PiIcon icon="trash-can" />
          </button>
        </div>
      </div>

      <!-- Arrangement : z-order sur une ligne -->
      <div class="pn-sel-arrange">
        <span class="ts-label">Arrangement</span>
        <div class="pn-sel-arrange-row">
          <button class="btn-icon" title="Premier plan" @click="store.reorderSelection('front')"><PiIcon icon="z-front" /></button>
          <button class="btn-icon" title="Avancer" @click="store.reorderSelection('forward')"><PiIcon icon="z-forward" /></button>
          <button class="btn-icon" title="Reculer" @click="store.reorderSelection('backward')"><PiIcon icon="z-backward" /></button>
          <button class="btn-icon" title="Arrière-plan" @click="store.reorderSelection('back')"><PiIcon icon="z-back" /></button>
        </div>
      </div>

      <div class="pn-sel-sep" />

      <!-- Bloc propriétés contextuel -->
      <SelectionProperties />
    </Popover>
  </div>
</template>
