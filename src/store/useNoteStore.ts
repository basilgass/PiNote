import {defineStore} from 'pinia'
import {computed, reactive, ref, shallowRef, watch} from 'vue'
import type {Engine} from '@core/Engine'
import type {Adaptable, ShapePatch} from '../shapes/Adaptable'
import {commonProps, type EditableProps} from '@core/selection-props'
import {Group} from '../shapes/Group'
import type {Bounds} from '../shapes/GeometryTypes'
import type {BackgroundState, LayerName, PageFormat, ToolConfig, ToolMemory, ToolType} from '../types'
import {getConfig} from '../config/PiNoteConfig'
import {isShapeTool, isPenTool, isMainRowTool} from '@core/dock-tools'
import {pushRecentColor} from '@core/recent-colors'
import {defaultToolOptions, type ToolOptions} from '@core/tool-options'
import type {ZOrderOp} from '@core/z-order'
import {PointerClassifier, type PointerSnapshot} from '@core/PointerClassifier'
import {usePdfStore} from './usePdfStore'
import {clearPdfCache, clearPdfThumbnails} from '../services/PdfRenderer'
import {pdfStorageRemove} from '../services/PdfStorage'

export interface PageEntry {
  id: string
  name: string
  updatedAt: string
  pdfId?: string
  pdfPageIndex?: number
}

const INDEX_KEY = 'pi_note_index'
const CURRENT_KEY = 'pi_note_current'
const COUNTER_KEY = 'pi_note_page_counter'
const COLORS_KEY = 'pi_note_colors'
const DOCK_DENSITY_KEY = 'pi_note_dock_density'
const RECENT_MAX = 8

/** Charge les préférences couleur globales (hors page). Tolère un stockage absent/corrompu. */
function _loadColors(fallback: string): { current: string; recent: string[] } {
  try {
    const raw = localStorage.getItem(COLORS_KEY)
    if (raw) {
      const p = JSON.parse(raw)
      if (typeof p?.current === 'string') {
        const recent = Array.isArray(p?.recent) ? p.recent.filter((c: unknown) => typeof c === 'string') : []
        return {current: p.current, recent}
      }
    }
  } catch { /* prefs invalides → défaut */ }
  return {current: fallback, recent: []}
}

function _nextPageNum(): number {
  const n = parseInt(localStorage.getItem(COUNTER_KEY) ?? '0', 10) + 1
  localStorage.setItem(COUNTER_KEY, String(n))
  return n
}

// ─── Store principal de PiNote ────────────────────────────────────────────────
export const useNoteStore = defineStore('note', () => {

  // ── Références vers l'engine et le canvas (initialisées par NoteCanvas) ──

  /** Référence à l'Engine canvas — définie par NoteCanvas après onMounted */
  const engine = shallowRef<Engine | null>(null)

  /** Fonctions de zoom fournies par useCanvasTransform — enregistrées par NoteCanvas */
  const _zoom = ref<{
    zoomIn: () => void
    zoomOut: () => void
    zoomTo: (scale: number) => void
    resetView: () => void
    fitView: () => void
    fitPage: () => void
  } | null>(null)

  /** Échelle de zoom courante (1 = 100 %), synchronisée par NoteCanvas via onTransformChange. */
  const viewScale = ref(1)

  /** Translation de vue (pan) en pixels écran, synchronisée par NoteCanvas. */
  const viewX = ref(0)
  const viewY = ref(0)

  /** Enregistre les fonctions de zoom depuis useCanvasTransform */
  function registerZoom(handlers: typeof _zoom.value) {
    _zoom.value = handlers
  }

  // ── Outil actif ──────────────────────────────────────────────────────────

  const _cfg = getConfig()
  const _defaultToolColor = _cfg.defaults.colors.tool
  const tool = reactive<ToolConfig>({
    layer: 'MAIN',
    tool: _cfg.defaults.tool,
    width: _cfg.defaults.width,
    color: _defaultToolColor,
    toolModes: {},
  })

  /** Mémoire couleur/largeur par outil, pour restaurer la config au changement d'outil */
  const toolMemory = reactive<ToolMemory>({
    pen:         { width: _cfg.defaults.width },
    highlighter: { width: 12 },
    eraser:      { width: 2 },
    move:        { width: 0 },
    select:      { width: 0 },
    line:        { width: 2 },
    segment:     { width: 2 },
    vector:      { width: 2 },
    circle:      { width: 2 },
    rectangle:   { width: 2 },
    polygon:     { width: 2 },
    arc:         { width: 2 },
    text:        { width: 24 },
    graph:       { width: 2 },
  })

  /** Options de tracé mémorisées par outil (style trait, flèches, lissage, remplissage, secteur). */
  const toolOptionsMemory = reactive(
    Object.fromEntries(
      (Object.keys(toolMemory) as ToolType[]).map(t => [t, defaultToolOptions(t)])
    ) as Record<ToolType, ToolOptions>
  )

  const toolSelectCount = ref(0)

  /** Couleur unique partagée par tous les outils (remplace primaryColor + le slot dynamique). */
  const _initColors = _loadColors(_cfg.defaults.colors.global)
  const currentColor = ref<string>(_initColors.current)
  /** Couleurs récemment choisies (plafonnées), pour la palette. Persistées globalement. */
  const recentColors = ref<string[]>(_initColors.recent)
  tool.color = currentColor.value

  // Persistance globale des préférences couleur (indépendante de la page courante).
  watch([currentColor, recentColors], () => {
    localStorage.setItem(COLORS_KEY, JSON.stringify({current: currentColor.value, recent: recentColors.value}))
  })

  /** Dernière forme géométrique choisie ; réactivée d'un tap par le bouton formes scindé du dock. */
  const lastShapeTool = ref<ToolType>('line')

  /** Dernier stylo choisi ; réactivé d'un tap par le bouton « stylo+ » replié. */
  const lastPenTool = ref<ToolType>('pen')

  /** Dernier outil choisi hors rangée principale (formes non-segment, widgets) ; alimente le slot du dock. Défaut : cercle. */
  const lastSecondaryTool = ref<ToolType>('circle')

  /** Tiroir de configuration de l'outil actif (modes / options / calque), ouvert au re-tap. */
  const toolConfigOpen = ref(false)

  /**
   * Palier de hauteur du dock : 0 = base (couleur + rangée principale),
   * 1 = + ligne maths, 2 = + ligne widgets. Persisté. Défaut : base (tableau blanc).
   */
  function _loadDensity(): 0 | 1 | 2 {
    const raw = localStorage.getItem(DOCK_DENSITY_KEY)
    if (raw === '0' || raw === '1' || raw === '2') return Number(raw) as 0 | 1 | 2
    return 0
  }
  const dockDensity = ref<0 | 1 | 2>(_loadDensity())

  /** Fixe la densité (bornée 0..2) et persiste. Utilisé par la poignée glissable. */
  function setDockDensity(d: number) {
    dockDensity.value = Math.min(2, Math.max(0, Math.round(d))) as 0 | 1 | 2
    localStorage.setItem(DOCK_DENSITY_KEY, String(dockDensity.value))
  }

  /** Passe à la densité suivante (compact → défaut → étendu → compact). */
  function cycleDockDensity() {
    setDockDensity((dockDensity.value + 1) % 3)
  }

  /** Change l'outil actif et restaure sa mémoire couleur/largeur */
  function selectTool(newTool: ToolType) {
    if (isShapeTool(newTool)) lastShapeTool.value = newTool
    if (isPenTool(newTool)) lastPenTool.value = newTool
    if (!isMainRowTool(newTool)) lastSecondaryTool.value = newTool
    if (newTool === tool.tool) return   // outil déjà actif : géré côté dock (tiroir config)

    toolMemory[tool.tool].width = tool.width

    tool.tool = newTool
    toolConfigOpen.value = false
    tool.color = currentColor.value     // couleur unique partagée
    tool.width = toolMemory[newTool].width
    toolSelectCount.value++
  }

  /**
   * Sélectionne une forme avec un mode précis (sans cycler), pour le sélecteur de formes du dock.
   * Si la forme est déjà active, applique seulement le mode ; sinon elle devient active avec ce mode.
   */
  function setToolMode(toolType: ToolType, modeId: string) {
    tool.toolModes = {...tool.toolModes, [toolType]: modeId}
    if (tool.tool !== toolType) {
      selectTool(toolType)
    } else {
      toolSelectCount.value++
    }
  }

  /** Met à jour la largeur de l'outil courant et la mémorise */
  function setToolWidth(width: number) {
    tool.width = width
    toolMemory[tool.tool].width = width
  }

  /** Recolore la sélection (annulable) via l'Engine, puis resynchronise. */
  function setSelectionColor(color: string) {
    engine.value?.setSelectionColor(color)
    syncFromEngine()
    refreshSelectionBounds()
  }

  /** Applique un patch de propriétés à toute la sélection (annulable). */
  function updateSelectionProps(patch: ShapePatch) {
    engine.value?.updateSelectionProps(patch)
    syncFromEngine()
    refreshSelectionBounds()
  }

  /** Affiche/masque toutes les shapes sélectionnées. */
  function setSelectionVisibility(hidden: boolean) {
    engine.value?.setSelectionHidden(hidden)
    syncFromEngine()
  }

  /**
   * Point d'entrée unique de choix de couleur (ruban / palette).
   * Sélection active → recolore la sélection ; sinon → couleur de dessin courante.
   * Dans les deux cas, alimente les récents.
   */
  function setColor(color: string) {
    if (selectedIds.value.length > 0) {
      setSelectionColor(color)
    } else {
      currentColor.value = color
      tool.color = color
    }
    recentColors.value = pushRecentColor(recentColors.value, color, RECENT_MAX)
  }

  // ── Formes et sélection ──────────────────────────────────────────────────

  const shapes = ref<Adaptable[]>([])
  const selectedShapeId = ref<string | null>(null)
  /** Sélection multiple (ids de premier niveau). Source : Engine. `selectedShapeId` reste l'unique id si len === 1. */
  const selectedIds = ref<string[]>([])
  /** Bbox de groupe (coords monde) de la sélection, ou null. Source : Engine. */
  const selectionBounds = ref<Bounds | null>(null)
  /** Vrai pendant un glissé select (marquee/déplacement) : masque la barre flottante. */
  const selectionInteracting = ref(false)
  /** Vrai si la sélection contient au moins un groupe (active le bouton dégrouper). */
  const selectionHasGroup = ref(false)
  /** Mode de transformation de la sélection. Étape 5 : seul 'resize' est actif ('rotate' réservé). */
  const selectionTransformMode = ref<'resize' | 'rotate'>('resize')
  /** Pivot du redimensionnement : 'corner' (coin opposé) ou 'center' (centre de la bbox). */
  const selectionPivotMode = ref<'corner' | 'center'>('corner')
  const canUndo = ref(false)
  const canRedo = ref(false)
  const layers = ref<LayerName[]>([])

  /** Resynchronise shapes, canUndo et canRedo depuis l'état de l'engine */
  function syncFromEngine() {
    shapes.value = engine.value?.shapes.slice() ?? []
    canUndo.value = engine.value?.canUndo ?? false
    canRedo.value = engine.value?.canRedo ?? false
  }

  function undo() {
    engine.value?.undo()
    syncSelectionFromEngine()
    syncFromEngine()
  }

  function redo() {
    engine.value?.redo()
    syncSelectionFromEngine()
    syncFromEngine()
  }

  /** Supprime une forme. Désélectionne si elle était active. */
  function destroyShape(id: string) {
    engine.value?.destroyById(id)
    syncSelectionFromEngine()
    syncFromEngine()
  }

  /** Bascule la visibilité d'une forme dans l'historique */
  function toggleShapeVisibility(id: string) {
    engine.value?.toggleVisibility(id)
    syncFromEngine()
  }

  /** Sélectionne une forme unique (null pour désélectionner). */
  function highlightShape(id: string | null) {
    if (id) engine.value?.highlightShape(id)
    else engine.value?.clearHighlight()
    syncSelectionFromEngine()
  }

  /** Recalcule la bbox de la barre flottante : AABB englobante de l'OBB de sélection. */
  function refreshSelectionBounds() {
    selectionBounds.value = engine.value?.getSelectionBoxAABB() ?? null
  }

  /** Valeur commune des propriétés éditables sur les feuilles de la sélection. */
  const selectionCommon = computed<EditableProps>(() => {
    void shapes.value            // dépendance réactive
    void selectedIds.value       // dépendance réactive
    return commonProps(engine.value?.selectionLeaves() ?? [])
  })

  /** La shape si la sélection est un objet unique non-groupe, sinon null (pour ses capacités). */
  const selectedSingleShape = computed<Adaptable | null>(() => {
    if (selectedIds.value.length !== 1) return null
    const s = shapes.value.find(sh => sh.id === selectedIds.value[0])
    return s && !(s instanceof Group) ? s : null
  })

  /** Vrai si toutes les shapes de premier niveau sélectionnées sont masquées. */
  const selectionAllHidden = computed<boolean>(() => {
    const ids = selectedIds.value
    if (ids.length === 0) return false
    return ids.every(id => shapes.value.find(s => s.id === id)?.hidden === true)
  })

  /** Resynchronise selectedIds + selectedShapeId + bbox depuis l'état de l'engine. */
  function syncSelectionFromEngine() {
    const ids = engine.value?.selectedIds ?? []
    selectedIds.value = ids
    selectedShapeId.value = ids.length === 1 ? ids[0] : null
    refreshSelectionBounds()
    selectionHasGroup.value = engine.value?.selectionHasGroup() ?? false
  }

  /** Vide la sélection. */
  function clearSelection() {
    engine.value?.clearSelection()
    syncSelectionFromEngine()
  }

  /** Ajoute/retire un objet de la sélection (Shift+clic). */
  function toggleInSelection(id: string) {
    engine.value?.toggleSelection(id)
    syncSelectionFromEngine()
  }

  /** Remplace la sélection par l'ensemble fourni. */
  function selectMany(ids: string[]) {
    engine.value?.selectMany(ids)
    syncSelectionFromEngine()
  }

  /** Supprime tous les objets sélectionnés (annulable). */
  function deleteSelection() {
    engine.value?.deleteSelection()
    syncSelectionFromEngine()
    syncFromEngine()
  }

  /** Duplique tous les objets sélectionnés (annulable) ; les copies deviennent la sélection. */
  function duplicateSelection() {
    engine.value?.duplicateSelection()
    syncSelectionFromEngine()
    syncFromEngine()
  }

  /** Regroupe la sélection (≥ 2 éléments). */
  function groupSelection() {
    engine.value?.groupSelection()
    syncSelectionFromEngine()
    syncFromEngine()
  }

  /** Dégroupe les groupes de la sélection. */
  function ungroupSelection() {
    engine.value?.ungroupSelection()
    syncSelectionFromEngine()
    syncFromEngine()
  }

  /** Change le mode de transformation de la sélection (resize ⇄ rotate). */
  function setSelectionTransformMode(mode: 'resize' | 'rotate') {
    selectionTransformMode.value = mode
  }

  /** Bascule resize ⇄ rotate (bouton mode de la barre flottante). */
  function toggleSelectionTransformMode() {
    selectionTransformMode.value = selectionTransformMode.value === 'resize' ? 'rotate' : 'resize'
  }

  /** Bascule le pivot du redimensionnement entre coin opposé et centre. */
  function toggleSelectionPivotMode() {
    selectionPivotMode.value = selectionPivotMode.value === 'corner' ? 'center' : 'corner'
  }

  /** Réordonne la sélection (z-order) via les boutons de la barre flottante. */
  function reorderSelection(op: ZOrderOp) {
    engine.value?.reorderSelection(op)
    syncSelectionFromEngine()
    syncFromEngine()
  }

  /** Applique un nouvel ordre de premier niveau (glisser dans le navigateur). `orderedIds` en ordre de dessin. */
  function reorderTopLevel(orderedIds: string[]) {
    engine.value?.reorderTopLevel(orderedIds)
    syncSelectionFromEngine()
    syncFromEngine()
  }

  /** Met à jour les propriétés d'une forme existante */
  function updateShapeProps(id: string, patch: ShapePatch) {
    engine.value?.updateShapeProps(id, patch)
    syncFromEngine()
  }

  /** Bascule la visibilité d'un calque entier */
  function toggleLayerVisibility(name: LayerName) {
    if (!engine.value) return
    engine.value.setLayerVisibility(name, !engine.value.getLayer(name).visible)
  }

  // ── Canvas — fond, titre, snap ───────────────────────────────────────────

  const backgroundState = ref<BackgroundState>({
    mode: 'none',
    grid: { size: 80, color: '#777777', lineWidth: 1 },
    ruled: { spacing: 40, color: '#777777', lineWidth: 1 },
    hex: { size: 40, color: '#777777', lineWidth: 1, orientation: 'pointy' },
  })

  const title = ref<string>('')
  const snapGrid = reactive({ enabled: _cfg.defaults.snapEnabled, size: _cfg.defaults.snapSize })

  /** Format de page courant (guide de mise en page). Mémorisé par page via l'Engine. */
  const pageFormat = ref<PageFormat>('none')

  /**
   * Bascule le format de page. Re-sélectionner le format actif le désactive (retour à 'none').
   * Quand un format est activé, recadre la vue sur la page.
   */
  function setPageFormat(format: PageFormat) {
    const next = pageFormat.value === format ? 'none' : format
    pageFormat.value = next
    engine.value?.setPageFormat(next)
    if (next !== 'none') _zoom.value?.fitPage()
  }

  function setBackground(state: BackgroundState) {
    backgroundState.value = state
    engine.value?.setBackground(state)
    if (state.mode === 'grid' && state.grid?.size) {
      snapGrid.size = state.grid.size
    }
  }

  function setTitle(value: string) {
    title.value = value
    if (engine.value) engine.value.title = value
  }

  function setSnapGrid(state: { enabled: boolean; size: number }) {
    const sizeChanged = state.size !== snapGrid.size
    snapGrid.enabled = state.enabled
    snapGrid.size = state.size
    if (engine.value) {
      engine.value.snapGridEnabled = state.enabled
      engine.value.snapGridSize = state.size
      if (sizeChanged) engine.value.showGridPreview()
    }
  }

  /** Efface toutes les formes et réinitialise la sélection */
  function clearAll() {
    engine.value?.resetAll()
    selectedShapeId.value = null
    selectedIds.value = []
    syncFromEngine()
  }

  /** Exporte le canvas en fichier JSON via "Enregistrer sous" */
  async function exportJSON() {
    if (!engine.value) return
    const data = engine.value.toJSONData()
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const filename = (title.value || 'dessin') + '.pinote.json'

    if ('showSaveFilePicker' in window) {
      try {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: filename,
          types: [{ description: 'PiNote JSON', accept: { 'application/json': ['.pinote.json', '.json'] } }],
        })
        const writable = await handle.createWritable()
        await writable.write(blob)
        await writable.close()
        return
      } catch (e: any) {
        if (e?.name === 'AbortError') return
      }
    }

    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  /** Charge un fichier JSON et remplace le canvas actuel */
  async function importJSON(file: File): Promise<void> {
    if (!engine.value) return
    const text = await file.text()
    let parsed: any
    try {
      parsed = JSON.parse(text)
    } catch {
      console.warn('[PiNote] importJSON: fichier JSON invalide')
      return
    }
    engine.value.loadFromJSONData(parsed)
    const bg = engine.value.backgroundState
    backgroundState.value = bg
    title.value = engine.value.title
    snapGrid.enabled = engine.value.snapGridEnabled
    snapGrid.size = engine.value.snapGridSize
    syncFromEngine()
  }

  /** Exporte le canvas en PNG (résolution écran ou format A4) */
  function exportPNG(format: 'screen' | 'a4-portrait' | 'a4-landscape' | 'a4-auto') {
    if (!engine.value) return
    const dataUrl =
      format === 'screen'
        ? engine.value.exportPNG()
        : engine.value.exportA4(
            format === 'a4-portrait' ? 'portrait' :
            format === 'a4-landscape' ? 'landscape' : 'auto'
          )
    if (!dataUrl) return
    const suffix = format === 'screen' ? '' : `-${format}`
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = (title.value || 'dessin') + suffix + '.png'
    a.click()
  }

  // ── Multi-page ───────────────────────────────────────────────────────────

  const currentPageId = ref('default')
  const pages = ref<PageEntry[]>([])
  const expiredPages = ref<PageEntry[]>([])

  function _savePageIndex() {
    localStorage.setItem(INDEX_KEY, JSON.stringify(pages.value))
  }

  function _touchPage(id: string) {
    const entry = pages.value.find(p => p.id === id)
    if (entry) {
      entry.updatedAt = new Date().toISOString()
      _savePageIndex()
    }
  }

  function _checkExpiry() {
    const threshold = getConfig().storageRetentionDays * 24 * 60 * 60 * 1000
    const now = Date.now()
    expiredPages.value = pages.value.filter(p => {
      return now - new Date(p.updatedAt).getTime() > threshold
    })
  }

  function _syncEngineState() {
    if (!engine.value) return
    backgroundState.value = engine.value.backgroundState
    pageFormat.value = engine.value.pageFormat
    title.value = engine.value.title
    selectedShapeId.value = null
    selectedIds.value = []
    engine.value.clearHighlight()
    syncFromEngine()
  }

  function _applyPage(id: string) {
    currentPageId.value = id
    localStorage.setItem(CURRENT_KEY, id)
    if (!engine.value) return
    engine.value.resetState()
    engine.value.setPageId(id)
    engine.value.loadLocal()
    engine.value.onSave = () => _touchPage(currentPageId.value)
    _syncEngineState()
    void usePdfStore().renderPageForCurrentPage()
  }

  /**
   * Initialise la session multi-page.
   * À appeler depuis NoteCanvas.vue après avoir assigné store.engine.
   */
  function initSession() {
    let index: PageEntry[] = []
    try {
      const raw = localStorage.getItem(INDEX_KEY)
      if (raw) index = JSON.parse(raw)
    } catch { /* index invalide → repart de zéro */ }

    if (index.length === 0) {
      // Migration depuis l'ancien format clé fixe
      const oldData = localStorage.getItem('pi_note_draft')
      if (oldData) localStorage.setItem('pi_note_draft_default', oldData)

      // Compteur initialisé à 1 pour la première page
      localStorage.setItem(COUNTER_KEY, '1')
      const entry: PageEntry = { id: 'default', name: 'Page 1', updatedAt: new Date().toISOString() }
      index = [entry]
      localStorage.setItem(INDEX_KEY, JSON.stringify(index))
    } else if (!localStorage.getItem(COUNTER_KEY)) {
      // Compteur absent (upgrade depuis version sans compteur) : initialiser au max existant
      localStorage.setItem(COUNTER_KEY, String(index.length))
    }

    pages.value = index

    const savedId = localStorage.getItem(CURRENT_KEY)
    const targetId = (savedId && index.some(p => p.id === savedId)) ? savedId : index[0].id

    // Configure engine sans callback de sauvegarde (la migration ne doit pas toucher updatedAt)
    if (engine.value) {
      engine.value.resetState()
      engine.value.setPageId(targetId)
      engine.value.loadLocal()
      engine.value.onSave = () => _touchPage(currentPageId.value)
    }

    currentPageId.value = targetId
    localStorage.setItem(CURRENT_KEY, targetId)
    _syncEngineState()
    _checkExpiry()
    void usePdfStore().renderPageForCurrentPage()
  }

  function createPage(name?: string) {
    const max = getConfig().maxPages
    if (max > 0 && pages.value.length >= max) return
    const id = 'page-' + Date.now()
    const entry: PageEntry = {
      id,
      name: name ?? `Page ${_nextPageNum()}`,
      updatedAt: new Date().toISOString(),
    }
    pages.value = [...pages.value, entry]
    _savePageIndex()
    _applyPage(id)
  }

  function switchPage(id: string) {
    if (id === currentPageId.value) return
    _touchPage(currentPageId.value)
    _applyPage(id)
  }

  function setPdfReference(pageId: string, pdfId: string | undefined, pdfPageIndex: number | undefined) {
    const entry = pages.value.find(p => p.id === pageId)
    if (!entry) return
    entry.pdfId = pdfId
    entry.pdfPageIndex = pdfPageIndex
    _savePageIndex()
  }

  /**
   * Ajoute N pages liées à un PDF sans changer de page courante pendant la création.
   * Retourne l'id de la première page créée.
   */
  function appendPdfPages(pdfId: string, pageCount: number, baseName: string): string {
    const max = getConfig().maxPages
    const now = Date.now()
    const newEntries: PageEntry[] = []
    for (let i = 0; i < pageCount; i++) {
      if (max > 0 && pages.value.length + newEntries.length >= max) break
      const entry: PageEntry = {
        id: `page-${now}-${i}`,
        name: `${baseName} ${i + 1}`,
        updatedAt: new Date().toISOString(),
        pdfId,
        pdfPageIndex: i,
      }
      newEntries.push(entry)
    }
    if (newEntries.length === 0) return currentPageId.value
    pages.value = [...pages.value, ...newEntries]
    _savePageIndex()
    _applyPage(newEntries[0].id)
    return newEntries[0].id
  }

  function _cleanOrphanPdf(deletedPdfId: string | undefined) {
    if (!deletedPdfId) return
    const stillUsed = pages.value.some(p => p.pdfId === deletedPdfId)
    if (!stillUsed) {
      void pdfStorageRemove(deletedPdfId)
      clearPdfCache(deletedPdfId)
      clearPdfThumbnails(deletedPdfId)
    }
  }

  function deletePage(id: string) {
    if (pages.value.length <= 1) return
    const removed = pages.value.find(p => p.id === id)
    localStorage.removeItem('pi_note_draft_' + id)
    pages.value = pages.value.filter(p => p.id !== id)
    expiredPages.value = expiredPages.value.filter(p => p.id !== id)
    _savePageIndex()
    _cleanOrphanPdf(removed?.pdfId)
    if (id === currentPageId.value) {
      _applyPage(pages.value[0].id)
    }
  }

  function renamePage(id: string, name: string) {
    const entry = pages.value.find(p => p.id === id)
    if (entry) {
      entry.name = name
      _savePageIndex()
    }
  }

  function dismissExpiredPages() {
    expiredPages.value = []
  }

  /** Repart d'un document vierge : supprime toutes les pages et réinitialise le stockage. */
  function newDocument() {
    const pdfIds = new Set(pages.value.map(p => p.pdfId).filter(Boolean) as string[])
    for (const id of pdfIds) {
      void pdfStorageRemove(id)
      clearPdfCache(id)
    }
    clearPdfThumbnails()
    for (const p of pages.value) localStorage.removeItem('pi_note_draft_' + p.id)
    localStorage.removeItem(INDEX_KEY)
    localStorage.removeItem(CURRENT_KEY)
    localStorage.setItem(COUNTER_KEY, '1')

    const entry: PageEntry = { id: 'default', name: 'Page 1', updatedAt: new Date().toISOString() }
    pages.value = [entry]
    expiredPages.value = []
    localStorage.setItem(INDEX_KEY, JSON.stringify(pages.value))

    currentPageId.value = 'default'
    localStorage.setItem(CURRENT_KEY, 'default')

    if (engine.value) {
      engine.value.resetState()
      engine.value.setPageId('default')
      engine.value.onSave = () => _touchPage(currentPageId.value)
      // Sauvegarde l'état vide pour initialiser la clé
      engine.value.saveLocal()
    }
    selectedShapeId.value = null
    selectedIds.value = []
    title.value = ''
    backgroundState.value = { mode: 'none', grid: { size: 80, color: '#777777', lineWidth: 1 }, ruled: { spacing: 40, color: '#777777', lineWidth: 1 }, hex: { size: 40, color: '#777777', lineWidth: 1, orientation: 'pointy' } }
    syncFromEngine()
  }

  // ── Synchronisation distante ─────────────────────────────────────────────

  /** URL pilotée par la config (`false` = mode local, pas de sync). */
  const remoteUrl = ref<string | false>(getConfig().backendUrl)
  const syncStatus = ref<'idle' | 'syncing' | 'ok' | 'error'>('idle')
  let _syncTimer: ReturnType<typeof setTimeout> | null = null

  async function syncRemote() {
    if (!engine.value || !remoteUrl.value) return
    syncStatus.value = 'syncing'
    try {
      await engine.value.syncRemote(remoteUrl.value)
      syncStatus.value = 'ok'
    } catch {
      syncStatus.value = 'error'
    }
    if (_syncTimer) clearTimeout(_syncTimer)
    _syncTimer = setTimeout(() => { syncStatus.value = 'idle' }, 3000)
  }

  // ── UI ───────────────────────────────────────────────────────────────────

  const sidebarOpen = ref(false)

  // ── Pointer classification (observation seule) ───────────────────────────

  const PALM_DETECTION_KEY = 'pi_note_palm_detection_enabled'

  const pointerClassifier = new PointerClassifier(_cfg.pointerThresholds)

  const pointerSnapshot = shallowRef<PointerSnapshot>(pointerClassifier.snapshot())
  pointerClassifier.subscribe((snap) => { pointerSnapshot.value = snap })

  const palmDetectionEnabled = ref<boolean>(
    (localStorage.getItem(PALM_DETECTION_KEY) ?? 'true') === 'true'
  )

  function setPalmDetectionEnabled(value: boolean) {
    palmDetectionEnabled.value = value
    localStorage.setItem(PALM_DETECTION_KEY, String(value))
  }

  // ── Zoom (délégués au composable useCanvasTransform) ────────────────────

  function zoomIn()    { _zoom.value?.zoomIn() }
  function zoomOut()   { _zoom.value?.zoomOut() }
  function resetView() { _zoom.value?.resetView() }
  function fitView()   { _zoom.value?.fitView() }

  /** Zoom absolu vers une échelle cible (1 = 100 %). */
  function setZoom(scale: number) { _zoom.value?.zoomTo(scale) }

  // ────────────────────────────────────────────────────────────────────────
  return {
    // Engine
    engine, registerZoom,
    // Outil
    tool, toolMemory, toolSelectCount, selectTool, setToolWidth,
    lastShapeTool, lastPenTool, lastSecondaryTool, setToolMode, toolOptionsMemory,
    toolConfigOpen, dockDensity, cycleDockDensity, setDockDensity,
    currentColor, recentColors, setColor, setSelectionColor,
    // Formes
    shapes, selectedShapeId, selectedIds, canUndo, canRedo, layers,
    syncFromEngine, syncSelectionFromEngine, undo, redo,
    destroyShape, toggleShapeVisibility, highlightShape, updateShapeProps,
    clearSelection, toggleInSelection, selectMany,
    selectionBounds, selectionInteracting, refreshSelectionBounds,
    deleteSelection, duplicateSelection,
    selectionHasGroup, groupSelection, ungroupSelection,
    updateSelectionProps, setSelectionVisibility,
    selectionCommon, selectedSingleShape, selectionAllHidden,
    selectionTransformMode, selectionPivotMode, setSelectionTransformMode, toggleSelectionTransformMode, toggleSelectionPivotMode,
    reorderSelection, reorderTopLevel,
    toggleLayerVisibility,
    // Canvas
    backgroundState, title, snapGrid, pageFormat, setPageFormat,
    setBackground, setTitle, setSnapGrid, clearAll, exportPNG, exportJSON, importJSON,
    // Pages
    currentPageId, pages, expiredPages,
    initSession, createPage, switchPage, deletePage, renamePage, dismissExpiredPages, newDocument,
    setPdfReference, appendPdfPages,
    // Sync distante
    remoteUrl, syncStatus, syncRemote,
    // UI
    sidebarOpen,
    // Zoom / vue
    zoomIn, zoomOut, resetView, fitView, viewScale, viewX, viewY, setZoom,
    // Pointer classification
    pointerClassifier, pointerSnapshot, palmDetectionEnabled, setPalmDetectionEnabled,
  }
})
