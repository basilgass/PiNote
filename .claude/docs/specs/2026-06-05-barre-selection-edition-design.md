# Design — Barre de sélection : édition des propriétés

Date : 2026-06-05
Statut : **LIVRÉE et mergée dans `main`** le 2026-06-05 (7 tâches, 131 tests verts). Plan : `../plans/2026-06-05-barre-selection-edition.md`.
Contexte : fait suite à la barre flottante (Phase 3/7) et à la sélection multiple / rotation / OBB.

## Contexte et objectif

La barre flottante de sélection (`SelectionToolbar.vue`) expose aujourd'hui
`[mode] [pivot] [dupliquer] [supprimer] [⋯]`. Le menu `⋯` (Popover bottom-sheet)
contient le z-order en liste verticale, grouper/dégrouper en items contextuels, et
« Couleur de la sélection » qui ouvre un second popover `ColorPalette`.

Manques constatés :
- **Grouper/Dégrouper** n'est accessible qu'en ouvrant le menu, alors que c'est une
  action fréquente.
- **Aucune édition des propriétés** d'une figure ou d'un lot sélectionné : le composant
  `ShapeProperties.vue` a été retiré lors de la refonte canvas-first. Seule la couleur
  est éditable (via `setSelectionColor`). Pas d'épaisseur, de style de trait, de flèches,
  de remplissage.
- Pas de mise à jour **groupée** (une seule entrée d'historique) d'autres propriétés que
  la couleur ; pas de lecture « valeur commune ou indéterminée ».

Objectif : rendre l'édition des propriétés disponible directement depuis la sélection,
avec un grouper/dégrouper sur la barre et un popover restructuré (en-tête + arrangement +
bloc de propriétés contextuel).

## Décisions de conception (validées)

| Sujet | Décision |
|---|---|
| Grouper/Dégrouper sur la barre | **Un seul bouton intelligent** (option a) : Grouper dès qu'il y a ≥2 éléments à regrouper, Dégrouper seulement si la sélection est exactement un groupe, masqué pour un objet unique non-groupe. Cas mixtes → priorité à Grouper |
| Propriétés — objet unique | Jeu **complet** selon les capacités : couleur, épaisseur, style de trait, et selon `canHaveArrows`/`canBeFilled`/flags d'outil : flèches (+style), remplissage (+opacité), secteur, lissage |
| Propriétés — groupe unique & multi | **Couleur + style de trait + épaisseur** (pas de flèches/remplissage). Multi ajoute le bouton Grouper/Dégrouper ; groupe ajoute Dégrouper |
| Épaisseur | Présente **partout** (objet, groupe, multi) |
| Flèches / remplissage / secteur / lissage | **Objet unique seulement** |
| Valeurs hétérogènes | **Indéterminé** : aucun preset surligné, couleur non sélectionnée, slider neutre/au min. Choisir une valeur l'applique à **tout le lot** (récursif jusqu'aux feuilles) |
| Slider d'épaisseur | **Conservé** dans tous les cas ; neutre/au min en indéterminé |
| Architecture d'édition (approche A) | **Chemin groupé unique** : `Engine.updateSelectionProps(patch)` annulable en une entrée `props`. L'objet unique = lot de 1 (même chemin) |
| En-tête du popover | `[type ou "N objets"]` à gauche ; `[œil] [dupliquer] [supprimer]` à droite |
| Visibilité (œil) | **Incluse** : applique `hidden` aux ids de premier niveau, **non annulable** (aligne le `toggleVisibility` existant) |
| Verrouillage des figures | **Hors scope** (infra absente : aucun `locked` au niveau figure, seulement au niveau calque) |

## Architecture

### 1. Module pur `src/core/selection-props.ts`

Dans l'esprit de `selection-scale.ts` / `selection-box.ts` : logique sans DOM, testable.

```ts
import type {Adaptable} from '../shapes/Adaptable'
import type {ShapeOptions} from '../shapes/Adaptable'

/** Champs éditables lus/écrits en lot (sous-ensemble de ShapeOptions). */
export interface EditableProps {
  color?: string
  width?: number
  lineStyle?: ShapeOptions['lineStyle']
  arrowStart?: boolean
  arrowEnd?: boolean
  arrowStyle?: ShapeOptions['arrowStyle']
  fill?: boolean
  fillOpacity?: number
  sector?: boolean
  bezier?: boolean
}

/** Aplatit une sélection en feuilles dessinables (récursif dans les Group). */
export function collectLeaves(shapes: Adaptable[], ids: Iterable<string>): Adaptable[]

/**
 * Valeur partagée par champ sur un lot de feuilles : la valeur si toutes
 * identiques, sinon `undefined` (indéterminé). Champs absents → `undefined`.
 */
export function commonProps(leaves: Adaptable[]): EditableProps
```

> `collectLeaves` reçoit la liste complète `shapes` + les ids sélectionnés ; il résout
> chaque id en shape puis descend récursivement dans `Group.children`. Indépendant de
> l'Engine pour rester testable. Le test d'appartenance à un `Group` se fait via
> `instanceof Group` (import direct de `Group`).

### 2. Type d'historique

`HistoryEntry` : l'entrée `recolor` est **généralisée** en `props` (l'historique est
éphémère/en mémoire, pas de migration nécessaire) :

```ts
| { type: 'props'; changes: { shape: Adaptable; before: Partial<ShapeOptions>; after: Partial<ShapeOptions> }[]; ids: string[] }
```

(La branche `recolor` est supprimée de l'union, de `undo()` et de `redo()`.)

### 3. Engine

- `updateSelectionProps(patch: ShapePatch): void`
  - collecte les feuilles via `collectLeaves(this._shapes, this._selection)` ;
  - pour chaque feuille, calcule `before`/`after` **restreints aux clés de `patch` dont la
    valeur change** ; ignore les feuilles inchangées ;
  - applique (`Object.assign(shape, after)`) ;
  - si au moins un changement : pousse `{type:'props', changes, ids:[...selection]}`,
    vide `_redoStack`, `draw()` + `_drawSelectionOverlay()` + `_safeSave()` ;
  - no-op sinon.
- `setSelectionColor(color)` → délègue à `updateSelectionProps({color})` (mêmes
  sémantique et annulabilité ; supprime l'ancien chemin `recolor`).
- `setSelectionHidden(hidden: boolean): void`
  - applique `shape.hidden = hidden` aux **ids de premier niveau** sélectionnés (comme
    `toggleVisibility` qui agit sur l'id, groupe inclus) ; `draw()` + `_safeSave()` ;
    **non annulable**.
- `selectionLeaves(): Adaptable[]` — getter public exposant
  `collectLeaves(this._shapes, this._selection)` (pour le store).
- `undo()`/`redo()` : remplacer la branche `recolor` par `props`
  (undo = `Object.assign(shape, before)` par changement + re-sélection des `ids` ;
  redo = `Object.assign(shape, after)` + re-sélection).

### 4. Store (`useNoteStore`)

- `updateSelectionProps(patch: ShapePatch)` → `engine.updateSelectionProps(patch)` puis
  `syncFromEngine()` + `refreshSelectionBounds()`.
- `setSelectionVisibility(hidden: boolean)` → `engine.setSelectionHidden(hidden)` +
  `syncFromEngine()`.
- Getter `selectionCommon` (computed) : `commonProps(engine.selectionLeaves())` — exposé
  à l'UI pour pré-remplir/surligner. Recalculé sur changement de `shapes`/sélection.
- Getter `selectedSingleShape` (computed) : la shape si `selectedIds.length === 1` et
  qu'elle n'est pas un `Group`, sinon `null` (pour lire `canHaveArrows`/`canBeFilled`/
  `tool` et afficher le jeu complet).
- Getter `selectionAllHidden` (computed) : vrai si toutes les shapes de premier niveau
  sélectionnées ont `hidden === true` (état de l'œil).

### 5. UI — `SelectionToolbar.vue`

**Barre** : `[mode] [pivot] [grouper/dégrouper*] [dupliquer] [supprimer] [⋯]`.

Bouton intelligent (computed `groupAction`) :
- `'group'` si `selectedIds.length >= 2` **et** pas (exactement un groupe) → icône
  `group`, action `store.groupSelection()` ;
- `'ungroup'` si `selectedIds.length === 1` **et** la shape est un `Group` (via
  `store.selectionHasGroup` + longueur 1) → icône `ungroup`, action
  `store.ungroupSelection()` ;
- `null` sinon → bouton masqué.

**Popover `⋯`** (remplace le contenu actuel ; le 2ᵉ popover `ColorPalette` est supprimé) :

```
┌─────────────────────────────────────┐
│ Cercle              [œil][dupl][🗑]   │
├─────────────────────────────────────┤
│ Arrangement   [⤒] [↑] [↓] [⤓]        │
├─────────────────────────────────────┤
│ <SelectionProperties/>               │
└─────────────────────────────────────┘
```

- **En-tête** (`.pn-sel-header`) : libellé à gauche (type d'objet si `selectedSingleShape`,
  sinon `{N} objets`), boutons à droite : œil (`store.selectionAllHidden ? 'eye-slash' :
  'eye'`, clic `store.setSelectionVisibility(!allHidden)`), dupliquer
  (`store.duplicateSelection()`), supprimer (`store.deleteSelection()` + ferme le popover).
- **Arrangement** (`.pn-sel-arrange`) : 4 boutons icônes sur une ligne
  (`z-front`/`z-forward`/`z-backward`/`z-back` → `store.reorderSelection(op)`).
- **Bloc** : `<SelectionProperties/>`.

Libellé de type : helper local `shapeTypeLabel(shape)` mappant le `tool`/classe vers
un libellé FR (« Tracé », « Ligne », « Segment », « Vecteur », « Cercle », « Rectangle »,
« Polygone », « Arc », « Texte », « Graphique », « Groupe »).

### 6. UI — `SelectionProperties.vue` (nouveau)

Lit `store.selectionCommon`, `store.selectedSingleShape`, `store.selectedIds`,
`store.selectionHasGroup`. Écrit via `store.updateSelectionProps(patch)`.

Trois cas (computed `mode`) :
- **`single`** (objet unique non-groupe) : couleur + épaisseur + style de trait, puis
  selon capacités (`canHaveArrows`, `canBeFilled`, `toolOptionFlags(tool)`) : flèches
  (+ style si une flèche active), remplissage (+ opacité), secteur. Le lissage (`bezier`)
  s'affiche si l'outil le supporte (pen).
- **`group`** (un seul `Group`) : bouton **Dégrouper** + couleur + style + épaisseur.
- **`multi`** (≥2) : bouton **Grouper/Dégrouper** (même logique que la barre) + couleur +
  style + épaisseur.

Contrôles :
- **Couleur** : `ColorSelector` (réutilisé) + pastilles récentes ; valeur surlignée =
  `selectionCommon.color` (ou aucune si `undefined`) ; pick → `updateSelectionProps({color})`.
- **Épaisseur** : `WidthSelector` (réutilisé, `showSlider`) ; `model-value` =
  `selectionCommon.width` (presets : aucun actif si `undefined` ; slider neutre/au min) ;
  changement → `updateSelectionProps({width})`.
- **Style de trait** : 3 boutons segmentés plein/tirets/points (classes `ToolOptions`) ;
  actif = `selectionCommon.lineStyle` ; clic → `updateSelectionProps({lineStyle})`.
- **Flèches / remplissage / secteur / lissage** (objet unique) : mêmes contrôles que
  `ToolOptions`, valeurs lues sur `selectedSingleShape`, écriture
  `updateSelectionProps({...})`.

> Note : pour l'objet unique, `selectionCommon` et `selectedSingleShape` coïncident
> (lot de 1) — on lit l'un ou l'autre indifféremment ; on utilise `selectedSingleShape`
> pour accéder aussi aux capacités.

### 7. CSS

Nouvelles classes dans `src/styles/pi-note.css` : `.pn-sel-header`, `.pn-sel-arrange`,
et les conteneurs du bloc propriétés. Réutiliser les classes existantes `ToolOptions`
(`.ts-section`, `.ts-label`, `.to-row`, `.btn-toggle`, `.to-switch`, `.to-sub`,
`.to-opacity-row`…) et `.pn-menu-item`/`.pn-popover-*`. **Zéro `<style>` dans les `.vue`.**

### 8. Icônes

Aucune nouvelle icône : réutilise `group`, `ungroup`, `clone`, `trash-can`, `eye`,
`eye-slash`, `z-front`/`z-forward`/`z-backward`/`z-back`.

## Découpage en sous-étapes testables

| # | Sous-étape | Critère de test |
|---|---|---|
| 1 | **Module `selection-props.ts`** : `collectLeaves` + `commonProps` | Vitest : récursion dans groupes, valeur partagée vs indéterminée, champ absent |
| 2 | **Engine + types** : entrée `props`, `updateSelectionProps`, `setSelectionColor` délégué, `setSelectionHidden`, `selectionLeaves`, undo/redo | Vitest (Engine léger) : une seule entrée d'historique pour un lot ; undo/redo restaure ; setSelectionColor passe par props |
| 3 | **Store** : `updateSelectionProps`, `setSelectionVisibility`, getters `selectionCommon`/`selectedSingleShape`/`selectionAllHidden` | build + preview |
| 4 | **`SelectionProperties.vue`** : 3 cas + contrôles liés | build + preview : éditer couleur/épaisseur/style sur objet/groupe/multi ; indéterminé correct |
| 5 | **`SelectionToolbar.vue`** : bouton groupe intelligent + en-tête + arrangement + intégration bloc ; retrait du 2ᵉ popover couleur | build + preview |
| 6 | **CSS** | preview : en-tête et ligne arrangement nets |
| 7 | **Doc** : `pinote.md` via `/sync-doc` | doc à jour (barre + popover + `updateSelectionProps`) |

## Notes d'implémentation

- `updateSelectionProps` doit **récurser jusqu'aux feuilles** (comme `setSelectionColor`)
  car la couleur/style/épaisseur d'un `Group` ne se dessinent pas.
- Pour le style de trait et l'épaisseur sur un lot hétérogène : on applique à **toutes**
  les feuilles (les shapes qui n'exploitent pas `lineStyle`, ex. `Stroke`, l'ignorent au
  rendu — inoffensif).
- L'œil agit sur les **ids de premier niveau** (un `Group` se masque en entier), aligné sur
  `toggleVisibility`. Non annulable.
- Respecter les règles projet : zéro `<style>` dans les `.vue`, priorité au store
  (pas de prop drilling), réutilisation des classes/contrôles existants.

## Hors-scope (cette itération)

- **Verrouillage** des figures (champ `locked` + respect par hit-test/gomme/sélection) —
  infra absente, reporté.
- Édition par-figure au sein d'une multi-sélection (on édite le lot d'un bloc, pas figure
  par figure).
- Annulabilité de la visibilité (on s'aligne sur l'existant non annulable).
