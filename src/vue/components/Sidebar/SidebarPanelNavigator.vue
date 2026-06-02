<script setup lang="ts">
import {computed, ref, onUnmounted} from 'vue'
import PiIcon from '../PiIcon.vue'
import {useNoteStore} from '../../../store/useNoteStore'
import {buildNavigatorRows} from '../../../core/navigator-rows'
import {moveItem} from '../../../core/z-order'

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

// ── Glisser-déposer pointer-based (réordonnancement z-order, premier niveau) ──
const draggingId = ref<string | null>(null)
const dropTargetId = ref<string | null>(null)
const dropBefore = ref(true)

/** Ids de premier niveau en ordre d'AFFICHAGE (haut = premier plan = inverse de _shapes). */
function topLevelDisplayIds(): string[] {
  return [...store.shapes].map(s => s.id).reverse()
}

function onDragHandleDown(id: string, event: PointerEvent) {
  event.stopPropagation()
  event.preventDefault()
  draggingId.value = id
  dropTargetId.value = id
  dropBefore.value = true
  window.addEventListener('pointermove', onDragMove)
  window.addEventListener('pointerup', onDragEnd)
}

function onDragMove(event: PointerEvent) {
  if (!draggingId.value) return
  const el = document.elementFromPoint(event.clientX, event.clientY)
  const rowEl = el?.closest('.h-row[data-nav-id]') as HTMLElement | null
  if (!rowEl || rowEl.dataset.navDepth !== '0') return
  const id = rowEl.dataset.navId!
  const rect = rowEl.getBoundingClientRect()
  dropTargetId.value = id
  dropBefore.value = event.clientY < rect.top + rect.height / 2
}

function onDragEnd() {
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', onDragEnd)
  const dragId = draggingId.value
  const targetId = dropTargetId.value
  draggingId.value = null
  dropTargetId.value = null
  if (!dragId || !targetId || dragId === targetId) return
  // moveItem travaille en ordre d'affichage ; on reconvertit en ordre de dessin (reverse) pour l'Engine.
  const displayOrder = moveItem(topLevelDisplayIds(), dragId, targetId, dropBefore.value)
  store.reorderTopLevel([...displayOrder].reverse())
}

onUnmounted(() => {
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', onDragEnd)
})

/** Classe d'indicateur de dépôt pour une ligne donnée. */
function dropClass(id: string): Record<string, boolean> {
  if (dropTargetId.value !== id || draggingId.value === null) return {}
  return {'nav-drop-before': dropBefore.value, 'nav-drop-after': !dropBefore.value}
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
      :class="[{ active: isActive(row), 'nav-child': row.depth === 1, 'nav-group': row.isGroup, dragging: draggingId === row.shape.id }, dropClass(row.shape.id)]"
      :data-nav-id="row.shape.id"
      :data-nav-depth="row.depth"
      @click="onRowClick(row, $event)"
      @dblclick="onRowDblClick(row)"
    >
      <!-- Poignée de glissement (réordonnancement z-order, premier niveau uniquement) -->
      <button
        v-if="row.depth === 0"
        class="btn-icon nav-grip"
        title="Glisser pour réordonner"
        @pointerdown="onDragHandleDown(row.shape.id, $event)"
        @click.stop
      >
        <PiIcon icon="grip" />
      </button>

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
