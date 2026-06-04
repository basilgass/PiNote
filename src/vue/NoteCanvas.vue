<script lang="ts" setup>
import type {Component} from 'vue'
import {computed, onMounted, onUnmounted, ref, shallowRef, watch} from 'vue'
import {createPinia, getActivePinia, setActivePinia} from 'pinia'
import {Engine} from '@core/Engine'
import type {BackgroundState, ToolConfig, ToolType} from '../types'
import NoteTools from '@pi-vue/NoteTools.vue'
import NoteSidebar from '@pi-vue/components/Sidebar/NoteSidebar.vue'
import ToolHint from '@pi-vue/components/ToolHint.vue'
import PointerStatus from '@pi-vue/components/PointerStatus.vue'
import SelectionToolbar from '@pi-vue/components/SelectionToolbar.vue'
import TextEditDialog from '@pi-vue/components/Widget/TextEditDialog.vue'
import GraphEditDialog from '@pi-vue/components/Widget/GraphEditDialog.vue'
import {useCanvasTransform} from '../composables/useCanvasTransform'
import {useNoteStore} from '../store/useNoteStore'
import PiIcon from '@pi-vue/components/PiIcon.vue'
import {AbstractWidgetShape} from '../shapes/AbstractWidgetShape'
import {getConfig} from '../config/PiNoteConfig'

// ── Initialisation Pinia (library-safe) ─────────────────────────────────────
if (!getActivePinia()) setActivePinia(createPinia())
const store = useNoteStore()

// ── Props & emits ────────────────────────────────────────────────────────────

const emit = defineEmits<{
  'tool-change': [tool: ToolConfig]
}>()

const props = withDefaults(defineProps<{
  background?: BackgroundState
  snapGridSize?: number
  snapGridEnabled?: boolean
}>(), {
  background: (): BackgroundState => ({
    mode: 'none',
    grid: {size: 80, color: '#777777', lineWidth: 1},
    ruled: {spacing: 40, color: '#777777', lineWidth: 1},
  }),
  snapGridSize: 80,
  snapGridEnabled: false,
})

// ── Canvas & transform ───────────────────────────────────────────────────────

const canvasEl = ref<HTMLDivElement | null>(null)
const {transform, zoomIn, zoomOut, zoomTo, resetView, fitView, fitBounds} = useCanvasTransform(canvasEl, {
  panButton: 2,
  onTransformChange: () => {
    store.viewScale = transform.scale
    store.viewX = transform.x
    store.viewY = transform.y
    store.engine?.setViewTransform(transform.x, transform.y, transform.scale)
    store.engine?.draw()
  },
  canPan: () => store.tool.tool === 'move',
})

// ── État de dessin (local — ne concerne pas l'UI des panels) ─────────────────

const engine = shallowRef<Engine | undefined>(undefined)

// Déplacement (curseur précédent pour le déplacement du lot)
let movePrevPos = {x: 0, y: 0}

// Marquee (rectangle de sélection — outil select, glisser sur le vide)
let isMarqueeing = false
let marqueeStart = {x: 0, y: 0}
let marqueeAdditive = false

// Déplacement du lot (outil select, glisser dans la bbox de la sélection)
let isMovingSelection = false
let selectionMoveStart = {x: 0, y: 0}
let selectionPressedId: string | null = null

// Redimensionnement du lot (outil select, glisser une poignée de coin)
let isResizingSelection = false

// Rotation du lot (outil select, mode rotation, glisser une poignée de coin)
let isRotatingSelection = false

// Pan manuel (outil 'move')
let isPanning = false
let panStart = {x: 0, y: 0}

// Gomme destructive (hors FSM de dessin)
let isErasing = false

// ── Long-press tactile sur le 1er point ─────────────────────────────────────
const HOLD_DELAY_MS = 500          // durée de remplissage de l'anneau
const HOLD_VISUAL_DELAY_MS = 200   // délai avant d'afficher l'anneau (évite le flash sur tap court)
const HOLD_TOTAL_MS = HOLD_VISUAL_DELAY_MS + HOLD_DELAY_MS  // 700ms total avant 'adjusting'
const HOLD_TOLERANCE_PX = 6
const HOLD_EXCLUDED_TOOLS = new Set<ToolType>([
  'pen', 'highlighter', 'eraser', 'move', 'select', 'text',
])

type HoldPhase = 'idle' | 'pending' | 'adjusting'
let holdPhase: HoldPhase = 'idle'
let holdTimer: ReturnType<typeof setTimeout> | null = null
let holdVisualTimer: ReturnType<typeof setTimeout> | null = null
let holdStartClient = { x: 0, y: 0 }
let holdStartCanvas = { x: 0, y: 0 }

function isHoldEligible(tool: ToolType): boolean {
  return !HOLD_EXCLUDED_TOOLS.has(tool)
}

function cancelHold() {
  if (holdTimer !== null) {
    clearTimeout(holdTimer)
    holdTimer = null
  }
  if (holdVisualTimer !== null) {
    clearTimeout(holdVisualTimer)
    holdVisualTimer = null
  }
  holdPhase = 'idle'
  engine.value?.clearHoldIndicator()
}

/** DEV ONLY — pointerIds dont le pointerdown a été marqué "paume forcée" via Shift+souris */
const _forcedPalmIds = new Set<number>()

// HUD de debug pointer (gated par getConfig().debug.pointerHud — voir pinote.md §18).
// Sert à diagnostiquer les interactions tactiles sur device sans devtools.
const debugEnabled = getConfig().debug.pointerHud
const debugLog = ref<string[]>([])
const debugVisible = ref(true)
function dbg(msg: string) {
  if (!debugEnabled) return
  const t = new Date().toLocaleTimeString('fr-FR', { hour12: false }) + '.' + String(Date.now() % 1000).padStart(3, '0')
  debugLog.value = [...debugLog.value.slice(-9), `${t} ${msg}`]
}

/**
 * Si la détection de paume est active et que ce pointer est classé `palm` (par aire de contact)
 * ou marqué via _forcedPalmIds (signal matériel button=5 / Shift+souris dev),
 * substitue l'outil par `eraser` avec une largeur calibrée sur l'aire réelle de contact.
 * Sinon retourne l'outil/largeur sélectionnés dans le store.
 */
function resolveToolForPointer(pointerId: number): { tool: ToolType; width: number } {
  const tool = store.tool.tool
  const width = store.tool.width ?? 2
  if (!store.palmDetectionEnabled) return { tool, width }

  const info = store.pointerClassifier.snapshot().pointers.get(pointerId)
  const forced = _forcedPalmIds.has(pointerId)
  const isPalm = forced || info?.kind === 'palm'
  if (!isPalm) {
    dbg(`resolve pid=${pointerId} kind=${info?.kind ?? '?'} w×h=${info?.width}×${info?.height} → tool=${tool}`)
    return { tool, width }
  }

  const cfg = getConfig().pointerThresholds
  // Utilise l'aire réelle si dispo (info présente avec valeurs > 0), sinon 1000 px² (cas Shift+souris dev)
  const realArea = info ? info.width * info.height : 0
  const area = Math.max(1, realArea > 0 ? realArea : 1000)
  const equivDiameter = 2 * Math.sqrt(area / Math.PI)
  const raw = equivDiameter * cfg.palmEraserScale
  const clamped = Math.max(cfg.palmEraserMinWidth, Math.min(cfg.palmEraserMaxWidth, raw))
  dbg(`PALM pid=${pointerId} forced=${forced} kind=${info?.kind} w×h=${info?.width}×${info?.height} area=${area.toFixed(0)} → eraser w=${clamped.toFixed(1)}`)
  return { tool: 'eraser', width: clamped }
}

function startNewShape(pointerId: number) {
  if (!engine.value) return
  const resolved = resolveToolForPointer(pointerId)
  const opts = store.toolOptionsMemory[resolved.tool]
  engine.value.bezier = opts.bezier
  engine.value.beginDraw({
    layer: store.tool.layer,
    color: store.tool.color ?? 'black',
    width: resolved.width,
    tool: resolved.tool,
    createdAt: Date.now(),
    x: 0,
    y: 0,
    toolMode: store.tool.toolModes[resolved.tool],
    arrowStart: opts.arrowStart,
    arrowEnd: opts.arrowEnd,
    arrowStyle: opts.arrowStyle,
    lineStyle: opts.lineStyle,
    fill: opts.fill,
    fillOpacity: opts.fillOpacity,
    sector: opts.sector,
  })
}

// Widget dialog générique
const WIDGET_DIALOGS: Partial<Record<ToolType, Component>> = {
  text:  TextEditDialog,
  graph: GraphEditDialog,
}

const isWidgetEditing = ref(false)
const activeWidgetDialogComponent = shallowRef<Component | null>(null)
const _activeWidget = shallowRef<AbstractWidgetShape | null>(null)
const activeWidgetProps = computed(() => _activeWidget.value?.getDialogProps() ?? {})
let _activeWidgetIsNew = true

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Convertit les coordonnées client d'un PointerEvent en coordonnées canvas (avec transform) */
function toCanvasCoords(event: PointerEvent): { x: number; y: number } {
  if (!canvasEl.value) return {x: 0, y: 0}
  const rect = canvasEl.value.getBoundingClientRect()
  return {
    x: (event.clientX - rect.left - transform.x) / transform.scale,
    y: (event.clientY - rect.top - transform.y) / transform.scale,
  }
}

// ── Logique de dessin ────────────────────────────────────────────────────────

function onPointerDown(event: PointerEvent) {
  dbg(`DOWN pid=${event.pointerId} type=${event.pointerType} w×h=${event.width}×${event.height} prim=${event.isPrimary} btn=${event.button} shift=${event.shiftKey}`)
  if (store.toolSettingsOpen) store.toolSettingsOpen = false
  // DEV (uniquement quand le HUD de debug est actif) : Shift+souris simule une paume.
  if (debugEnabled && event.shiftKey && event.pointerType === 'mouse') {
    _forcedPalmIds.add(event.pointerId)
  }
  // Bouton 5 = "Pen Eraser" du spec Pointer Events (palm-detection matérielle des TV/tableaux interactifs).
  // On force la branche gomme via _forcedPalmIds — signal matériel plus fiable que la classification par aire.
  if (event.button === 5) {
    _forcedPalmIds.add(event.pointerId)
  }
  store.pointerClassifier.onPointerDown(event)
  if (!event.isPrimary) return
  if (event.button !== 0 && event.button !== 5) return
  if (!canvasEl.value || !engine.value) return
  if (isWidgetEditing.value) return

  if (store.tool.tool === 'move') {
    isPanning = true
    panStart = {x: event.clientX - transform.x, y: event.clientY - transform.y}
    return
  }

  const pos = toCanvasCoords(event)

  // Outil select : clic / Shift+clic / glisser-vide (marquee)
  if (store.tool.tool === 'select') {
    const id = engine.value.findShapeAt(pos.x, pos.y)
    if (event.shiftKey) {
      if (id) {
        store.toggleInSelection(id)        // Shift+clic objet : ajoute/retire
      } else {
        isMarqueeing = true                // Shift+glisser vide : marquee additif
        marqueeStart = pos
        marqueeAdditive = true
        store.selectionInteracting = true
      }
      return
    }
    // Poignée de coin → transformation (resize ou rotation selon le mode), prioritaire sur le déplacement.
    if (store.selectedIds.length > 0) {
      const handle = engine.value.hitSelectionHandle(pos.x, pos.y)
      if (handle) {
        store.selectionInteracting = true
        if (store.selectionTransformMode === 'rotate') {
          isRotatingSelection = true
          engine.value.beginSelectionRotate(handle, store.selectionPivotMode)
        } else {
          isResizingSelection = true
          engine.value.beginSelectionScale(handle, store.selectionPivotMode)
        }
        return
      }
    }
    // Glisser à l'intérieur de la bbox de la sélection (taille ≥ 1) → déplacer tout le lot.
    if (store.selectedIds.length > 0 && engine.value.isOverSelection(pos.x, pos.y)) {
      isMovingSelection = true
      selectionMoveStart = pos
      movePrevPos = pos
      selectionPressedId = id              // pour réduire à un objet si clic sans glissé
      store.selectionInteracting = true
      engine.value.beginSelectionMove()    // ouvre la session d'undo de déplacement
      return
    }
    if (id) {
      store.highlightShape(id)             // sélection unique (remplace)
      return
    }
    // Clic/glisser sur le vide : amorce un marquee (la désélection se fait au pointerup si pas de glissé)
    isMarqueeing = true
    marqueeStart = pos
    marqueeAdditive = false
    store.selectionInteracting = true
    return
  }

  // Gomme destructive : démarre une session, efface au point initial
  const resolvedForErase = resolveToolForPointer(event.pointerId)
  if (resolvedForErase.tool === 'eraser') {
    isErasing = true
    engine.value.beginErase(store.tool.layer)
    engine.value.eraseAt(pos.x, pos.y, resolvedForErase.width / 2)
    return
  }

  // Premier pointerdown d'un dessin : long-press tactile sur le 1er point.
  // Important : on teste l'éligibilité sur l'outil RÉSOLU (override paume → eraser pris en compte)
  // pour qu'une paume bypass directement le long-press et crée son trait gomme immédiatement.
  const resolvedToolForHold = resolveToolForPointer(event.pointerId).tool
  if (!engine.value.currentShape && isHoldEligible(resolvedToolForHold)) {
    holdPhase = 'pending'
    holdStartClient = { x: event.clientX, y: event.clientY }
    holdStartCanvas = pos
    // L'indicateur visuel n'apparaît qu'après HOLD_VISUAL_DELAY_MS sans bouger,
    // pour éviter le flash sur tap court. Sa durée d'animation est réduite pour
    // qu'il atteigne 100% au même instant que la transition vers 'adjusting'.
    holdVisualTimer = setTimeout(() => {
      holdVisualTimer = null
      if (holdPhase !== 'pending') return
      engine.value!.startHoldIndicator(holdStartCanvas.x, holdStartCanvas.y, HOLD_DELAY_MS)
    }, HOLD_VISUAL_DELAY_MS)
    holdTimer = setTimeout(() => {
      holdTimer = null
      if (holdPhase !== 'pending') return
      holdPhase = 'adjusting'
      engine.value!.completeHoldIndicator()
      engine.value!.hoverSnap(holdStartCanvas.x, holdStartCanvas.y, store.tool.tool)
    }, HOLD_TOTAL_MS)
    return
  }

  // Premier pointerdown d'un dessin (outils exclus du long-press) : crée la shape
  if (!engine.value.currentShape) {
    startNewShape(event.pointerId)
  }

  const result = engine.value.pointerDown(pos.x, pos.y)
  if (result === 'closed' || result === 'finished') {
    store.syncFromEngine()
  } else if (result === 'dialog') {
    openWidgetDialog()
  }
}

function openWidgetDialog() {
  if (!engine.value) return
  const shape = engine.value.currentShape
  if (!(shape instanceof AbstractWidgetShape)) return
  const dialogComp = WIDGET_DIALOGS[shape.tool]
  if (!dialogComp) {
    engine.value.cancelDraw()
    return
  }
  _activeWidget.value = shape
  _activeWidgetIsNew = true
  activeWidgetDialogComponent.value = dialogComp
  isWidgetEditing.value = true
}

function onPointerMove(event: PointerEvent) {
  store.pointerClassifier.onPointerMove(event)
  if (!event.isPrimary) return

  if (isPanning) {
    transform.x = event.clientX - panStart.x
    transform.y = event.clientY - panStart.y
    engine.value?.setViewTransform(transform.x, transform.y, transform.scale)
    engine.value?.draw()
    return
  }

  if (isErasing) {
    const pos = toCanvasCoords(event)
    const resolved = resolveToolForPointer(event.pointerId)
    engine.value?.eraseAt(pos.x, pos.y, resolved.width / 2)
    return
  }

  if (isResizingSelection) {
    const pos = toCanvasCoords(event)
    engine.value?.updateSelectionScale(pos.x, pos.y)
    return
  }

  if (isRotatingSelection) {
    const pos = toCanvasCoords(event)
    engine.value?.updateSelectionRotate(pos.x, pos.y)
    return
  }

  if (isMovingSelection) {
    const pos = toCanvasCoords(event)
    engine.value?.translateSelection(pos.x - movePrevPos.x, pos.y - movePrevPos.y)
    movePrevPos = pos
    return
  }

  if (isMarqueeing) {
    const pos = toCanvasCoords(event)
    engine.value?.drawMarquee({
      minX: Math.min(marqueeStart.x, pos.x),
      minY: Math.min(marqueeStart.y, pos.y),
      maxX: Math.max(marqueeStart.x, pos.x),
      maxY: Math.max(marqueeStart.y, pos.y),
    }, marqueeAdditive)
    return
  }

  // Long-press : phase 'pending' (timer en cours)
  if (holdPhase === 'pending') {
    const dx = event.clientX - holdStartClient.x
    const dy = event.clientY - holdStartClient.y
    if (dx * dx + dy * dy > HOLD_TOLERANCE_PX * HOLD_TOLERANCE_PX) {
      // L'utilisateur a directement entamé un drag : annule le long-press,
      // démarre la shape au point initial et tombe dans le flux pointerMove normal.
      cancelHold()
      startNewShape(event.pointerId)
      engine.value!.pointerDown(holdStartCanvas.x, holdStartCanvas.y)
      // Tombe dans le pointerMove normal ci-dessous
    } else {
      return
    }
  }

  // Long-press : phase 'adjusting' (drag pour chercher un snap)
  if (holdPhase === 'adjusting') {
    const pos = toCanvasCoords(event)
    engine.value!.updateHoldIndicator(pos.x, pos.y)
    engine.value!.hoverSnap(pos.x, pos.y, store.tool.tool)
    return
  }

  const pos = toCanvasCoords(event)

  // Curseur selon la proximité des handles, premier/dernier point, ou outil select
  if (canvasEl.value) {
    const handle = store.tool.tool === 'select' && store.selectedIds.length
      ? engine.value?.hitSelectionHandle(pos.x, pos.y)
      : null
    if (engine.value?.currentShape && engine.value.isOverFirstPoint(pos.x, pos.y)) {
      canvasEl.value.style.cursor = 'pointer'
    } else if (engine.value?.currentShape && engine.value.isOverLastPoint(pos.x, pos.y)) {
      canvasEl.value.style.cursor = 'pointer'
    } else if (handle) {
      // En mode rotation : curseur de préhension. Sinon tl/br = diagonale ↘, tr/bl = diagonale ↙.
      canvasEl.value.style.cursor = store.selectionTransformMode === 'rotate'
        ? 'grab'
        : ((handle === 'tl' || handle === 'br') ? 'nwse-resize' : 'nesw-resize')
    } else if (store.tool.tool === 'select' && store.selectedIds.length && engine.value?.isOverSelection(pos.x, pos.y)) {
      canvasEl.value.style.cursor = 'move'
    } else if (store.tool.tool === 'select') {
      canvasEl.value.style.cursor = engine.value?.findShapeAt(pos.x, pos.y) ? 'pointer' : ''
    } else {
      canvasEl.value.style.cursor = ''
    }
  }

  if (engine.value?.currentShape) {
    engine.value.pointerMove(pos.x, pos.y)
    return
  }

  engine.value?.hoverSnap(pos.x, pos.y, store.tool.tool)
}

function onPointerUp(event: PointerEvent) {
  store.pointerClassifier.onPointerUp(event)
  _forcedPalmIds.delete(event.pointerId)
  if (!event.isPrimary) return

  if (isPanning) {
    isPanning = false
    return
  }

  if (isResizingSelection) {
    isResizingSelection = false
    engine.value?.endSelectionScale()   // pousse l'entrée d'undo si le facteur a changé
    store.refreshSelectionBounds()       // la bbox a changé : recale la barre flottante
    store.selectionInteracting = false
    store.syncFromEngine()
    return
  }

  if (isRotatingSelection) {
    isRotatingSelection = false
    engine.value?.endSelectionRotate()   // pousse l'entrée d'undo si l'angle a changé
    store.refreshSelectionBounds()        // la bbox a changé : recale la barre flottante
    store.selectionInteracting = false
    store.syncFromEngine()
    return
  }

  if (isMovingSelection) {
    isMovingSelection = false
    const pos = toCanvasCoords(event)
    const movedPx = Math.hypot(pos.x - selectionMoveStart.x, pos.y - selectionMoveStart.y) * transform.scale
    engine.value?.endSelectionMove()   // pousse l'entrée d'undo si déplacement réel (no-op sinon)
    if (movedPx <= 4 && selectionPressedId) {
      // Clic sans glissé sur un objet du lot → réduit la sélection à cet objet.
      store.highlightShape(selectionPressedId)
    } else if (movedPx > 4) {
      store.refreshSelectionBounds()   // la bbox a bougé : recale la barre flottante
    }
    selectionPressedId = null
    store.selectionInteracting = false
    store.syncFromEngine()
    return
  }

  if (isMarqueeing) {
    isMarqueeing = false
    const pos = toCanvasCoords(event)
    const dx = pos.x - marqueeStart.x
    const dy = pos.y - marqueeStart.y
    const movedPx = Math.hypot(dx, dy) * transform.scale
    if (movedPx > 4) {
      engine.value?.selectInRect({
        minX: Math.min(marqueeStart.x, pos.x),
        minY: Math.min(marqueeStart.y, pos.y),
        maxX: Math.max(marqueeStart.x, pos.x),
        maxY: Math.max(marqueeStart.y, pos.y),
      }, marqueeAdditive)
      store.syncSelectionFromEngine()
    } else if (!marqueeAdditive) {
      store.clearSelection()               // clic simple sur le vide : désélectionne
    } else {
      engine.value?.drawMarquee(null)      // Shift+clic vide sans glissé : efface le marquee
    }
    store.selectionInteracting = false
    return
  }

  if (isErasing) {
    isErasing = false
    engine.value?.endErase()
    store.syncFromEngine()
    return
  }

  // Long-press : tap court (relâché avant 500ms sans bouger)
  if (holdPhase === 'pending') {
    cancelHold()
    const pos = toCanvasCoords(event)
    startNewShape(event.pointerId)
    engine.value!.pointerDown(pos.x, pos.y)
    const status = engine.value!.pointerUp(pos.x, pos.y)
    if (status === 'finished') store.syncFromEngine()
    else if (status === 'dialog') openWidgetDialog()
    return
  }

  // Long-press : commit du 1er point à la position snappée (ou brute)
  if (holdPhase === 'adjusting') {
    const pos = toCanvasCoords(event)
    const snapped = engine.value!.resolveSnap(pos.x, pos.y, store.tool.tool) ?? pos
    cancelHold()
    startNewShape(event.pointerId)
    engine.value!.pointerDown(snapped.x, snapped.y)
    const status = engine.value!.pointerUp(snapped.x, snapped.y)
    if (status === 'finished') store.syncFromEngine()
    else if (status === 'dialog') openWidgetDialog()
    return
  }

  if (!engine.value?.currentShape) {
    engine.value?.clearHoverSnap()
    return
  }

  const pos = toCanvasCoords(event)
  const status = engine.value.pointerUp(pos.x, pos.y)
  if (status === 'finished') {
    store.syncFromEngine()
  } else if (status === 'dialog') {
    openWidgetDialog()
  }
  // 'continue' : la FSM attend d'autres clics (polygone, multi-points)
}

function commitWidget(config: unknown) {
  if (!_activeWidget.value || !engine.value) return
  _activeWidget.value.applyConfig(config)
  if (_activeWidgetIsNew) {
    engine.value.finalizeWidget()
    store.syncFromEngine()
  } else {
    engine.value.draw()
    try { engine.value.saveLocal() } catch { /* ignore */ }
  }
  _activeWidget.value = null
  activeWidgetDialogComponent.value = null
  isWidgetEditing.value = false
}

function cancelWidget() {
  if (!engine.value) return
  if (_activeWidgetIsNew) engine.value.cancelDraw()
  _activeWidget.value = null
  activeWidgetDialogComponent.value = null
  isWidgetEditing.value = false
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (holdPhase !== 'idle') cancelHold()
    if (engine.value?.currentShape) engine.value.cancelDraw()
    if (isErasing) {
      isErasing = false
      engine.value?.endErase()
      store.syncFromEngine()
    }
  }
}

function onDblClick(event: MouseEvent) {
  if (!engine.value || isWidgetEditing.value) return
  const rect = canvasEl.value!.getBoundingClientRect()
  const x = (event.clientX - rect.left - transform.x) / transform.scale
  const y = (event.clientY - rect.top  - transform.y) / transform.scale
  const id = engine.value.findShapeAt(x, y)
  if (!id) return
  const shape = engine.value.getShapeById(id)
  if (!(shape instanceof AbstractWidgetShape)) return
  const dialogComp = WIDGET_DIALOGS[shape.tool]
  if (!dialogComp) return
  _activeWidget.value = shape
  _activeWidgetIsNew = false
  activeWidgetDialogComponent.value = dialogComp
  isWidgetEditing.value = true
}

// ── Watchers ─────────────────────────────────────────────────────────────────

// Annule un dessin en cours si l'utilisateur change de mode
watch(() => store.tool.toolModes, () => {
  if (engine.value?.currentShape) engine.value.cancelDraw()
}, { deep: true })

watch(() => store.tool.tool, (newTool) => {
  if (holdPhase !== 'idle') cancelHold()
  if (engine.value?.currentShape) engine.value.cancelDraw()
  if (isErasing) {
    isErasing = false
    engine.value?.endErase()
    store.syncFromEngine()
  }
  store.selectionInteracting = false
  if (newTool !== 'select' && store.selectedIds.length) {
    store.clearSelection()
  }
})

// Remonte le changement d'outil au parent (prop publique de la lib)
watch(() => ({...store.tool}), (val) => {
  emit('tool-change', val)
}, {deep: true})

// Synchronise les props externes vers le store
watch(() => props.background, (bg) => {
  store.setBackground(bg)
  engine.value?.setBackground(bg)
}, {deep: true})

watch(() => props.snapGridSize, (size) => {
  store.snapGrid.size = size
  if (engine.value) engine.value.snapGridSize = size
})

watch(() => props.snapGridEnabled, (enabled) => {
  store.snapGrid.enabled = enabled
  if (engine.value) engine.value.snapGridEnabled = enabled
})

// ── Lifecycle ────────────────────────────────────────────────────────────────

onMounted(() => {
  if (!canvasEl.value) return

  // Annule tout dessin en cours si un 2e doigt arrive (pinch → zoom)
  canvasEl.value.addEventListener('touchstart', (e) => {
    if (e.touches.length >= 2) {
      if (holdPhase !== 'idle') cancelHold()
      if (engine.value?.currentShape) engine.value.cancelDraw()
      if (isErasing) {
        isErasing = false
        engine.value?.endErase()
        store.syncFromEngine()
      }
    }
  }, {passive: true})

  window.addEventListener('keydown', onKeyDown)

  // Initialise l'engine avec les props
  engine.value = new Engine(canvasEl.value, props.background)
  engine.value.snapGridEnabled = props.snapGridEnabled
  engine.value.snapGridSize = props.snapGridSize

  // Donne l'engine au store, puis initialise la session multi-page
  store.engine = engine.value
  store.initSession()

  store.title = engine.value.title
  store.backgroundState = engine.value.backgroundState
  store.snapGrid.enabled = props.snapGridEnabled
  store.snapGrid.size = props.snapGridSize
  store.layers = engine.value.layers.map(l => l.name as import('../types').LayerName)
  store.syncFromEngine()

  // Enregistre les fonctions de zoom dans le store
  store.registerZoom({
    zoomIn,
    zoomOut,
    zoomTo,
    resetView,
    fitView: () => {
      const shapes = engine.value?.shapes ?? []
      const bitmap = engine.value?.referenceBitmap
      if (bitmap) {
        const pdfShape = { getBounds: () => ({ minX: 0, minY: 0, maxX: bitmap.width, maxY: bitmap.height }) }
        fitView([...shapes, pdfShape])
      } else {
        fitView(shapes)
      }
    },
    fitPage: () => {
      const bounds = engine.value?.getPageBounds()
      if (bounds) fitBounds(bounds)
    },
  })
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown)
  engine.value?.destroy()
})

// Expose Engine au parent si nécessaire
defineExpose({engine})
</script>

<template>
	<div class="note-canvas-wrapper">
		<!-- Zone de dessin -->
		<div
			ref="canvasEl"
			class="note-canvas"
			:class="{
				'cursor-grab': store.tool.tool === 'move' && !isPanning,
				'cursor-grabbing': store.tool.tool === 'move' && isPanning,
			}"
			@pointerdown.prevent="onPointerDown"
			@pointermove.prevent="onPointerMove"
			@pointerup.prevent="onPointerUp"
			@pointerleave.prevent="onPointerUp"
			@pointercancel="onPointerUp"
			@dblclick.prevent="onDblClick"
			@contextmenu.prevent
		/>

		<!-- Dialog widget (texte, graphe, etc.) -->
		<component
			:is="activeWidgetDialogComponent"
			v-if="isWidgetEditing && activeWidgetDialogComponent"
			:open="isWidgetEditing"
			v-bind="activeWidgetProps"
			@confirm="commitWidget"
			@cancel="cancelWidget"
		/>

		<!-- Barre flottante d'actions de la sélection -->
		<selection-toolbar />

		<!-- HUD de debug pointer events. Activer via setConfig({debug:{pointerHud:true}}) ou la prop config. Voir pinote.md §18. -->
		<template v-if="debugEnabled">
			<div
				v-if="debugVisible"
				style="position:fixed;top:0;left:0;right:0;background:rgba(0,0,0,0.78);color:#0f0;font-family:monospace;font-size:11px;line-height:1.35;padding:6px 10px;z-index:9999;pointer-events:none;white-space:pre-wrap;max-height:50vh;overflow:hidden"
			>{{ debugLog.join('\n') || '(aucun event)' }}</div>
			<button
				style="position:fixed;top:4px;right:8px;z-index:10000;font-size:11px;padding:2px 6px;background:#222;color:#0f0;border:1px solid #0f0;border-radius:3px;font-family:monospace"
				@click="debugVisible = !debugVisible"
			>{{ debugVisible ? 'hide dbg' : 'show dbg' }}</button>
		</template>

		<!-- Indication contextuelle de l'outil actif -->
		<tool-hint />

		<!-- Indicateur de classification des pointers (debug + toggle paume) -->
		<pointer-status />

		<!-- Barre d'outils -->
		<note-tools />

		<!-- Tiroir latéral (menu ⋮) -->
		<div
			v-if="store.sidebarOpen"
			class="sidebar-backdrop"
			@click="store.sidebarOpen = false"
		/>
		<div
			class="sidebar-wrapper"
			:class="{ closed: !store.sidebarOpen }"
		>
			<note-sidebar />
		</div>
	</div>
</template>

