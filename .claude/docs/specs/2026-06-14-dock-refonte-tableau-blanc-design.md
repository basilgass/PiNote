# Design — Refonte du dock « tableau blanc d'abord »

Date : 2026-06-14
Statut : **LIVRÉE** (branche `feature/dock-tableau-blanc`). Le bouton WIDTH a évolué pendant la
revue de preview — voir « Écarts à l'implémentation » en fin de document.

> Fait suite au dock adaptatif livré le matin même (`2026-06-14-dock-adaptatif-design.md`).
> Cette refonte **remplace** plusieurs de ses mécanismes (boutons groupe repliés, rangée
> manipulation, badge `+`/cycle de mode) par un modèle recentré sur l'usage tableau blanc.

## Contexte et objectif

Le dock adaptatif restait contre-intuitif : beaucoup d'éléments n'étaient pas accessibles
rapidement (cycle de mode caché, repli en groupes peu lisibles, zoom/réglages enfouis). Cap
produit : **PiNote est d'abord un tableau blanc** ; les dessins mathématiques et les widgets sont
un bonus. Le dock doit donc exposer l'essentiel (couleur, épaisseur, stylo, gomme, annuler) en
permanence, et reléguer la palette de formes/widgets à un dépliage volontaire.

Deux axes d'adaptation **conservés** du dock adaptatif :
1. **Largeur — automatique** : la rangée principale se replie quand la place manque.
2. **Hauteur — manuelle** : une poignée règle le nombre de rangées visibles.

Ce qui change : la hauteur révèle des **rangées d'outils secondaires** (maths, widgets) au lieu
d'une rangée « manipulation » ; la rangée principale absorbe l'épaisseur, undo/redo, zoom, menu ;
la configuration d'outil revient dans un **tiroir** (re-tap).

## Décisions de conception (validées)

| Sujet | Décision |
|---|---|
| Cap produit | Tableau blanc d'abord ; formes/widgets = bonus, repliés par défaut |
| Bandeau couleur | `ColorRibbon`, **toujours visible** (cohérence inter-vues) |
| Rangée principale | `select move erase ‖ pen highlight ‖ segment lastUsed ‖ WIDTH ‖ undo redo zoom menu` |
| Emplacement fixe forme | `segment` (geste math le plus fréquent) |
| `lastUsedTool` | Slot dynamique, défaut **cercle** ; mémorise le dernier outil **hors rangée principale** (exclut segment, pen, highlighter, méta) |
| Hauteur (poignée) | **3 paliers progressifs** : 0 = couleur + principale · 1 = + ligne maths · 2 = + ligne widgets. Persistée |
| Ligne maths | Les 7 formes : `line · segment · vector · circle · rectangle · polygon · arc` |
| Ligne widgets | `text · graph` (extensible) |
| Sélection secondaire | Active l'outil **et** met à jour `lastUsedTool` (hors exclusions) |
| Repli largeur | **Stratégie A** : WIDTH se réduit (3 → 1) en premier, puis débordement dans un popover « outils » |
| Ordre de chute | `lastUsed → zoom → redo → move → highlight → erase` ; toujours présents `select · pen · segment · WIDTH · undo · menu` |
| Bouton WIDTH | Réutilise `WidthSelector` (préréglages dépendants de l'outil). Large = 3 préréglages + caret `▾` slider ; étroit = 1 bouton → popover. **Désactivé** pour select/move |
| Tailles gomme | Relevées : préréglages **20 / 40 / 60**, slider jusqu'à **120** |
| Tiroir de config | Re-tap sur l'outil actif → tiroir : **modes/variantes + options de tracé + calque** |
| Modes d'outils | Conservés mais **choisis dans le tiroir** ; **abandon du cycle au re-tap et du badge `+`** |
| Menu appli (`⋯`) | Ouvre la sidebar (inchangé) |
| Popover « outils » | Icône **distincte** de `⋯` (détail d'implémentation, cf. § Détails) |

## Structure cible

```
            ╌╌╌  ← poignée (bord supérieur, glisser = hauteur ; tap = cycle palier)
┌────────────────────────────────────────────────────────────┐
│ ●●●●● ⊕ +                                                    │  bandeau couleur (toujours)
│ select move erase │ pen highlight │ segment lastUsed │ ▤fin ▤simple ▤double ▾ │ ↶ ↷ ⌕ ⋯ │  principale
│ line segment vector circle rectangle polygon arc            │  ligne maths   (palier ≥ 1)
│ text graph                                                  │  ligne widgets (palier 2)
└────────────────────────────────────────────────────────────┘
```

### Paliers de hauteur (poignée)

| Palier | Rangées visibles |
|---|---|
| 0 (base) | poignée · couleur · principale |
| 1 | + ligne maths |
| 2 | + ligne widgets |

Glisser la poignée vers le haut révèle les paliers ; vers le bas les masque. Tap simple = cycle.
Persisté (`pi_note_dock_density`, sémantique = palier).

### Repli en largeur (rangée principale, stratégie A)

La rangée principale est `overflow:hidden` et mesurée (via `window.resize`, cf. dock adaptatif).
Quand `scrollWidth > clientWidth` :

1. **WIDTH** passe de 3 préréglages en ligne à **1 bouton** (gain immédiat).
2. Tant que ça déborde, l'item de plus basse priorité bascule dans le popover **« outils »**,
   dans cet ordre : `lastUsed → zoom → redo → move → highlight → erase`.

Restent toujours dans la rangée : `select · pen · segment · WIDTH · undo · menu`. Le popover
« outils » n'apparaît que s'il contient au moins un item débordé.

## Composants & interactions

### Rangée principale

- **Méta** : `select`, `move`, `erase` (via `ToolSelector`).
- **Stylos** : `pen`, `highlighter` (à plat, pas de groupe).
- **Formes rapides** : `segment` (fixe) + `lastUsedTool` (dynamique).
- **WIDTH** : voir ci-dessous.
- **Manipulation** : `undo`, `redo`, `zoom` (ouvre le popover `ZoomControls`), `menu` (sidebar).

Règle de clic (simplifiée, plus de cycle) :
- tap inactif → `selectTool` ;
- tap **actif** → ouvre le **tiroir de config** (si l'outil a modes/options/calque).

### Bouton WIDTH

Réutilise `WidthSelector` (déjà : 3 préréglages dépendants de l'outil + slider + champ).

- **Large** : les 3 préréglages en ligne (actif surligné) + caret `▾` ouvrant un popover slider
  pour une valeur libre.
- **Étroit** : 1 bouton montrant l'épaisseur courante (trait) → popover `WidthSelector` complet
  (3 préréglages + slider).
- **select/move** : bouton **désactivé** (grisé), pas masqué.
- **Gomme** : pilote le diamètre ; préréglages portés à `[20, 40, 60]`, `maxWidth` gomme à `120`
  (modification dans `WidthSelector`).

### lastUsedTool

Slot affichant l'icône du dernier outil choisi **hors rangée principale**. Mémoire store
`lastSecondaryTool` (défaut `circle`). Mise à jour à chaque `selectTool(t)` où `t` n'est ni
`segment`, ni un stylo, ni un méta. Tap = sélectionne cet outil.

### Lignes secondaires (maths, widgets)

`ToolSelector` simples (icônes), centrées. Sélection → `selectTool` + maj `lastSecondaryTool`.
Pas de badge. Révélées par les paliers de hauteur.

### Tiroir de configuration de l'outil

`Popover` ouvert par re-tap de l'outil actif. Contenu, selon les capacités de l'outil :
- **modes/variantes** (Line droite/demi-droite, Circle 2pts/3pts, Rectangle 2pts/3pts) via
  `ShapeFactory.getModes` + `store.setToolMode` ;
- **options de tracé** (`ToolOptions` : flèches, remplissage, style de trait) ;
- **calque** (`LayerSelector`).

La couleur (bandeau) et l'épaisseur (WIDTH) **ne sont pas** dans ce tiroir.

## Impacts code prévus

- `src/core/dock-tools.ts` : jeux d'outils `MAIN_*` (méta/pens), `MATH_TOOLS` (= `SHAPE_TOOLS`),
  `WIDGET_TOOLS` ; helper d'ordre de chute / priorité de repli ; `isMainRowTool(tool)` (pour
  l'exclusion de `lastUsedTool`). Retrait de `nextModeId` (plus de cycle) si inutilisé ailleurs.
- `src/store/useNoteStore.ts` : `lastSecondaryTool` (remplace/complète `lastShapeTool`/
  `lastPenTool`) ; `dockDensity` re-sémantisé en palier 0/1/2 ; **réintroduction** d'un état
  `toolConfigOpen` (tiroir de config) ouvert au re-tap ; `selectTool` re-tap → ouvre le tiroir
  (au lieu de rien). Tailles gomme.
- `src/vue/NoteTools.vue` : réécriture — bandeau couleur + rangée principale (avec WIDTH inline,
  segment/lastUsed, undo/redo/zoom/menu) + lignes secondaires par palier + popover « outils »
  (débordement) + tiroir de config. Repli largeur stratégie A.
- `src/vue/components/controls/ToolSelector.vue` : **retrait** du badge `+` et du cycle au
  re-tap (revient à `selectTool` simple ; le re-tap actif ouvre le tiroir, géré au niveau dock).
- `src/vue/components/controls/WidthSelector.vue` : tailles gomme relevées ; usage inline (3
  préréglages) + popover.
- Réutilisation : `ColorRibbon`, `ZoomControls` (popover zoom), `ToolOptions`, `LayerSelector`,
  `Popover`.

## Hors-scope

- Idée undo/redo unique + slider temporel (toujours reportée).
- Dissolution de la sidebar + Navigation en aside permanent (chantier séparé).
- Réorganisation/personnalisation des préréglages d'épaisseur par l'utilisateur.

## Détails à fixer en implémentation

- **Icône du popover « outils »** : distincte de `ellipsis` (menu appli). Choisir une clé
  existante (p. ex. `grip`, libéré par la suppression de l'ancien bouton barre) ou en ajouter une.
- **Alignement des lignes secondaires** : centré pour commencer (à réévaluer en preview).
- Position exacte de `lastUsed` dans l'ordre de chute (placé en tête ; ajustable).

## Critères de validation

- Par défaut (palier 0) : bandeau couleur + rangée principale ; tableau blanc maximal.
- Tirer la poignée révèle la ligne maths (palier 1) puis la ligne widgets (palier 2) ; persiste.
- Rangée trop étroite : WIDTH se réduit, puis `lastUsed → zoom → redo → move → highlight → erase`
  basculent dans le popover « outils » ; `select · pen · segment · WIDTH · undo · menu` restent.
- WIDTH : 3 préréglages + valeur libre quand large ; 1 bouton + popover quand étroit ; désactivé
  pour select/move ; gomme avec tailles relevées.
- `lastUsedTool` reflète le dernier outil hors rangée principale (défaut cercle).
- Re-tap d'un outil actif ouvre le tiroir de config (modes + options + calque) ; aucun cycle ni
  badge `+`.
- Couleur au bandeau, épaisseur au bouton WIDTH (ni l'un ni l'autre dans le tiroir).

## Écarts à l'implémentation (revue de preview)

- **Bouton WIDTH = jauge cumulative 1×3** (au lieu de 3 boutons-aperçu + bascule). Trois cellules
  pleines de 10 px ; cliquer la cellule *i* applique le préréglage et **remplit en noir** les
  cellules 1..*i* (métaphore du trait qui s'épaissit). La jauge reste **toujours visible** (compact
  comme large) ; seul le caret `▾` (slider valeur libre) disparaît à l'étroit. Grisée pour
  select/move. Rendu identique stylo et gomme (plus de pastille ronde).
- **Préréglages centralisés** dans `src/core/tool-widths.ts` (source unique partagée par le store
  et `WidthSelector`) : `widthPresets`, `defaultToolWidth`, `maxToolWidth`. **Défaut d'un outil =
  préréglage du milieu** (« normal »).
- **Valeurs** : trait `default` (stylo/formes) = `[1, 2, 4]` (défaut 2) ; gomme = `[20, 50, 100]`
  (slider jusqu'à 120) ; surligneur/texte = `[16, 24, 32]`.
- **Icône du popover « outils »** : `grip`.
- `WidthSelector` modifié globalement (jauge) : impacte aussi `SelectionProperties` (édition de la
  largeur d'une sélection), de façon cohérente.
