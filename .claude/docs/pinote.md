# PiNote — Architecture & référence

Bibliothèque Vue 3 de dessin canvas pour notes mathématiques. Construite en mode lib Vite (UMD + ES), Vue est une peer dependency non bundlée.

---

## 1. Points d'entrée

| Fichier | Exporte |
|---|---|
| `src/index.ts` | Tout le core + vue |
| `src/vue/index.ts` | `NoteCanvas` uniquement |
| `dist/pi-note.js` | Build ES lib |
| `dist/pi-note.umd.cjs` | Build UMD lib |

**Aliases Vite :**
- `@core` → `src/core/`
- `@pi-vue` → `src/vue/`

---

## 2. Types (`src/types/index.ts`)

```
ToolType   = 'pen' | 'highlighter' | 'eraser' | 'select' | 'move' | 'vector'
           | 'text' | 'graph' | GeomType
LayerName  = 'BACKGROUND' | 'REFERENCE' | 'OVERLAY' | 'MAIN' | 'LAYER'
BackgroundMode = 'grid' | 'ruled' | 'hex' | 'none'
ArrowStyle = 'filled' | 'open'
LineStyle  = 'solid' | 'dashed' | 'dotted'
GeomType   = 'line' | 'segment' | 'rectangle' | 'circle' | 'polygon' | 'arc'
```

**Interfaces clés :**
- `StrokePoint` — `{x, y, t, pressure}`
- `ToolMode` — `{id: string; icon: string}` (un mode d'outil : identifiant + clé icône)
- `ToolConfig` — `{tool, color, width, layer, bezier, toolModes: Partial<Record<ToolType, string>>}`
- `ToolMemory` — `Record<ToolType, {color, width}>` (mémoire par outil)
- `BackgroundState` — `{mode, grid?, ruled?, hex?}`
- `GridOptions` — `{size, color?, lineWidth?, majorEvery?, majorColor?, majorWidth?}`
- `RuledOptions` — `{spacing, color?, lineWidth?, marginTop?}`
- `HexOptions` — `{size, orientation?: 'pointy'|'flat', color?, lineWidth?}`
- `ShapeStartConfig` — paramètres passés à `Engine.beginDraw()` (champs `x, y` non utilisés pour la géométrie en mode dessin — populés via `commitPoint`)

---

## 3. Pipeline de rendu

```
NoteCanvas.vue  (events pointer)
    └─► Engine
          ├─ ShapeFactory.create()       ← instancie le bon shape
          ├─ SnapManager.snap()          ← ajuste les coordonnées
          │     └─ SpatialIndex.query()  ← lookup spatial O(1)
          │         └─ Strategy[].snap() ← décide le snap
          ├─ Shape.draw(ctx)             ← rendu canvas
          └─ _drawSelectionOverlay()     ← handles UI sur overlay
```

**Layers (z-index) :**

| Layer | Z | Transform | Fond | Rôle |
|---|---|---|---|---|
| BACKGROUND | 1 | non | blanc | fond (grille, réglé, hex) |
| REFERENCE | 2 | oui | transparent | image PDF de référence |
| OVERLAY | 3 | oui | transparent | calque utilisateur supplémentaire |
| MAIN | 4 | oui | transparent | calque principal |
| LAYER | 5 | oui | transparent | calque secondaire |
| _tempLayer | 6 | oui | transparent | preview en cours de dessin |
| overlay | 99 | oui | transparent | snap, handles de sélection |

Le BACKGROUND ne subit pas le `translate/scale` — il est rendu en coordonnées écran direct. Tous les autres layers sont transformés (pan/zoom).

---

## 4. Engine (`src/core/Engine.ts`)

**Constantes :**
- `NO_SNAP_TOOLS` = `{pen, highlighter, text}` → pas de snap pendant le tracé
- `HOVER_SNAP_EXCLUDED` = `NO_SNAP_TOOLS ∪ {eraser, move, select}` → pas de snap de hover non plus

**État interne :**
- `_layers` — map name → Layer
- `_shapes: Adaptable[]` — toutes les shapes persistées
- `_currentShape` — shape en cours de dessin
- `_drawState: 'idle' | 'drawing-points' | 'drawing-stroke'` — état FSM
- `_pendingPoint: Point | null` — point en preview (commit au pointerup)
- `_strokeStartTime` — t0 du tracé Stroke (pour `addPoint.t`)
- `_selection: Set<string>` — sélection courante (multi ; getter `selectedShapeId` = unique si size 1)
- `_history: HistoryEntry[]` — historique pour undo (`add` | `erase` | `bulk` | `move` | `scale` | `rotate` | `props`)
- `_selectionBox: SelectionBox | null` + `_selectionBoxKey: string | null` — OBB de sélection et clé d'ids associée (voir « Overlay de sélection »)
- `_redoStack: HistoryEntry[]` — entrées rejouables après undo
- `_eraseSession: {before, layer} | null` — session de gomme destructive en cours
- `_viewTransform` — `{x, y, scale}`
- `bezier` — lissage Catmull-Rom pour Stroke

**Méthodes publiques — FSM de dessin :**

```
beginDraw(config)            → crée la shape, met l'état à drawing-points/stroke
pointerDown(x, y)            → 1er point ou hit-test 1er/dernier (close/finish)
                                retourne 'staged' | 'closed' | 'finished' | 'dialog' | 'noop'
pointerMove(x, y)            → met à jour _pendingPoint + redessine la preview
pointerUp(x, y)              → commit _pendingPoint si présent ; finalize si maxPoints atteint
                                retourne 'continue' | 'finished' | 'dialog'
cancelDraw()                 → annule sans sauvegarder (Esc, changement d'outil)
finalizeWidget()             → finalise un widget après confirmation du dialog
isOverFirstPoint(x, y)       → hit-test 1er point validé (tolérance 14px écran)
isOverLastPoint(x, y)        → hit-test dernier point validé (tolérance 14px écran)
```

Voir `.claude/docs/migration-fsm.md` pour le détail du contrat point-based unifié.

**Méthodes publiques — gomme destructive :**

```
beginErase(layer)            → ouvre une session, snapshot de _shapes pour undo
eraseAt(x, y, r)             → applique un coup de gomme circulaire :
                                  • Stroke : découpé via Stroke.eraseInCircle (sous-strokes)
                                  • shape paramétrique touchée : rasterize() → Stroke → découpe
                                  • AbstractWidgetShape : intouchable
                                affiche un cercle pointillé sous le curseur (overlay)
endErase()                   → ferme la session, push une entrée 'erase' dans l'historique
                                si _shapes a changé, _safeSave()
```

La gomme **ne passe pas par la FSM de dessin** : elle est invoquée directement depuis `NoteCanvas` (`pointerdown` → `beginErase` + `eraseAt`, `pointermove` → `eraseAt`, `pointerup` → `endErase`). Les anciens Stroke avec `tool='eraser'` chargés depuis le JSON sont filtrés à la désérialisation (format obsolète, log info).

**Méthodes publiques — sélection :**

```
highlightShape(id)           → sélection unique + overlay
clearHighlight()             → efface overlay
selectMany / toggleSelection / clearSelection / isSelected
selectInRect(rect, additive) → marquee « qui touche »
getSelectionBounds()         → bbox de groupe (union, AABB)
getSelectionBoxAABB()        → AABB englobante de l'OBB de sélection (positionne la barre flottante)
isOverSelection(x, y)        → point dans la bbox de groupe
translateSelection(dx, dy)   → déplace tout le lot
deleteSelection() / duplicateSelection() → actions du lot (annulables)
drawMarquee(rect|null)       → rectangle de marquee + aperçu live
hitSelectionHandle(x, y)     → coin de poignée (OBB) sous (x,y) : 'tl'|'tr'|'bl'|'br'|null
beginSelectionScale(handle, pivotMode) / updateSelectionScale(x, y) / endSelectionScale()
                             → session de redimensionnement annulable
beginSelectionRotate(handle, pivotMode) / updateSelectionRotate(x, y) / endSelectionRotate()
                             → session de rotation annulable (accrochage 15° distance-gated)
updateSelectionProps(patch)  → patch de propriétés sur les feuilles de la sélection, annulable en une entrée 'props'
setSelectionColor(color)     → recolore le lot (délègue à updateSelectionProps)
setSelectionHidden(hidden)   → affiche/masque les ids de premier niveau (non annulable)
selectionLeaves()            → feuilles dessinables de la sélection (récursif dans les groupes)

moveShape(id, dx, dy)        → translate shape + redessine + saveLocal
duplicateShape(id)           → clone JSON + offset 15px + saveLocal
destroyById(id)              → supprime de _shapes + saveLocal ; annulable (entrée 'bulk')
toggleVisibility(id)         → hidden toggle + redessine
updateShapeProps(id, patch)  → patch partiel d'une shape + redessine

findShapeAt(x, y)            → hit-test du plus récent au plus ancien
undo() / redo()              → pile undo/redo

setPageId(id)                → change la clé localStorage (multi-page)
saveLocal() / loadLocal()    → localStorage key = 'pi_note_draft_<pageId>'
toJSONData() / loadFromJSONData(parsed) → sérialisation complète
setBackground(state)         → met à jour le fond
setReferenceBitmap(bitmap)   → image PDF sur le layer REFERENCE
syncRemote(url)              → POST JSON vers une URL distante
setViewTransform(x, y, scale)→ met à jour la transform pan/zoom
setPageFormat(format)        → format de page (guide A4) : 'none' | 'a4-portrait' | 'a4-landscape', redessine + persiste
getPageBounds()              → Bounds du cadre de page en coords monde, ou null si 'none'

getLayer(name) / setLayerVisibility / setLayerOpacity
clearLayer(name) / clearAll()
exportPNG() / exportA4()     → export PNG écran ou format A4
```

**Guide de page (mise en page) :** `_pageFormat` (`PageFormat` dans `src/types`) dessine une feuille A4 (`794 × 1123` px CSS @ 96 DPI, coin haut-gauche à l'origine monde) sur la couche `REFERENCE` via `_drawPageGuide()` — feuille blanche + ombre portée + bordure, sous les shapes, suit le pan/zoom. Sérialisé dans `toJSONData`/`loadFromJSONData` (persistant par page). Indépendant de l'export A4 (qui reste inchangé). Dimensions fixes, non multipliées par le `devicePixelRatio`.

**Overlay de sélection :** la sélection (mono ou multi) affiche une **boîte de sélection orientée** (OBB) qui suit la rotation — contour (pointillé fin en multi, pointillé en mono) + **4 poignées carrées de coin** tournées (redimensionnement/rotation, Phases 5 & 8) — padding 8px, plus les contours individuels par objet en multi. L'OBB est portée par l'Engine (`_selectionBox = {cx, cy, hw, hh, angle}`) : recalculée en **AABB** (`angle = 0`) **au changement de sélection** (clé d'ids dans `_drawSelectionOverlay`) ou après undo/redo, et **maintenue incrémentalement** pendant les gestes (`translateBox`/`scaleBox`/`rotateBox`). L'orientation **ne survit pas** à une désélection (`clearSelection`/`clearHighlight` la réinitialisent). Les anciens handles canvas d'action (move ✛ / duplicate ⧉ / delete ✕) ont été **retirés** au profit de la barre flottante (Phase 3). Déplacement = glisser n'importe où dans la bbox ; redimensionnement/rotation = glisser une poignée de coin. Module pur dédié : `src/core/selection-box.ts` (`boxFromBounds`, `boxCorners`, `boxCenter`, `oppositeCorner`, `boxAABB`, `hitBoxCorner`, `translateBox`/`scaleBox`/`rotateBox`).

**Sélection multiple (Phase 1) :** l'Engine porte `_selection: Set<string>` (ids de premier niveau). Getters : `selectedShapeId` (= l'unique id si la sélection en contient un seul, sinon `null` — compat sidebar/Propriétés/handles), `selectedIds`. Méthodes : `highlightShape(id)` (unique), `selectMany(ids)`, `toggleSelection(id)`, `clearSelection()`, `isSelected(id)`, `selectInRect(rect, additive)`, `drawMarquee(rect|null)`. Le marquee (outil select, glisser sur le vide) sélectionne tout ce qui *touche* le rectangle via `pickShapesInRect` (`src/core/selection-pick.ts`, réutilise `intersectsRect`). Rendu : bbox pointillée (sélection unique) ; contour par objet + bbox de groupe (multi). Côté store : `selectedIds` + `selectMany`/`toggleInSelection`/`clearSelection`/`syncSelectionFromEngine`.

**Déplacement de la sélection (Phase 2) :** `getSelectionBounds()` = union des bounds des éléments sélectionnés (`unionBounds` dans `src/core/selection-pick.ts`). `isOverSelection(x, y)` teste l'appartenance à cette bbox (+ padding). `translateSelection(dx, dy)` déplace tout le lot. Rendu multi (`_drawMultiSelection`) : contours par objet + bbox de groupe. Geste (`NoteCanvas`) : glisser dans la bbox (taille ≥ 1, sans Shift) → déplace le lot (curseur `move`) ; clic sans glissé sur un objet du lot → réduit à cet objet. Poignées de coin → `scale` reportées en étape 5 (redimensionnement). **Déplacement annulable** (Phase 4) : session `beginSelectionMove`/`translateSelection` (accumule le delta)/`endSelectionMove` → entrée d'historique `{type:'move', ids, dx, dy}` (undo = translate inverse + re-sélection).

**Barre flottante (Phase 3) :** `SelectionToolbar.vue` (dans `src/vue/components/`) affiche dupliquer + supprimer au-dessus de la bbox de la sélection. Position = projection monde→écran du centre du bord supérieur de `store.selectionBounds` via `store.viewX`/`viewY`/`viewScale` (synchronisés par `NoteCanvas.onTransformChange`). Masquée pendant un glissé (`store.selectionInteracting`). Actions : `store.duplicateSelection()` / `deleteSelection()` → `Engine.duplicateSelection()` / `deleteSelection()`, toutes deux annulables via l'entrée d'historique générique `{type:'bulk', before, after}` (mêmes branches `else` que `erase` dans undo/redo). Styles dans `pi-note.css` (`.selection-toolbar`), icône `clone` dans `icons.ts`. Apparaît pour toute sélection non vide (mono comprise). C'est l'**unique interface d'actions** de la sélection (les handles canvas ont été retirés). **Refondue en Phase 7** (voir ci-dessous) : barre compacte `|transform|duplicate|delete|menu|`.

**Groupes (Phase 4) :** `src/shapes/Group.ts` — Composite implémentant `Adaptable`, possède `children: Adaptable[]` et propage `draw`/`translate`/`scale` + agrège `getBounds` (union) / `hitTest` / `intersectsRect` / `getSnap*` (concat). Sérialisé `{type:'group', options, children}` ; `ShapeFactory.fromJSON` reconnaît `type:'group'` et reconstruit récursivement ; ids `group-N` via `ShapeFactory.generateGroupId()`. `Engine.groupSelection()` (≥ 2 éléments → un `Group`, z-order = ordre dans `_shapes`, inséré à la place du 1er sélectionné) / `ungroupSelection()` (remplace le groupe par ses enfants à sa position) — annulables via l'historique `{type:'bulk',...}`. `selectionHasGroup()` pilote le bouton dégrouper. Sélection **premier niveau** : cliquer un enfant sélectionne le groupe. Limites Phase 4 : un groupe est rendu sur la couche de son 1er enfant (`Engine.draw` regroupe par `shape.layer`) ; la gomme ignore les groupes (comme les widgets). Duplication : `Engine._stripIds` retire récursivement les ids (groupe + enfants) et `fromJSON` régénère l'id de groupe absent → pas de collision, clone cliquable.

**Redimensionnement (Phase 5) :** poignées de coin sur la bbox de sélection (mono, multi ou groupe). Helper pur `src/core/selection-scale.ts` : `handleCorners(bounds, pad)` (coins étendus du padding), `resolvePivot(bounds, handle, mode, pad)` (pivot = coin opposé en mode `'corner'`, centre en mode `'center'`), `scaleFactorFrom(pivot, startCorner, mouse)` (= dist(pivot,souris)/dist(pivot,coin), clampé). `Engine.hitSelectionHandle(x,y)` (hit-test 14px écran, via l'**OBB** `selection-box.ts`) ; session `beginSelectionScale(handle, pivotMode)` (capture pivot fixe + coin + facteur=1, pivots via `boxCenter`/`oppositeCorner`) / `updateSelectionScale(x,y)` (cumul multiplicatif autour du pivot, applique `shape.scale(delta, pivot)`) / `endSelectionScale()` → entrée d'historique `{type:'scale', ids, factor, pivot}` (undo = `scale(1/factor, pivot)`, exact car pivot fixe). Le **pivot est commutable** (coin opposé / centre) via le store `selectionPivotMode` — pas de raccourci clavier (cible tactile) ; piloté par le bouton `transform` de la barre (Phase 7 : tap = cycle pivot, icônes `pivot-corner`/`pivot-center`). Geste `NoteCanvas` : poignée prioritaire sur le déplacement (coins au bord de la bbox) ; curseurs `nwse-resize`/`nesw-resize`. `scale(factor, pivot)` est déjà implémenté sur toutes les shapes + `Group` (Phase 0/4). `handleCorners`/`resolvePivot` (AABB) de `selection-scale.ts` ne sont plus appelés par l'Engine (remplacés par l'OBB) mais restent utilisés par leurs tests ; `scaleFactorFrom` reste utilisé.

**Rotation (Phase / étape 8) :** les mêmes poignées de coin cyclent resize ↔ rotation via le toggle `selectionTransformMode` ('resize' | 'rotate', store). Représentation **hybride** : `rotate(angle, pivot)` tourne la géométrie réelle de la plupart des shapes ; seuls les widgets (`TextShape`/`GraphShape`) portent un champ `angle` sérialisé (`Rectangle` override `rotate`+`scale`). Module pur `src/core/selection-rotate.ts` : `rotatePoint(p, angle, pivot)`, `ROTATE_SNAP_STEP` (15°), `snapRotation(angle, dist, radius)` (accrochage « distance-gated » façon Tinkercad : libre loin du pivot, par paliers de 15° dans un disque `ROTATE_SNAP_PX = 60` px écran), `rotatedRectAABB`. Session `beginSelectionRotate(handle, pivotMode)` / `updateSelectionRotate(x,y)` (applique `shape.rotate(delta, pivot)`) / `endSelectionRotate()` → entrée d'historique `{type:'rotate', ids, angle, pivot}` (undo = `rotate(-angle, pivot)`). Visuel `_drawRotationGuide` : disque + traits tous les 15° + lecture d'angle en **sens trigonométrique** (Y écran inversé). Geste `NoteCanvas` : curseur `grab` en mode rotation. Bouton de bascule mode + pivot dans `SelectionToolbar.vue` (icônes `rotate-right`/`expand`).

**Panneau Navigation (Phase 6) :** `Sidebar/SidebarPanelNavigator.vue` remplace l'ancien `SidebarPanelHistory.vue` (supprimé). Arbre des éléments de premier niveau via le helper pur `src/core/navigator-rows.ts` (`buildNavigatorRows(shapes, expanded)` → lignes `{shape, depth, isGroup, childCount, parentId}`, ordre inverse, enfants insérés sous les groupes dépliés). État de dépliage local (`expanded: Set<id>`). Sélection **bidirectionnelle** : le panneau lit `store.selectedIds` pour l'état actif (canvas→panneau gratuit), et clique → `store.highlightShape`/`toggleInSelection` (Shift = multi). Sélection **premier niveau** : cliquer un enfant sélectionne son groupe parent. UX : chevron après le titre `Groupe (N)`, **double-clic** sur une ligne de groupe = plier/déplier (timer simple/double clic pour ne pas sélectionner), enfants indentés en lecture seule (pas d'œil/poubelle). Section « Navigation » (classe CSS `.sec-history` conservée). `NoteHistory.vue` autonome = legacy non monté. Boutons undo/redo dans la topbar du sidebar (provisoire).

**Z-order + refonte de la barre (Phase 7) :** réordonnancement des éléments de premier niveau (l'ordre de `_shapes` = ordre de dessin, **fin = premier plan** ; le navigateur l'affiche **inversé**). Helper pur `src/core/z-order.ts` : `reorder(ids, selected, op)` (`op` ∈ `front`/`forward`/`backward`/`back`) + `moveItem(ids, dragId, targetId, placeBefore)` (glisser). `Engine.reorderSelection(op)` (boutons) / `reorderTopLevel(orderedIds)` (glisser) — tous deux annulables via `bulk` (sélection inchangée, `selAfter = selBefore`) ; `_applyOrder(ids)` reconstruit `_shapes` à partir d'une permutation d'ids. **Navigateur** : poignée `grip` sur les lignes de premier niveau + glisser **pointer-based** (tactile, `touch-action:none`, `document.elementFromPoint` + `data-nav-id`/`data-nav-depth` pour la cible) avec indicateur de dépôt (`.nav-drop-before`/`.nav-drop-after`) ; conversion ordre d'affichage→dessin (`.reverse()`) avant `reorderTopLevel`. **Barre flottante refondue** `|transform|duplicate|delete|menu|` : `transform` = tap cycle le pivot ; `menu` = bottom-sheet (`Popover.vue`) avec z-order (4), grouper/dégrouper (contextuels) et couleur commune (réservée, étape 8). Icônes `z-front`/`z-forward`/`z-backward`/`z-back`/`grip`/`ellipsis`/`palette`. **Hors périmètre (étape 7b future)** : entrer/sortir d'un groupe par glisser.

**Édition de la sélection (2026-06-05) :** la barre devient `|mode|pivot|groupe*|duplicate|delete|menu|`. Le bouton **groupe** est intelligent (Grouper dès ≥2 éléments, Dégrouper si la sélection est exactement un groupe, masqué pour un objet unique non-groupe). Le `menu` (`Popover`) est restructuré : **en-tête** (libellé du type d'objet ou « N objets » + œil afficher/masquer + dupliquer + supprimer), **arrangement** z-order sur une ligne, puis le bloc `SelectionProperties.vue`. Ce bloc édite, selon le cas : objet unique → couleur + épaisseur + style de trait + (selon capacités) flèches/remplissage/secteur ; groupe ou multi → couleur + épaisseur + style + bouton Grouper/Dégrouper. Les valeurs hétérogènes s'affichent **indéterminées** (rien de surligné, slider neutre). Mécanique : `Engine.updateSelectionProps(patch)` applique le patch à toutes les **feuilles** (récursif dans les groupes) en **une** entrée d'historique `props` ; `setSelectionColor` y délègue. Lecture des valeurs communes : module pur `src/core/selection-props.ts` (`collectLeaves`, `commonProps`) exposé via `store.selectionCommon`/`selectedSingleShape`/`selectionAllHidden`. L'œil (`setSelectionHidden`) agit sur les ids de premier niveau, **non annulable** (comme `toggleVisibility`). Couleur/épaisseur réutilisent `ColorSelector`/`WidthSelector` ; styles de trait/flèche/remplissage réutilisent les classes `ToolOptions`. **Hors scope** : verrouillage des figures (aucune infra `locked` au niveau figure).

**LocalStorage :** sauvegarde automatique à chaque finalisation de shape (via `_commitCurrentShape`), `moveShape`, `duplicateShape`, `destroyById`. Rollback silencieux si erreur.

**Undo/Redo :** historique typé (`HistoryEntry` : `add` | `erase` | `bulk` | `move` | `scale` | `rotate` | `props`). `undo()` dépile `_history` et inverse l'entrée (retire la shape pour `'add'` ; restaure `before` pour `'erase'` ; `before`/`selBefore` pour `'bulk'` ; translate inverse + re-sélection pour `'move'` ; `scale(1/factor, pivot)` + re-sélection pour `'scale'` ; `rotate(-angle, pivot)` + re-sélection pour `'rotate'` ; `Object.assign(shape, before)` par changement + re-sélection pour `'props'`), puis l'empile sur `_redoStack`. `redo()` fait l'inverse. Undo/redo invalident `_selectionBoxKey` → l'OBB est recalculée en AABB. Toute nouvelle action vide `_redoStack`.

---

## 5. Layer (`src/core/Layer.ts`)

Wrapper `<canvas>` avec `position: absolute`, `pointerEvents: none`. Chaque layer possède `visible`, `opacity`, `locked`, `blendMode`. Méthodes : `resize(container)`, `clear()`, `exportPNG()`.

---

## 6. ShapeFactory (`src/core/ShapeFactory.ts`)

Factory statique. Génère les IDs `shape-N` (compteur statique).

| ToolType | Classe | Notes |
|---|---|---|
| pen, highlighter | `Stroke` | |
| eraser | — | **throw** : la gomme est destructive (gérée par `Engine.beginErase/eraseAt/endErase`), elle ne crée pas de shape |
| line | `Line` | droite infinie |
| segment | `Segment` | |
| vector | `Segment` | avec `arrowEnd: true` pré-appliqué |
| circle | `Circle` | mode via `config.toolMode ?? 'center-radius'` |
| rectangle | `Rectangle` | mode via `config.toolMode ?? '2pts'` |
| polygon | `Polygon` | |
| arc | `Arc` | 3 points (centre + 2 sur la circonférence) |
| text | `TextShape` | widget bounding-box |
| graph | `GraphShape` | widget bounding-box (graphique de fonctions) |

`fromJSON(data)` — désérialisation pour `loadLocal()`.

`getModes(tool): ToolMode[]` — retourne les modes disponibles pour un outil (`Rectangle.modes`, `Circle.modes`, ou `[]`).

---

## 7. Système de shapes (`src/shapes/`)

### Interface `Adaptable`

Contrat commun à toutes les shapes :
```typescript
id, tool, layer, color, hidden
draw(ctx)
translate(dx, dy)
scale(factor, pivot)            // mise à l'échelle uniforme autour d'un pivot
rotate(angle, pivot)            // rotation autour d'un pivot (radians)
hitTest(x, y, tolerance): boolean
intersectsRect(rect): boolean   // test « qui touche » (intersection, pas inclusion)
getSnapPoints(): SnapCandidate[]
getSegments(): Segment[]
getCircles(): CircleGeom[]
getBounds(): Bounds | null
toJSON(): any
```

**`scale` / `rotate` / `intersectsRect` (sélection rectangulaire, redimensionnement & rotation) :**
- `scale(factor, pivot)` — défaut dans `AbstractPointShape` (met `_points` + `width` à l'échelle autour du pivot, puis `_syncFromPoints()`) ; la mise à l'échelle uniforme préserve les directions, donc rayons et angles se recalculent correctement (Circle, Arc). `Stroke` a le sien (points + width). `Rectangle` override (agit sur `p1`/`p2`/`w` sans `_syncFromPoints`, pour ne pas ré-aplatir après rotation). `TextShape`/`GraphShape` overrident pour agir sur leurs champs canoniques (`fontSize`/`maxWidth`, `width`/`height`) sans corruption après rotation.
- `rotate(angle, pivot)` — défaut dans `AbstractPointShape` (tourne `_points` via `rotatePoint` + `_syncFromPoints()`, couvre Line/Segment/Polygon/Circle/Arc). `Stroke` a le sien (tourne ses points, préserve `t`/`pressure`). `Rectangle` override (tourne `p1`/`p2`/`_points`, `w` inchangé, sans `_syncFromPoints`). `Group` propage aux enfants avec le même pivot. `TextShape`/`GraphShape` accumulent un champ `angle` **sérialisé** (rendu via `translate`/`rotate`/`translate`, `getBounds`/`getSnapPoints`/`hitTest` tournés).
- `intersectsRect(rect)` — défaut dans `AbstractShape` (rejet par bounds, puis test des `getSegments()` contre le rectangle ; shapes sans segments mais bounds chevauchantes → `true`). `Circle` (recouvrement disque), `Arc` (polyligne échantillonnée via `rasterize`) et `Line` (droite/demi-droite infinie) overrident. `Stroke` teste tous ses points. Helpers purs dans `src/shapes/rect-intersect.ts` (`pointInRect`, `segmentIntersectsRect`, `circleIntersectsRect`).

### Contrat point-based unifié

Toutes les shapes (sauf Stroke) implémentent `PointBasedShape extends Adaptable` :
```typescript
readonly minPoints: number
readonly maxPoints: number     // Infinity pour Polygon
readonly points: ReadonlyArray<Point>
commitPoint(p: Point): void
previewWith(points: ReadonlyArray<Point>, cursor: Point): void
finalize(closed: boolean): void
```

Stroke (pen, highlighter) implémente `StrokeBasedShape extends Adaptable` :
```typescript
addPoint(p: StrokePoint): void
onEnd?(): void
```
(la gomme n'est plus une Stroke — voir §4 « Gomme destructive »)

Type guards : `isPointBased(shape)`, `isStrokeBased(shape)` — utilisés par l'Engine pour aiguiller la FSM.

### `AbstractShape` — base commune

Contient les champs partagés (`id`, `createdAt`, `tool`, `layer`, `color`, `width`, `hidden`, `arrowStart`, `arrowEnd`, `arrowStyle`, `lineStyle`, `fill`, `fillOpacity`) et la méthode statique `distToSegment()`.

Méthode `rasterize(step = 2): StrokePoint[]` — échantillonne la géométrie de la shape en une liste de StrokePoint. Implémentation par défaut : itère sur `getSegments()` et sample chaque segment à `step` px. Utilisée par la gomme destructive pour convertir une shape paramétrique en Stroke avant découpe. `Circle` et `Arc` overrident cette méthode pour échantillonner la courbe (Arc avec `sector=true` ajoute les deux rayons).

### `AbstractPointShape extends AbstractShape` — base point-based

Implémente `PointBasedShape`. Gère un tableau interne `_points: Point[]` et un flag `_isPreview: boolean` (true entre `previewWith()` et le prochain `commitPoint`/`finalize`). Les sous-classes déclarent `minPoints`/`maxPoints` et implémentent `_syncFromPoints()` qui met à jour les champs cache (`x1, y1, cx, cy, p1, p2, ...`) à partir de `this._points`.

`previewWith()` utilise un pattern save/restore : remplace temporairement `this._points` par `[...validated, cursor]`, appelle `_syncFromPoints()` pour rafraîchir la cache, puis restaure `this._points` au set validé. La cache reflète donc l'état preview, mais `this._points` reste authoritative.

### `AbstractWidgetShape extends AbstractPointShape` — widgets

Base pour les widgets à dialog (`TextShape`, `GraphShape`). `minPoints = maxPoints = 2` (bounding box). Ajoute `needsDialog: true`, `getDialogProps()`, `applyConfig(config)`, `hasSufficientSize()`.

### Capacités des shapes

Ces propriétés sont des **champs propres** (`readonly` sur l'instance), pas des getters de prototype — requis pour la réactivité Vue.

| Shape | `canHaveArrows` | `canBeFilled` |
|---|---|---|
| `AbstractShape` (base) | `false` | `false` |
| `Stroke` (pen, highlighter) | `false` | — |
| `Line` | `false` | — |
| `Segment` | `true` | — |
| `Circle` | — | `true` |
| `Rectangle` | — | `true` |
| `Polygon` | — | `true` |
| `Arc` | `true` | `true` |
| `TextShape` | `false` | `false` |
| `GraphShape` | `false` | `false` |

### Shapes concrètes

**`Stroke`** (pen, highlighter) — `StrokeBasedShape`
- `points: StrokePoint[]` ; ajout via `addPoint(p)` ; hook optionnel `onEnd()`
- Si `bezier=true` : filtre de distance min 1.2px + moving average (fenêtre 3) + rendu Catmull-Rom avec points fantômes
- Si `bezier=false` : polyligne stricte (pas de lissage) — utilisé pour les sous-strokes issus de la gomme et pour les shapes paramétriques converties via `rasterize`
- Cache `_cachedPts` invalidé à chaque `addPoint` / `translate`
- Highlighter : `globalAlpha = 0.2`
- Snap points : premier + dernier point ; Segments : toutes les 5 paires
- Gomme destructive (`eraseInCircle`, statics `densify` / `simplify`) — voir bloc dédié ci-dessous

**Gomme destructive sur Stroke :**
- `eraseInCircle(cx, cy, r): Stroke[] | null` — retourne `null` si aucun point n'est dans le cercle (no-op), sinon la liste des sous-Strokes restants (peut être vide = tout effacé). Bounding-box vs cercle en early-out. Densifie les points à `step ≤ r/2` pour capturer les segments qui traversent le cercle sans extrémité dedans. Chaque sous-stroke est simplifié (Douglas-Peucker, tol 0.5). Les flèches `arrowStart`/`arrowEnd` sont conservées uniquement sur les sous-strokes contenant l'extrémité d'origine correspondante
- `static densify(points, step)` — insère des points intermédiaires pour qu'aucun segment ne dépasse `step` (interpolation linéaire de `t`, `pressure=0`)
- `static simplify(points, tolerance)` — Douglas-Peucker itératif, préserve les extrémités, retire les points colinéaires

**`Line`** — droite infinie. `minPoints = maxPoints = 2`
- Rendu coupé aux bords canvas (intersection ray-canvas)
- Cache : `x1, y1, x2, y2`
- Snap points : `x1,y1` et `x2,y2`

**`Segment`** — segment fini. `minPoints = maxPoints = 2`
- Cache : `x1, y1, x2, y2`
- Snap points : endpoints + midpoint

**`Circle`** — deux modes
- Cache : `cx, cy, radius` (format commun aux deux modes)
- Mode `'center-radius'` (défaut) : `minPoints = maxPoints = 2` — p0=centre, p1=rayon
- Mode `'3pts'` : `minPoints = maxPoints = 3` — circumcercle des 3 points (`_circumcircle()`). Phase 1 (1 validé + curseur) affiche un segment pointillé p0→p1 via la cache `_segEnd`
- `static modes: ToolMode[]` = `[{id:'center-radius', icon:'circle'}, {id:'3pts', icon:'circle-3pts'}]`
- Snap points : centre + 4 cardinaux (N/S/E/W)

**`Rectangle`** — parallélogramme aligné sur une arête, deux modes
- Cache : `p1, p2` (arête), `w` (largeur perpendiculaire signée)
- Mode `'2pts'` (défaut) : `minPoints = maxPoints = 2` — rectangle axis-aligned (p2.y forcé à p1.y, w = pts[1].y - p1.y signé)
- Mode `'3pts'` : `minPoints = maxPoints = 3` — phase 1 (segment p1→p2) puis 3e point pour la largeur. Discriminateur de phase dans `draw` : `Math.abs(this.w) < 0.01`
- `static modes: ToolMode[]` = `[{id:'2pts', icon:'tool-rect-2pts'}, {id:'3pts', icon:'tool-rect-3pts'}]`
- `getCorners()` retourne 4 coins

**`Arc`** — arc de cercle (3 points). `minPoints = maxPoints = 3`
- Cache : `cx, cy, radius, startAngle, endAngle, sector`
- p0=centre, p1 fixe `startAngle`, p2 fixe `endAngle` et `radius` (= distance centre↔p2)
- Phase 1 (centre + curseur) affiche un segment pointillé via `_segEnd`
- Supporte `arrowStart`/`arrowEnd` (tangentes) et `sector` (côtés du secteur)
- Snap points : centre + 2 endpoints + midpoint d'arc

**`Polygon`** — ligne brisée fermée ou ouverte. `minPoints = 3`, `maxPoints = Infinity`
- Cache : `closed: boolean`, `_cursorPos: Point | null` (curseur de preview)
- `finalize(closed)` pose `this.closed`. Le clic sur le 1er point validé (≥ minPoints) ferme via `Engine.pointerDown` → `finalize(true)` ; clic sur le dernier point → `finalize(false)`
- Pointillés de preview rendus uniquement si `_isPreview` (effacés après finalisation)
- Snap points : tous les sommets (corner) + midpoints des arêtes

**`TextShape`** — widget zone de texte avec rendu LaTeX/MathJax. `minPoints = maxPoints = 2`
- Cache : `x, y, source, fontSize, fontFamily, maxWidth`, `angle` (sérialisé, rotation du widget)
- `source` : texte brut + LaTeX inline (`$...$`) et display (`$$...$$`)
- `scheduleRender()` : rendu async via `parseContent` → `renderParagraphs` → cache `_renderedLines`
- `_syncFromPoints()` : `x, y = pts[0]` ; `maxWidth = |pts[1].x - pts[0].x|`
- Pendant le drag : rectangle en pointillés (placeholder) ; après confirmation du dialog : texte rendu
- Édition : `TextEditDialog.vue` s'ouvre via double-clic sur la shape (existante) ou au pointerup final lors de la création (engine retourne `'dialog'`)
- Snap points : 4 coins + centre de la bounding box
- `isEmpty()` : `source.trim() === ''`
- `static redrawCallback` : injecté par l'Engine/NoteCanvas pour déclencher un re-rendu après le rendu async

**`GraphShape`** — widget graphique de fonctions. `minPoints = maxPoints = 2`
- Cache : `_cfg: GraphConfig` (x, y, width, height, xMin/xMax/yMin/yMax, orthonormal, showGrid, labelMode, functions), `angle` (sérialisé, rotation du widget)
- `_syncFromPoints()` : x, y au coin haut-gauche, width/height depuis le 2e point (avec inversion si drag vers haut-gauche)
- Édition via `GraphEditDialog.vue`
- Rendu : grille + axes + labels + tracé des fonctions (`mathjs`)

### Système de modes d'outils

Certaines shapes exposent plusieurs modes de dessin (ex : Rectangle 2pts/3pts, Circle center-radius/3pts). Le mécanisme est entièrement générique.

**Côté shape** — chaque shape avec modes déclare :
```typescript
static readonly modes: ToolMode[] = [
  { id: 'mode-a', icon: 'icon-key-a' },
  { id: 'mode-b', icon: 'icon-key-b' },
]
```
Le constructeur accepte un paramètre `mode` qui détermine `minPoints`/`maxPoints` et la logique de `_syncFromPoints`.

**Côté factory** — `ShapeFactory.getModes(tool)` retourne `Shape.modes` ou `[]`.

**Côté store** — `setToolMode(tool, modeId)` fixe un mode précis (et sélectionne l'outil si besoin). `selectTool(tool)` retourne si l'outil est déjà actif : il n'y a plus de cycle de mode.

**Côté UI** — `ToolSelector.vue` appelle `ShapeFactory.getModes(tool)` pour choisir l'icône (mode courant). Le re-tap d'un outil **actif** ouvre le **tiroir de config** (`store.toolConfigOpen`) ; le mode s'y choisit (boutons de variante dans `NoteTools.vue`). Plus de badge `+` ni de cycle au re-tap.

**Côté NoteCanvas** — `beginDraw()` reçoit `toolMode: store.tool.toolModes[tool]` ; un watch sur `toolModes` appelle `engine.cancelDraw()` lors d'un changement de mode.

**Pour ajouter un mode à un outil existant :**
1. Ajouter `{ id, icon }` dans `static modes` de la shape
2. Enregistrer dans `ShapeFactory.getModes()`
3. Ajouter l'icône dans `src/vue/icons.ts`
4. Le store, NoteCanvas et ToolSelector fonctionnent sans modification

---

## 8. Système de snap (`src/snap/`)

### `SnapManager`

À chaque update, collecte la géométrie de toutes les shapes (via `SnapWorkerClient` — web worker), puis essaie les stratégies par ordre de priorité décroissante.

**Stratégies actives :**

| Stratégie | Priorité | Comportement |
|---|---|---|
| `PointSnap` | 20 | snap sur endpoints/centres/coins |
| `GridSnap` | 10 | arrondi sur grille (désactivé par défaut) |
| `MidpointSnap` | 5 | snap sur milieux de segments |

**Stratégies stub (non implémentées) :** `AngleSnap`, `AxisSnap`, `IntersectionSnap`, `ProjectionSnap`

Filtre optionnel par `activeLayer` — snaps cross-layer possibles si `layer = null`.

### `SnapWorkerClient` + `snap.worker.ts`

La collecte de géométrie depuis toutes les shapes est déléguée à un Web Worker (`src/snap/snap.worker.ts`) via `SnapWorkerClient`. L'Engine marque la géométrie "dirty" à chaque modification, déclenche un recalcul async, et met en cache `_cachedGeometry` jusqu'au prochain changement.

### `SpatialIndex`

Hash spatial 100px/cellule. Stocke `snapPoints[]`, `segments[]`, `circles[]` par cellule. Méthode `query(x, y)` retourne la cellule contenant le point.

### Feedback visuel

`SnapRenderer` dessine sur l'overlay :
- `point` → cercle
- `midpoint` → croix
- `grid` → carré 8×8

---

## 9. Système d'icônes

### `src/vue/icons.ts`

Catalogue centralisé de toutes les icônes FontAwesome utilisées dans l'UI. Chaque entrée :

```typescript
interface IconDef { viewBox: string; content: string }
export const ICONS: Record<string, IconDef> = { ... }
```

Le `content` est le SVG path brut copié depuis FontAwesome (pas de dépendance npm). **Pour ajouter une icône** : copier le SVG FontAwesome (viewBox + `<path d="..."/>`) et l'ajouter dans ce fichier.

**Clés disponibles :** `hand-pointer`, `hand`, `tool-text`, `arrow-pointer`, `pen-nib`, `highlighter`, `eraser`, `arrows-up-down-left-right`, `draw-polygon`, `rotate-left`, `rotate-right`, `chevron-right/left/up/down`, `xmark`, `magnifying-glass-plus/minus`, `expand`, `compress`, `page-portrait`, `page-landscape`, `arrow-left/right`, `play`, `angle-right`, `eye`, `eye-slash`, `trash-can`, `clone`, `group`, `ungroup`, `pivot-corner`, `pivot-center`, `z-front`, `z-forward`, `z-backward`, `z-back`, `grip`, `ellipsis`, `palette`, `circle`, `square`, `file-arrow-down`, `tool-line`, `tool-line-ray`, `tool-segment`, `tool-segment-cv`, `tool-vector`, `tool-rect-2pts`, `tool-rect-3pts`, `circle-3pts`, `arc`, `tool-graph`, `bg-grid`, `bg-hex`, `bg-line`.

### `src/vue/components/PiIcon.vue`

```vue
<PiIcon icon="nom-de-licone" />
```

Rendu SVG inline via `v-html` depuis `ICONS[props.icon]`. L'icône hérite de `fill="currentColor"` → contrôlée par CSS `color`.

### `ToolSelector.vue` — `TOOL_ICON`

Mappe chaque `ToolType` à un nom d'icône. **À mettre à jour** lors de l'ajout d'un outil.

---

## 10. Store Pinia (`src/store/useNoteStore.ts`)

PiNote utilise Pinia pour centraliser tout l'état UI. Le store est instancié dans `NoteCanvas.vue` et accessible dans tous les composants enfants via `useNoteStore()` sans prop drilling.

**Initialisation library-safe** dans `NoteCanvas.vue` :
```ts
if (!getActivePinia()) setActivePinia(createPinia())
const store = useNoteStore()
```
Si l'app hôte a déjà un Pinia actif, on le réutilise. Sinon on en crée un local.

**État du store :**

| Clé | Type | Description |
|---|---|---|
| `engine` | `shallowRef<Engine \| null>` | Référence à l'Engine, initialisée par NoteCanvas après `onMounted` |
| `tool` | `reactive<ToolConfig>` | Outil actif (tool, color, width, layer, bezier) |
| `toolMemory` | `reactive<ToolMemory>` | Mémoire couleur/largeur par outil |
| `shapes` | `ref<Adaptable[]>` | Formes persistées (miroir de `engine._shapes`) |
| `selectedShapeId` | `ref<string \| null>` | Shape unique sélectionnée (= l'id si la sélection en contient un seul) |
| `selectedIds` | `ref<string[]>` | Sélection multiple (ids de premier niveau) |
| `selectionBounds` | `ref<Bounds \| null>` | AABB englobante de l'OBB de sélection (positionne la barre flottante) |
| `selectionInteracting` | `ref<boolean>` | Vrai pendant un glissé (masque la barre flottante) |
| `selectionHasGroup` | `ref<boolean>` | Vrai si la sélection contient ≥ 1 groupe (active dégrouper) |
| `selectionTransformMode` | `ref<'resize' \| 'rotate'>` | Type de transformation des poignées de coin |
| `selectionPivotMode` | `ref<'corner' \| 'center'>` | Pivot du redimensionnement/rotation |
| `selectionCommon` | `computed<EditableProps>` | Valeur commune (ou indéterminée) des propriétés des feuilles sélectionnées |
| `selectedSingleShape` | `computed<Adaptable \| null>` | La shape si sélection unique non-groupe (lecture des capacités) |
| `selectionAllHidden` | `computed<boolean>` | Vrai si toutes les shapes de premier niveau sélectionnées sont masquées |
| `canUndo / canRedo` | `ref<boolean>` | État de la pile undo/redo |
| `layers` | `ref<LayerName[]>` | Noms des calques |
| `backgroundState` | `ref<BackgroundState>` | Config du fond courant |
| `title` | `ref<string>` | Titre du canvas |
| `snapGrid` | `reactive<{enabled, size}>` | Config snap grille |
| `sidebarOpen` | `ref<boolean>` | Visibilité du sidebar |
| `lastSecondaryTool` | `ref<ToolType>` | Dernier outil hors rangée principale (forme non-segment / widget) ; alimente le slot « dernier outil » du dock. Défaut `circle` |
| `toolConfigOpen` | `ref<boolean>` | Tiroir de config de l'outil actif (modes / options / calque), ouvert au re-tap |
| `dockDensity` | `ref<0\|1\|2>` | Palier de hauteur du dock : 0 = base · 1 = + ligne maths · 2 = + ligne widgets (persisté `pi_note_dock_density`) |

**Actions principales :**
- `syncFromEngine()` — resynchronise `shapes`, `canUndo`, `canRedo` depuis l'engine
- `selectTool(tool)` — change d'outil en sauvegardant la mémoire couleur/largeur ; mémorise `lastSecondaryTool` (si hors rangée principale) ; ferme le tiroir config. Le re-tap (outil déjà actif) ouvre le tiroir config côté UI
- `setToolMode(tool, modeId)` — fixe le mode d'un outil (sélectionne l'outil si besoin)
- `cycleDockDensity()` / `setDockDensity(d)` — règle le palier de hauteur du dock (poignée glissable), borné et persisté
- `setToolColor(c)` / `setToolWidth(w)` — met à jour et mémorise
- `undo()` / `redo()` / `clearAll()`
- `destroyShape(id)` / `toggleShapeVisibility(id)` / `highlightShape(id|null)`
- **Sélection :** `selectMany(ids)` / `toggleInSelection(id)` / `clearSelection()` / `syncSelectionFromEngine()` / `refreshSelectionBounds()` (lit `engine.getSelectionBoxAABB()`) ; `deleteSelection()` / `duplicateSelection()` / `groupSelection()` / `ungroupSelection()` / `reorderSelection(op)` ; `setSelectionColor(color)` (recolore le lot, annulable) ; `updateSelectionProps(patch)` (édite couleur/épaisseur/style/… du lot, annulable en une entrée `props`) ; `setSelectionVisibility(hidden)` (œil, non annulable) ; `setSelectionTransformMode(mode)` / `toggleSelectionTransformMode()` / `toggleSelectionPivotMode()`
- `updateShapeProps(id, patch)` — patch d'une shape existante
- `toggleLayerVisibility(name)`
- `setBackground(state)` / `setTitle(v)` / `setSnapGrid(state)`
- `exportPNG(format)` — téléchargement PNG (screen / a4-portrait / a4-landscape / a4-auto)
- `exportJSON()` / `importJSON(file)` — sauvegarde/chargement fichier JSON
- `zoomIn()` / `zoomOut()` / `resetView()` / `fitView()` / `setZoom(scale)` / `toggleFitReset()` — délégués à `useCanvasTransform` via `registerZoom()`. `viewScale` (ref) reflète l'échelle courante (synchronisée par NoteCanvas). `toggleFitReset()` : si ~100 % → `fitView`, sinon `resetView`
- `pageFormat` (ref) / `setPageFormat(format)` — format de page (guide A4). `setPageFormat` est un toggle (re-sélectionner le format actif → `none`) ; recadre la vue sur la page via `fitPage` quand activé. Mémorisé par page (lu dans `_syncEngineState`)
- **Multi-page :** `initSession()` · `createPage(name?)` · `switchPage(id)` · `deletePage(id)` · `renamePage(id, name)` · `dismissExpiredPages()`
- **Multi-page PDF :** `appendPdfPages(pdfId, count, baseName)` · `setPdfReference(pageId, pdfId, index)` · `newDocument()`
- **Sync distante :** `syncRemote()` — POST vers `remoteUrl`

**État multi-page :**
- `currentPageId` / `pages: PageEntry[]` — liste `{id, name, updatedAt}`
- `expiredPages: PageEntry[]` — pages non modifiées depuis > 30 jours
- `remoteUrl` / `syncStatus: 'idle'|'syncing'|'ok'|'error'`

**localStorage multi-page :**
- Index : `pi_note_index` = `PageEntry[]`
- Par page : `pi_note_draft_<id>`
- Page courante : `pi_note_current`
- Migration automatique depuis l'ancien `pi_note_draft` (copié vers `pi_note_draft_default`)
- `initSession()` doit être appelé depuis `NoteCanvas.vue` après `store.engine = engine`

---

## 11. Store Pinia (`src/store/usePdfStore.ts`)

Gère le cycle de vie des PDFs importés comme référence.

- `importPdf(file)` — importe un PDF, le stocke dans IndexedDB via `PdfStorage`
- `renderPageForCurrentPage()` — rendu de la page PDF courante → `ImageBitmap` → `engine.setReferenceBitmap()`
- `getThumbnail(pdfId, pageIndex)` / `ensureThumbnail(...)` — cache de miniatures
- `getPdfCanvasSize(pdfId, pageIndex)` — dimensions de la page PDF
- `clearReference()` / `clearCacheForPdf(pdfId)`

**Services associés (`src/services/`) :**
- `PdfRenderer.ts` — rendu d'une page PDF en `ImageBitmap` (via `pdf.js`)
- `PdfStorage.ts` — stockage des fichiers PDF dans IndexedDB
- `PdfThumbnailDb.ts` — cache des miniatures en IndexedDB
- `PageExporter.ts` — export PNG de pages (screen / A4)

---

## 12. Configuration globale (`src/config/PiNoteConfig.ts`)

```typescript
interface PiNoteConfig {
  backendUrl: string | false     // `false` = mode local (pas de sync distante)
  storageRetentionDays: number   // défaut: 30
  appTitle: string               // défaut: 'PiNote'
  theme: 'light' | 'dark'
  defaults: {
    tool: ToolType               // défaut: 'pen'
    color: string                // défaut: '#000000'
    width: number                // défaut: 2
    background: Partial<BackgroundState>
    snapEnabled: boolean         // défaut: false
    snapSize: number             // défaut: 80
    bezier: boolean              // défaut: true
  }
  colorPresets: { value: string; label: string }[]
  maxPages: number               // défaut: 0 = illimité
  debug: {
    pointerHud: boolean          // défaut: false — HUD de debug pointer events (cf. §18)
    showPoints: boolean          // défaut: false — point rose sur chaque point brut d'un Stroke
  }
  pointerThresholds: {
    penMaxArea: number           // défaut: 10  — aire ≤ → kind 'pen'
    palmMinArea: number          // défaut: 400 — aire > → kind 'palm'
    palmEraserScale: number      // défaut: 2   — multiplicateur diamètre équivalent → largeur gomme
    palmEraserMinWidth: number   // défaut: 30
    palmEraserMaxWidth: number   // défaut: 200
  }
}
```

---

## 13. Vue layer (`src/vue/`)

### Organisation des composants

Les composants sont organisés en sous-dossiers par domaine dans `src/vue/components/` :

| Dossier | Contenu |
|---|---|
| `Sidebar/` | Composants de la barre latérale : `NoteSidebar`, `SidebarPanelNavigator`, `SidebarPanelCanvas`, `SidebarPanelLayers` |
| `Widget/` | Dialogues et sous-composants des widgets : `WidgetDialog`, `GraphEditDialog`, `GraphPanel`, `TextEditDialog` |
| `controls/` | Sélecteurs de contrôle réutilisables : `ToolSelector`, `ColorSelector`, `WidthSelector`, `LayerSelector` |
| (racine) | Composants isolés et pages : `PiIcon`, `ToolHint`, `UtilityMenu`, `PageCard`, `PagePreview`, `PagesDialog`, `ZoomControls`, `ColorRibbon`, `ColorPalette`, `ToolSettingsPanel`, `SelectionToolbar`, `SelectionProperties`, `Popover` |

### `NoteCanvas.vue`

**Props :** `background`, `snapGridSize`, `snapGridEnabled`
**Emits :** `tool-change`
**Expose :** `engine` (accès direct à l'instance Engine)

Initialise le store, crée l'Engine, enregistre les fonctions de zoom. Contient uniquement la logique de dessin (pointer events) — plus aucun prop/emit vers les composants enfants.

**Flux events :**
```
pointerdown → onPointerDown
pointermove → onPointerMove
pointerup   → onPointerUp
pointerleave/cancel → onPointerUp
```

**FSM unifiée** (toutes les shapes sauf Stroke et eraser) :
- 1er `pointerdown` sur canvas vide d'outil → `engine.beginDraw(...)` puis `engine.pointerDown(x, y)` qui commit le 1er point
- `pointerdown` suivants → set un pending point (preview)
- `pointermove` → met à jour le pending + preview
- `pointerup` → commit le pending si présent ; finalize si `maxPoints` atteint
- Hit-test sur 1er/dernier point validé (≥ minPoints) au pointerdown → `finalize(closed=true|false)` (utilisé par Polygon ; sans effet visible pour les shapes à `minPoints == maxPoints`)
- Tablette : 1 drag = 2 points (down=p0, up=p1). Souris : N clics = N points
- Stroke (pen, highlighter) : flux continu (pointerdown=beginDraw+addPoint, pointermove=addPoint, pointerup=endShape)
- **Gomme** (hors FSM) : flag local `isErasing`. `pointerdown` (outil résolu = eraser) → `engine.beginErase(layer)` + `eraseAt`, return immédiat. `pointermove` → `eraseAt`. `pointerup` → `endErase` + `store.syncFromEngine()`. Escape / changement d'outil / multi-touch nettoient aussi la session
- Widget (text, graph) : `pointerUp` retourne `'dialog'` à la fin → `openWidgetDialog()` ouvre le composant approprié, puis `commitWidget()` appelle `engine.finalizeWidget()`
- `Esc` (window keydown) → `engine.cancelDraw()`
- Watch `store.tool.tool` / `store.tool.toolModes` → `engine.cancelDraw()` à tout changement
- `touchstart` ≥ 2 doigts → `engine.cancelDraw()` (laisse passer le pinch-zoom)
- Curseur réactif : `pointer` sur 1er/dernier point validé pendant un dessin
- Édition d'un widget existant : double-clic sur la shape ouvre son dialog
- Select : clic/Shift+clic/marquee + déplacement du lot (glisser dans la bbox) + redimensionnement/rotation (poignées de coin de l'OBB, mode + pivot commutables) ; actions via la barre flottante

**Composable :** `useCanvasTransform` — zoom/pan souris + touch (pinch)

### `NoteTools.vue` — dock « tableau blanc d'abord »

Dock unique en bas d'écran (spec `.claude/docs/specs/2026-06-14-dock-refonte-tableau-blanc-design.md`). Branché directement sur le store. Structure de haut en bas : **poignée · bandeau couleur (`ColorRibbon`, toujours visible) · rangée principale · ligne maths · ligne widgets**.

**Rangée principale.** `select move erase ‖ pen highlight ‖ segment lastUsed ‖ WIDTH ‖ undo redo zoom menu`. `segment` est l'emplacement fixe ; `lastUsed` (slot dynamique) affiche `store.lastSecondaryTool`. `WIDTH` = jauge d'épaisseur (cf. `WidthSelector`). `zoom`/`menu` ouvrent des popovers (`ZoomControls` / la sidebar).

**Axe largeur (repli automatique).** Écouteur `window.resize`/`orientationchange` ; la rangée principale est `overflow:hidden` et mesurée (`scrollWidth > clientWidth`) en repartant du tout-déplié. Le helper pur `dockCollapse(level)` (`@core/dock-tools`) pilote `collapseLevel` 0→7 : niveau 1 = WIDTH perd son caret `▾` ; niveaux suivants = débordement dans le popover « outils » selon `OVERFLOW_ORDER` = `lastUsed → zoom → redo → move → highlighter → eraser`. Restent toujours `select · pen · segment · WIDTH · undo · menu`.

**Axe densité (manuel) — paliers.** Une **poignée** sur le bord supérieur (overlay, `ns-resize`) règle `store.dockDensity` : glisser haut/bas (`setDockDensity`) ou tap (`cycleDockDensity`). Palier 0 = base ; 1 révèle la **ligne maths** (`SHAPE_TOOLS`) ; 2 révèle la **ligne widgets** (`WIDGET_TOOLS`).

**Tiroir de config (re-tap).** `Popover` lié à `store.toolConfigOpen` : variante/mode (`ShapeFactory.getModes` + `setToolMode`), options de tracé (`ToolOptions`), calque (`LayerSelector`). Couleur (bandeau) et épaisseur (WIDTH) en sont exclues.

### `NoteSidebar.vue`

Shell accordéon : topbar + actions Fichier (Nouveau / Ouvrir / Enregistrer) + sections dépliables. Les sections à panel dédié délèguent à un composant ; Exporter est inline. (Le zoom est dans la rangée principale du dock, via un popover.)

| Section | Source | Contenu |
|---|---|---|
| Exporter | inline | PNG écran / A4 (auto, portrait, paysage) + bascule aperçu de page |
| Document | `Sidebar/SidebarPanelCanvas.vue` | Titre, fond, snap |
| Calques | `Sidebar/SidebarPanelLayers.vue` | Visibilité et opacité des calques |
| Navigation | `Sidebar/SidebarPanelNavigator.vue` | Arbre des formes (groupes dépliables), sync sélection bidirectionnelle, œil/suppr (remplace l'ancien `SidebarPanelHistory`) |

Il n'y a plus de panneau « Propriétés » dans le sidebar (refonte canvas-first) : l'édition des propriétés d'une shape passe désormais par la barre flottante de sélection (cf. « Édition de la sélection »). Tous les panels lisent et écrivent le store directement — aucun prop ni emit.

### `NoteHistory.vue`

Composant autonome (non utilisé dans `NoteCanvas`). Panel fixe haut-droite, rétractable. Conservé pour usage externe éventuel.

### Sub-components

| Composant | Dossier | Rôle |
|---|---|---|
| `ToolSelector` | `controls/` | Grille d'outils avec icônes SVG via `PiIcon` |
| `ColorSelector` | `controls/` | Palette + picker custom (`input[type=color]`) |
| `WidthSelector` | `controls/` | Jauge d'épaisseur cumulative 1×3 (fin/normal/large) + slider optionnel. Préréglages via `@core/tool-widths`. Utilisé par le dock et `SelectionProperties` |
| `LayerSelector` | `controls/` | Sélecteur MAIN / LAYER |
| `SelectionToolbar` | (racine) | Barre flottante de sélection (mode/pivot/groupe/dupliquer/supprimer/menu) |
| `SelectionProperties` | (racine) | Bloc d'édition des propriétés de la sélection (objet/groupe/multi) dans le popover |
| `GraphEditDialog` | `Widget/` | Dialogue d'édition de graphique |
| `TextEditDialog` | `Widget/` | Dialogue d'édition de texte LaTeX |
| `WidgetDialog` | `Widget/` | Conteneur générique pour dialogues de widget |
| `GraphPanel` | `Widget/` | Panneau de configuration graphique (sous-composant) |
| `ZoomControls` | — | Slider de zoom + %, fit/reset — popover zoom du dock |
| `ColorRibbon` | — | Ruban couleur (bases + custom + palette) : bandeau couleur du dock (toujours visible) |
| `ToolHint` | — | Indice contextuel (raccourcis clavier par outil) |
| `PiIcon` | — | Rendu SVG inline depuis `icons.ts` |
| `PagesDialog` | — | Dialogue de gestion multi-page |
| `PageCard` | — | Carte d'une page dans le dialogue |
| `PagePreview` | — | Miniature d'une page |

### `NotePreview.vue`

Vue lecture seule. Désérialise via `ShapeFactory.fromJSON`, zoom/pan mais pas d'édition.

---

## 14. Composable `useCanvasTransform`

- **Transform state :** `{x, y, scale}` — scale clampé 0.1–10
- `zoomIn/Out` : × 1.15 / × 0.85 centré sur canvas
- `zoomAt(pivotX, pivotY, factor)` : zoom avec pivot (wheel)
- `zoomTo(scale)` : zoom absolu vers une échelle cible, centré canvas (utilisé par le slider)
- `fitBounds(bounds)` : recadre la vue sur un rectangle monde + padding (base de `fitView` et du recadrage A4)
- `fitView(shapes)` : bounding box de toutes les shapes → `fitBounds`
- `resetView()` : `{x:0, y:0, scale:1}`
- Touch : 1 doigt = pan, 2 doigts = pinch-zoom

---

## 15. Background (`src/core/helper.ts`)

| Fonction | Mode |
|---|---|
| `drawGrid` | grille carrée, support major lines |
| `drawRuled` | lignes horizontales (papier réglé) |
| `drawHex` | grille hexagonale (`pointy` ou `flat`) |

---

## 16. CSS — règles de style pour les composants Vue

**Source unique :** `src/styles/pi-note.css` — compilé par Vite en `dist/pi-note.css`. C'est l'**unique endroit** où ajouter des styles. La bibliothèque étant portable sur d'autres frameworks que Vue, **aucun style ne doit vivre dans les composants**.

**Règles absolues :**
- **Zéro `<style>` dans les fichiers `.vue`** — ni `scoped`, ni global. Tout style va dans `src/styles/pi-note.css`.
- **Toujours utiliser les classes existantes en priorité** avant d'en créer une nouvelle.
- Si une classe manque vraiment, l'ajouter dans `src/styles/pi-note.css` avec un commentaire de section.
- Les variables CSS (`--pn-*`) sont disponibles partout : `--pn-primary`, `--pn-border`, `--pn-text`, `--pn-bg`, etc.

**Classes réutilisables clés :**

| Classe | Usage |
|---|---|
| `.h-row` / `.h-row.active` | Ligne de liste avec état actif (fond bleu clair + bordure gauche) |
| `.h-label` / `.h-label.hidden` | Libellé de ligne (barré + opacité si `.hidden`) |
| `.h-color` | Pastille couleur 10×10px |
| `.btn-icon` / `.btn-icon.del` | Bouton icône discret (emoji/icon), rouge au hover pour `.del` |
| `.msg-empty` | Message "vide" en italique grisé |
| `.history-body` | Conteneur scrollable pour liste de lignes |
| `.btn` / `.btn-active` / `.btn-ghost` / `.btn-sm` / `.btn-danger` | Boutons génériques |
| `.sec-header` / `.sec-title` / `.chevron` / `.chevron.open` | Accordéon sidebar |
| `.text-edit-overlay` | Textarea overlay édition texte (positionnée en absolu sur le canvas) |

---

## 17. Règles de conduite

- **Pas de snap** pendant le tracé pour `pen`, `highlighter`, `text` ; pas de hover-snap pour `eraser`, `move`, `select` en plus
- **Snaps cross-layer** autorisés si `layer = null`
- **BACKGROUND** : jamais de transform canvas
- **Undo/Redo** : historique typé (`add` | `erase` | `bulk` | `move` | `scale` | `rotate` | `props`), toute nouvelle action vide le redo
- **IDs** : compteur statique `ShapeFactory`, format `shape-N` — ne pas manuellement assigner sauf pour `fromJSON`
- **Cache Stroke** : invalider via `addPoint` ou `translate`, jamais manuellement
- **localStorage** clé par page `'pi_note_draft_<pageId>'`, index `'pi_note_index'` — rollback silencieux
- **shallowRef** pour Engine dans NoteCanvas (éviter la réactivité profonde)
- **Handles** : toujours en coordonnées monde, hit radius = 14px écran
- **`canHaveArrows` / `canBeFilled`** : toujours déclarés comme `readonly` sur l'instance (pas de getter de prototype) — requis pour que Vue les détecte dans `SelectionProperties`
- **Pinia** : le store est initialisé dans `NoteCanvas.vue`. Tous les composants enfants appellent `useNoteStore()` sans argument — aucun prop drilling.
- **Store en priorité** : dans les composants Vue de PiNote, toujours préférer `useNoteStore()` pour lire et écrire l'état partagé. Éviter les props et emits sauf pour des données vraiment locales au composant. Exemple : `ToolSelector` lit `store.tool.tool` et appelle `store.selectTool()` directement — pas de `modelValue` ni `@update`.

---

## 18. Détection de paume → gomme automatique

Quand un pointer qui démarre un trait est classé `palm` (ou signalé matériellement comme effaceur), il est routé vers la **gomme destructive** (`Engine.beginErase` / `eraseAt` / `endErase`) avec une largeur calibrée sur l'aire de contact, **sans modifier `store.tool.tool`**. L'outil sélectionné par l'utilisateur reste intact. La gomme découpe les Strokes touchés et rasterise les shapes paramétriques touchées avant découpe (cf. §7).

### Deux déclencheurs

1. **Classification par aire** (`PointerClassifier`) — kind = `palm` quand `width × height > palmMinArea` (défaut 400 px²). Fonctionne pour le tactile capacitif standard.
2. **Signal matériel** — `event.button === 5` (Pen Eraser du spec Pointer Events). Utilisé par les TV/tableaux interactifs (SMART, Promethean…) qui détectent la paume au niveau driver et la signalent comme l'effaceur d'un stylet. Plus fiable que l'aire.

Les deux déclencheurs sont gated par `store.palmDetectionEnabled` (toggle persistant dans localStorage, exposé dans `PointerStatus.vue`).

### Calibration

Largeur de la gomme = `clamp(2 × √(area / π) × palmEraserScale, palmEraserMinWidth, palmEraserMaxWidth)`. Défauts : scale 2, min 30, max 200. Aire réelle utilisée quand `PointerInfo` est disponible ; fallback 1000 px² pour les déclencheurs sans info (Shift+souris dev).

### Routage

Le test de paume est appliqué côté Vue dans `NoteCanvas.startNewShape(pointerId)` et `resolveToolForPointer(pointerId)`. **L'Engine reste agnostique** — la sémantique "paume = gomme" est une règle UX, pas de rendu. La décision est **figée à `pointerdown`** : `event.button === 5` et la classification du pointer au moment du down déterminent le routing pour toute la durée du trait.

L'éligibilité au long-press tactile (`HOLD_EXCLUDED_TOOLS`) est testée sur l'outil **résolu**, pas sur `store.tool.tool` — pour qu'une paume bypass le long-press et crée son trait gomme immédiatement.

### HUD de debug pointer events

`config.debug.pointerHud` (défaut `false`) active un overlay fixed en haut listant les 10 derniers events : `DOWN pid=X type=Y w×h=… btn=Z`, et la résolution d'outil (`PALM …`, `resolve kind=… → tool=…`). Sert à tester les interactions tactiles sur device sans accès aux devtools.

**Activer pour une session de test sur écran tactile** :
```ts
setConfig({ debug: { pointerHud: true } })
```
Ou via console : `(await import('/src/config/PiNoteConfig.ts')).setConfig({ debug: { pointerHud: true } })` puis recharger.

Quand le HUD est actif, **Shift+clic souris** simule aussi une paume (aire 1000 px²) — pratique pour debugger sur PC avant de tester sur device réel.

**Toute session de debug d'interaction tactile (touch, stylet, palm) doit passer par ce HUD** plutôt que par des `console.log`, puisque les TV interactives, tablettes et tableaux ne permettent généralement pas l'ouverture des devtools.