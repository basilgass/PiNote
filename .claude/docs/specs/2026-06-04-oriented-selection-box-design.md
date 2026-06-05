# Design — Boîte de sélection orientée (OBB)

Date : 2026-06-04
Statut : livré et mergé dans main — 4/4 sous-étapes (module pur, intégration Engine, overlay tourné, barre flottante via boxAABB). Reste seulement le hors-scope (Option B angle d'objet seul, curseurs nwse/nesw, OBB exact après undo).
Spec parente : [`2026-06-01-selection-multiple-design.md`](./2026-06-01-selection-multiple-design.md) (item « boîte orientée », différé) — fait suite à [`2026-06-04-rotation-design.md`](./2026-06-04-rotation-design.md)

## Contexte et objectif

La rotation des shapes (étape 8) est livrée. Pendant un geste de rotation, la boîte de
sélection reste **alignée aux axes** (AABB) : elle gonfle et se décale au lieu de suivre le
contenu, ce qui est visuellement perturbant. Une fois le geste fini, un objet visiblement
penché reste entouré d'une boîte droite trop large.

Objectif : la boîte de sélection (contour + poignées) **tourne avec la sélection** et reste
orientée après le geste — une **OBB** (oriented bounding box) au lieu d'une AABB.

## Décisions de conception (validées)

| Sujet | Décision |
|---|---|
| Représentation | **OBB incrémentale** : la sélection porte `{cx, cy, hw, hh, angle}` (centre monde, demi-extents locaux, angle). Maintenue par les transformations, **pas** recalculée à chaque frame |
| Recalcul AABB | **Uniquement au changement de sélection** (sélection, Shift+clic, group/ungroup, undo/redo) → `angle = 0`, AABB via `unionBounds` |
| Suivi pendant le geste | La boîte subit **exactement la même transformation** que le contenu (rotation/scale/translate autour du même pivot) → suivi exact, sans recalcul de géométrie |
| Sélection fraîche d'un objet déjà tourné | **Option A** : toujours AABB (`angle = 0`). L'orientation est une propriété de la **sélection**, pas de l'objet. (Option B — objet seul adopte son angle — différée) |
| Transformations des shapes | **Inchangées** : le `scale` est uniforme isotrope, insensible à l'orientation de la boîte ; seuls le rendu de la boîte, le placement/hit des poignées et les pivots changent |
| Barre flottante | Positionnée via l'**AABB englobante** de l'OBB (`boxAABB`), pas le bord incliné |
| Sérialisation | **Aucun impact** : la sélection est éphémère (jamais persistée) |

## Architecture

### 1. Module pur `src/core/selection-box.ts`

Dans l'esprit de `selection-scale.ts` / `selection-rotate.ts` : logique sans DOM, testable
unitairement (Vitest).

```ts
import type {Bounds, Point} from '../shapes/GeometryTypes'
import {rotatePoint} from './selection-rotate'

/** Boîte de sélection orientée : centre monde, demi-extents locaux, angle (radians). */
export interface SelectionBox {
  cx: number
  cy: number
  hw: number   // demi-largeur locale (axe X local)
  hh: number   // demi-hauteur locale (axe Y local)
  angle: number
}

export type BoxHandle = 'tl' | 'tr' | 'bl' | 'br'
```

Fonctions :

- `boxFromBounds(bounds: Bounds): SelectionBox` — AABB → boîte à `angle = 0`
  (`cx = (minX+maxX)/2`, `hw = (maxX-minX)/2`, …).
- `boxCorners(box: SelectionBox, pad: number): Record<BoxHandle, Point>` — les 4 coins en
  coordonnées **monde**, étendus de `pad` le long des axes **locaux** puis tournés de `angle`
  autour du centre. (Le centre local d'un coin `tl` est `(-(hw+pad), -(hh+pad))`, etc.)
- `boxCenter(box: SelectionBox): Point` — `{x: cx, y: cy}`.
- `oppositeCorner(box, handle, pad): Point` — coin diagonalement opposé (pour le pivot resize
  mode `corner`).
- `boxAABB(box: SelectionBox): Bounds` — AABB englobante des 4 coins (sans pad) ; sert à la
  barre flottante et à la visibilité.
- `hitBoxCorner(box, p: Point, pad: number, tol: number): BoxHandle | null` — coin sous `p`
  (distance ≤ `tol`), ou null.
- Transformations incrémentales (miroir de ce qu'on applique au contenu) :
  - `translateBox(box, dx, dy): SelectionBox` — `cx += dx; cy += dy`.
  - `scaleBox(box, factor, pivot): SelectionBox` — centre mis à l'échelle autour du pivot,
    `hw *= factor`, `hh *= factor`.
  - `rotateBox(box, angle, pivot): SelectionBox` — centre tourné autour du pivot via
    `rotatePoint`, `angle += angle`. `hw`/`hh` inchangés.

> Toutes ces fonctions sont **pures** (retournent une nouvelle boîte ou une valeur), sans état.

### 2. Intégration Engine

- Nouvel état privé `_selectionBox: SelectionBox | null`.
- Helper privé `_refreshSelectionBox()` : `this._selectionBox = bounds ? boxFromBounds(bounds) : null`
  où `bounds = this.getSelectionBounds()`. Appelé à **chaque changement de sélection** :
  `highlightShape`, `selectMany`, `toggleSelection`, `clearSelection`, `groupSelection`,
  `ungroupSelection`, `deleteSelection`, `duplicateSelection`, `undo`, `redo`, et au chargement.
- **Maintenance incrémentale** pendant les sessions (la boîte suit le contenu) :
  - `translateSelection(dx, dy)` → `this._selectionBox = translateBox(this._selectionBox, dx, dy)`.
  - `updateSelectionScale(x, y)` → après le `scale(delta, pivot)` des shapes :
    `this._selectionBox = scaleBox(this._selectionBox, delta, s.pivot)`.
  - `updateSelectionRotate(x, y)` → après le `rotate(delta, pivot)` des shapes :
    `this._selectionBox = rotateBox(this._selectionBox, delta, s.pivot)`.
- **Hit & pivots** passent par l'OBB :
  - `hitSelectionHandle(x, y)` : `hitBoxCorner(this._selectionBox, {x,y}, pad, tol)`.
  - `beginSelectionScale(handle, mode)` : `pivot = mode==='center' ? boxCenter(box) : oppositeCorner(box, handle, pad)` ; `startCorner = boxCorners(box, pad)[handle]`.
  - `beginSelectionRotate(handle, mode)` : idem pour `pivot` ; `corner = boxCorners(box, pad)[handle]`, `startAngle = atan2(corner − pivot)`.

> `getSelectionBounds()` (AABB via `unionBounds`) **reste** : il sert à initialiser la boîte
> (au changement de sélection) et reste utile ailleurs. Ce qui change, c'est que le hit, les
> pivots et le rendu passent désormais par `_selectionBox`.

### 3. Overlay

- `_drawMultiSelection` / `_drawSingleSelection` : remplacer le `strokeRect` aligné par un
  **rectangle tourné** tracé via les 4 coins de `boxCorners(box, pad)` (`moveTo`/`lineTo`/`closePath`).
- `_drawResizeHandles` : prend désormais la boîte (ou ses coins) et place les poignées aux
  **coins tournés** (au lieu de `handleCorners(bounds, pad)`).
- Le disque d'accrochage de rotation (`_drawRotationGuide`) est **inchangé**.

### 4. Barre flottante

- `store.selectionBounds` devient l'**AABB englobante de l'OBB** (`boxAABB(box)`), recalculée
  par `refreshSelectionBounds`. `SelectionToolbar.vue` est **inchangé** (il lit toujours
  `selectionBounds` pour se positionner au centre du bord supérieur). La barre reste donc
  stable au-dessus de la sélection, même inclinée.

### 5. Sérialisation & undo/redo

- **Sérialisation** : aucune. La sélection (et donc l'OBB) est éphémère ; au rechargement
  rien n'est sélectionné. Les angles des shapes persistent déjà (étape 8).
- **Undo/redo** : `_refreshSelectionBox()` est appelé en fin d'`undo`/`redo` → la boîte est
  recalculée en **AABB** (`angle = 0`) du contenu courant. Simplification assumée : annuler une
  rotation ré-affiche une boîte AABB (pas l'OBB intermédiaire exact), juste un peu plus large.
  Stocker l'OBB dans chaque entrée d'historique serait disproportionné.

## Découpage en sous-étapes testables

| # | Sous-étape | Critère de test |
|---|---|---|
| 1 | **Module `selection-box.ts`** : type + toutes les fonctions pures | tests Vitest (corners tournés, oppositeCorner, translate/scale/rotateBox, boxAABB, hitBoxCorner) |
| 2 | **Engine** : état `_selectionBox` + `_refreshSelectionBox` aux points de changement de sélection + maintenance incrémentale (move/scale/rotate) + hit/pivots via l'OBB | build + preview : tourner, la boîte suit ; resize/déplacer une sélection tournée fonctionne |
| 3 | **Overlay** : rectangle + poignées tournés | preview : contour incliné net, poignées aux bons coins |
| 4 | **Barre flottante** : `selectionBounds` = `boxAABB` | preview : barre stable au-dessus d'une sélection tournée |

## Notes d'implémentation

- Le `scale` uniforme des shapes (`scaleFactorFrom` + `shape.scale`) est **insensible** à
  l'orientation de la boîte : on ne touche pas aux transformations des shapes, seulement à la
  représentation/au rendu/aux pivots de la boîte.
- Réutiliser `rotatePoint` (`selection-rotate.ts`) dans `selection-box.ts`.
- `selection-scale.ts` (`handleCorners`, `resolvePivot`) reste utilisé par les tests existants ;
  on n'enlève rien, on ajoute le chemin OBB. À terme, `handleCorners`/`resolvePivot` (AABB)
  pourront être retirés une fois tous les appels migrés vers `selection-box.ts` — à faire dans
  la sous-étape 2 si tous les appelants basculent.
- Respecter les règles projet : zéro `<style>` dans les `.vue`, priorité au store, handles en
  coordonnées monde (hit radius 14px écran), pad de sélection 8px écran.
- Mettre à jour `.claude/docs/pinote.md` (skill `/sync-doc`) : l'overlay de sélection passe en
  OBB.

## Hors-scope (cette itération)

- **Option B** : un objet seul adopte son propre angle à la sélection (asymétrie mono/multi,
  certaines shapes seulement portent un angle) — différée.
- Précision du **curseur** `nwse`/`nesw` quand la boîte est fortement inclinée (cosmétique) —
  on garde le mapping actuel par clé de coin.
- **OBB exact après undo** d'une rotation (on recalcule en AABB) — voir §5.
- Resize **non-uniforme** / cisaillement — toujours hors-scope.
