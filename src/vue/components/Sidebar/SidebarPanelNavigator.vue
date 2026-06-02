<script setup lang="ts">
import {computed, ref} from 'vue'
import PiIcon from '../PiIcon.vue'
import {useNoteStore} from '../../../store/useNoteStore'
import {buildNavigatorRows} from '../../../core/navigator-rows'

const store = useNoteStore()

const TOOL_LABEL: Record<string, string> = {
  pen: 'Stylo', highlighter: 'Surligneur', eraser: 'Gomme', select: 'Sélection',
  line: 'Droite', segment: 'Segment', vector: 'Vecteur', circle: 'Cercle',
  rectangle: 'Rectangle', polygon: 'Polygone', arc: 'Arc', move: 'Dépl.', text: 'Texte',
  graph: 'Graphe',
}

/** Ids des groupes dépliés (état local du panneau). */
const expanded = ref<Set<string>>(new Set())

const rows = computed(() => buildNavigatorRows(store.shapes, expanded.value))

function labelFor(row: { isGroup: boolean; shape: { tool: string }; childCount: number }): string {
  if (row.isGroup) return `Groupe (${row.childCount})`
  return TOOL_LABEL[row.shape.tool] ?? row.shape.tool
}

/** Cible de sélection : la shape elle-même (premier niveau) ou le groupe parent (enfant). */
function selectionTarget(row: { depth: number; shape: { id: string }; parentId: string | null }): string {
  return row.depth === 0 ? row.shape.id : (row.parentId as string)
}

function isActive(row: { depth: number; shape: { id: string }; parentId: string | null }): boolean {
  return store.selectedIds.includes(selectionTarget(row))
}

/** Timer pour distinguer simple/double clic sur un groupe (le double-clic déplie sans sélectionner). */
let clickTimer: ReturnType<typeof setTimeout> | null = null

function onRowClick(row: { depth: number; isGroup: boolean; shape: { id: string }; parentId: string | null }, event: MouseEvent) {
  const id = selectionTarget(row)
  if (event.shiftKey) {
    store.toggleInSelection(id)
    return
  }
  if (row.isGroup) {
    // Diffère la sélection : un double-clic l'annulera au profit du pli/dépli.
    if (clickTimer) clearTimeout(clickTimer)
    clickTimer = setTimeout(() => {
      clickTimer = null
      store.highlightShape(id)
    }, 220)
    return
  }
  store.highlightShape(id)
}

function onRowDblClick(row: { isGroup: boolean; shape: { id: string } }) {
  if (!row.isGroup) return
  if (clickTimer) {           // annule la sélection en attente
    clearTimeout(clickTimer)
    clickTimer = null
  }
  toggleExpand(row.shape.id)
}

function toggleExpand(id: string) {
  const next = new Set(expanded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expanded.value = next
}
</script>

<template>
  <div class="history-body">
    <div
      v-if="rows.length === 0"
      class="msg-empty"
    >
      Aucune forme
    </div>
    <div
      v-for="row in rows"
      :key="row.shape.id"
      class="h-row nav-row"
      :class="{ active: isActive(row), 'nav-child': row.depth === 1, 'nav-group': row.isGroup }"
      @click="onRowClick(row, $event)"
      @dblclick="onRowDblClick(row)"
    >
      <span
        v-if="row.shape.color && !row.isGroup"
        class="h-color"
        :style="{ background: row.shape.color }"
      />
      <PiIcon
        v-else-if="row.isGroup"
        icon="group"
        class="nav-group-icon"
      />

      <span
        class="h-label"
        :class="{ hidden: row.shape.hidden }"
      >
        {{ labelFor(row) }}
      </span>

      <!-- Chevron d'expansion, placé après le titre (groupes uniquement) -->
      <button
        v-if="row.isGroup"
        class="btn-icon nav-toggle"
        :title="expanded.has(row.shape.id) ? 'Replier' : 'Déplier'"
        @click.stop="toggleExpand(row.shape.id)"
      >
        <PiIcon :icon="expanded.has(row.shape.id) ? 'chevron-down' : 'chevron-right'" />
      </button>

      <!-- Actions : premier niveau uniquement (enfants en lecture seule) -->
      <template v-if="row.depth === 0">
        <button
          class="btn-icon"
          :title="row.shape.hidden ? 'Afficher' : 'Cacher'"
          @click.stop="store.toggleShapeVisibility(row.shape.id)"
        >
          <PiIcon :icon="row.shape.hidden ? 'eye-slash' : 'eye'" />
        </button>
        <button
          class="btn-icon del"
          title="Supprimer"
          @click.stop="store.destroyShape(row.shape.id)"
        >
          <PiIcon icon="trash-can" />
        </button>
      </template>
    </div>
  </div>
</template>
