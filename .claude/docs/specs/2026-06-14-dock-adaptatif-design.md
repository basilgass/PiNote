# Design — Dock adaptatif (responsive largeur × densité)

Date : 2026-06-14
Statut : **LIVRÉE** (branche `feature/dock-adaptatif`). Quelques choix ont évolué pendant
l'implémentation — voir « Écarts à l'implémentation » en fin de document.

## Contexte et objectif

Le dock issu de la refonte (phase 1, `2026-06-03-redesign-phase1-dock.md`) n'a jamais
pris en compte le format mobile. Sur petit écran, la rangée unique déborde : les onglets
Dessin/Widgets, le bouton formes scindé et l'undo/redo deviennent inaccessibles (rognés hors
écran). Aucun mécanisme d'overflow n'existe.

Objectif : rendre le dock **adaptatif** sur deux axes indépendants, pour que tous les outils,
l'annulation, le zoom et les couleurs restent accessibles quelle que soit la largeur, en
maximisant le canvas. Principe directeur : *less click is more*.

1. **Largeur — automatique.** Le dock se replie/déplie selon la place réellement disponible
   (mesure du conteneur, jamais le user-agent).
2. **Densité — manuelle.** Un bouton « barre » règle le nombre de rangées visibles.

Les onglets Dessin/Widgets disparaissent : les widgets passent dans un bouton-tiroir dédié
(extensible à une dizaine de widgets sans casser l'alignement du dock).

## Décisions de conception (validées)

| Sujet | Décision |
|---|---|
| Axe largeur | **Automatique**, fondé sur la largeur réellement disponible (ResizeObserver sur le conteneur), pas sur le type d'appareil |
| Repli progressif | Étroit : replier d'abord les 7 formes → `forme+`, puis si encore trop juste les 2 stylos → `stylo+` |
| Axe densité | **Manuel** : bouton « barre » qui cycle 1 → 2 → 3 rangées. Choix **persisté** (localStorage). Défaut : mobile = compact (1), desktop = 2 |
| Onglets Dessin/Widgets | **Supprimés** |
| Widgets | **Un seul bouton** `wdg` → tiroir listant les widgets (extensible) |
| Undo/redo | **Toujours visibles** dans la rangée outils (annulation trop fréquente pour être masquée). L'idée « bouton unique + slider temporel » est hors-scope (voir Hors-scope) |
| Badge `+` | Un bouton porte un `+` **ssi** il cache des alternatives (modes d'un outil, ou groupe replié) |
| Re-tap (règle unique) | Tap inactif → sélectionne (dernier mode/outil). Tap actif → révèle les alternatives : **cycle** sur les modes si bouton à plat (desktop) ; **ouvre le tiroir** si groupe replié (`stylo+`/`forme+`) |
| Tiroir de formes | Réutilise la liste verticale actuelle (une forme par ligne + modes inline) |
| Couleur en compact | Une **pastille couleur** dans la rangée outils qui **rouvre le ruban actuel** (`ColorRibbon`) dans un popover. Pas de nouveau composant |
| Réglages d'outil | Épaisseur · calque · options quittent le re-tap et migrent dans la **rangée manipulation** (rangée 3) |
| Zoom | Migre dans la **rangée manipulation** (rangée 3) ; **retiré de la sidebar** (section Zoom redondante) |
| Sidebar | **Hors-scope** : le `⋯` continue d'ouvrir la sidebar actuelle (moins sa section Zoom). La dissolution sidebar + aside Navigation fera l'objet d'un chantier séparé |

## Structure cible

### Rangée outils (toujours présente)

```
sel · dépl · gom  ‖  [stylos] · [formes] · wdg  ‖  ↶ · ↷  ‖  ⋯
```

- `sel / dépl / gom` (select / move / eraser) : toujours à plat.
- `[stylos]` / `[formes]` : à plat si large, repliés en `stylo+` / `forme+` si étroit.
- `wdg` : ouvre le tiroir widgets.
- `↶ ↷` : toujours visibles, grisés si historique vide.
- `⋯` : ouvre la sidebar (menu actuel).
- **En compact uniquement** : une pastille couleur s'ajoute à la rangée.

### Desktop — large (tout déplié)

```
┌────────────────────────────────────────────────────────────────────────────┐
│ sel dépl gom │ stylo surl │ droite+ segm vect cercle+ rect+ poly arc+ │ wdg │ ↶ ↷ │ ⋯ │   ← rangée outils
│ ●●●●● ⊕ +                                                                     │   ← rangée 2 : ruban couleur
└────────────────────────────────────────────────────────────────────────────┘
```

Les formes à plusieurs modes portent un `+` : `droite` (line), `segment`, `cercle` (circle),
`rectangle`. `vecteur`, `polygone`, `arc` n'en ont pas.

### Mobile — étroit (groupes repliés)

```
┌──────────────────────────────────────────┐
│ sel dépl gom │ stylo+ forme+ wdg │ ↶ ↷ │ ⋯ │   ← rangée outils
│                      [ ● ] ▭ barre         │   ← compact : pastille couleur + bouton barre
└──────────────────────────────────────────┘

tap « forme+ » →  tiroir vertical (liste actuelle + modes inline)
  ▱ Droite      [—][→]
  ╱ Segment     [..][..]
  ↗ Vecteur
  ◯ Cercle      [2p][3p]
  ▭ Rectangle   [..][..]
  ⬠ Polygone
  ⌒ Arc
```

### Densité — bouton « barre » cycle 1 → 2 → 3

| Densité | Rangées | Contenu |
|---|---|---|
| Compact (1) | outils + pastille couleur | dessin pur, canvas maximal |
| Défaut (2) | outils + ruban couleur | |
| Étendu (3) | outils + ruban + **manipulation** | zoom · fit · 100 % **et** réglages outil actif (épaisseur · calque · options) |

Défaut : mobile = compact (1), desktop = 2. Choix persisté en localStorage.

## Modèle d'interaction

**Règle unique du re-tap** (vaut pour tous les boutons d'outil) :

- **Tap sur bouton inactif** → `selectTool` (restaure le dernier mode/outil mémorisé).
- **Tap sur bouton actif** → révèle ses alternatives :
  - bouton **à plat** avec plusieurs modes (desktop déplié) → **cycle** sur le mode suivant
    (`setToolMode` vers `modes[(i+1) % n]`) ;
  - bouton **groupe replié** (`stylo+` / `forme+`) → **ouvre le tiroir** ;
  - bouton **sans mode** → aucun effet (le re-tap n'ouvre plus le panneau réglages : il a migré
    dans la rangée manipulation).

Les deux comportements ne coexistent jamais dans la même vue : déplié, on n'a que des boutons à
plat (cycle) ; replié, on n'a que des boutons groupe (tiroir). Pas d'ambiguïté pour l'utilisateur.

## Comportement responsive (axe largeur)

Le dock mesure la largeur disponible de son conteneur (ResizeObserver). Il calcule si la rangée
outils dépliée tient. Sinon, repli progressif (priority+) :

1. Replier les **formes** (7 boutons → `forme+`).
2. Si encore trop étroit, replier les **stylos** (2 boutons → `stylo+`).

Le repli est purement fonction de la largeur : aucune détection d'appareil. Un desktop étroit se
replie ; une tablette large reste dépliée. L'axe densité (rangées) est **indépendant** du repli.

## Architecture

### `src/core/dock-tools.ts` (helper pur) — **Modifier**
- Retirer la notion de catégorie (`DockCategory`, `dockToolsFor`).
- Exposer les jeux d'outils : `META_TOOLS = ['select','move','eraser']`, `PEN_TOOLS =
  ['pen','highlighter']`, `SHAPE_TOOLS` (inchangé), `WIDGET_TOOLS = ['text','graph']`.
- `isShapeTool` conservé ; ajouter `toolModeCount(tool)` / `hasModes(tool)` (au-dessus de
  `ShapeFactory.getModes`, ou helper équivalent testable) pour piloter le badge `+` et le cycle.
- Conserver `toolHasSettings` (utilisé pour le contenu de la rangée manipulation).
- Tests `tests/core/dock-tools.test.ts` mis à jour (suppression des cas catégorie, ajout des
  nouveaux jeux + `hasModes`).

### `src/store/useNoteStore.ts` — **Modifier**
- `activeCategory` vit dans `NoteTools.vue` (pas dans le store) : il disparaît avec la réécriture du composant.
- `lastShapeTool` conservé ; ajouter `lastPenTool` (mémoire du groupe stylos pour `stylo+`).
- Ajouter `dockDensity: Ref<0|1|2>` (compact/défaut/étendu) **persisté** en localStorage, avec
  défaut calculé (mobile = compact). Action `cycleDockDensity()`.
- `selectTool` : le re-tap ne bascule plus `toolSettingsOpen`. Ajouter le cycle de mode au re-tap
  d'un outil à plat multi-mode (ou exposer une action `cycleToolMode(tool)` appelée par le
  composant). `toolSettingsOpen` reste piloté par la densité, pas par le re-tap.

### `src/vue/NoteTools.vue` — **Réécriture**
- Suppression des onglets catégories.
- Rangée outils : méta (à plat) + stylos/formes (à plat ou repliés selon largeur) + `wdg` +
  undo/redo + `⋯` + (compact) pastille couleur + bouton « barre ».
- ResizeObserver pour l'état `collapsed` (formes, puis stylos).
- Rangées conditionnelles selon `dockDensity` : ruban (`ColorRibbon`), manipulation
  (`ZoomControls` + `ToolSettingsPanel`).
- Tiroirs (`Popover`) : formes (liste verticale existante), widgets, palette couleur compacte
  (réutilise `ColorRibbon`).

### `src/vue/components/controls/ToolSelector.vue` — **Modifier**
- Support du badge `+` (slot/flag quand `hasModes(tool)`).
- Au clic sur un outil **actif** multi-mode : émettre/appeler le **cycle** de mode au lieu de
  rien (aujourd'hui le re-tap est neutralisé côté store).

### `src/vue/components/ColorRibbon.vue` — **Réutilisé** (popover compact, sans modification a priori).
### `src/vue/components/ZoomControls.vue` — **Réutilisé** dans la rangée manipulation.
### `src/vue/components/ToolSettingsPanel.vue` — **Réutilisé** dans la rangée manipulation (au lieu du re-tap).
### `src/vue/components/Sidebar/NoteSidebar.vue` — **Modifier** : retirer la section Zoom (migrée au dock).
### `src/styles/pi-note.css` — **Modifier** : badge `+`, bouton « barre », rangées densité, pastille couleur compacte, responsive (le `@media (max-width: 600px)` est complété/remplacé par la logique de repli mesurée ; conserver les tailles tactiles).

## Hors-scope

- **Idée « undo/redo unique + slider temporel »** : reportée. La structure (undo/redo dans la
  rangée outils) la rendra branchable plus tard sans refonte.
- **Dissolution de la sidebar** en menu propre + promotion de la **Navigation** en aside
  permanent : chantier séparé, propre brainstorm. Ici on retire seulement la section Zoom de la
  sidebar (conséquence directe de la migration du zoom).
- Nettoyage du CSS mort éventuel des anciennes catégories.

## Critères de validation

- Sur écran large : tous les stylos et les 7 formes visibles à plat ; les 4 formes à modes
  portent un `+` ; re-tap d'une forme active cycle son mode.
- En réduisant la largeur : les formes se replient en `forme+`, puis les stylos en `stylo+` ;
  `forme+` ouvre le tiroir vertical (≤ 1 tap pour atteindre n'importe quelle forme/mode).
- Le bouton « barre » cycle 1/2/3 rangées ; le choix survit à un rechargement ; défaut mobile =
  compact.
- En compact, la pastille couleur rouvre le ruban actuel.
- Zoom et réglages d'outil (épaisseur/calque/options) accessibles dans la rangée étendue ;
  la sidebar n'affiche plus de section Zoom.
- Undo/redo accessibles en permanence dans toutes les densités et tous les états de repli.

## Écarts à l'implémentation (par rapport au design initial)

Décidés en revue de preview avec l'utilisateur, sans changer le principe (largeur auto ×
densité manuelle) :

- **Densité = poignée glissable, pas un bouton.** Le bouton « barre » est remplacé par une
  poignée sur le **bord supérieur** du dock (overlay absolu qui ne consomme pas de hauteur ;
  grip révélé au survol). Glisser vers le haut/bas change la densité ; un tap simple cycle.
  Nouvelle action store `setDockDensity(d)` (bornée) en plus de `cycleDockDensity`.
- **Rangée manipulation sous le dock.** Réglages outil + zoom forment la **dernière** rangée
  (ordre : poignée · ruban couleur · outils · manipulation), au lieu d'être au-dessus.
- **Badge `+` discret.** Un simple « + » dans le coin haut-droit, sans fond, **à l'intérieur**
  du bouton (pour ne pas être rogné par l'overflow de la rangée) ; bleu seulement si actif.
- **4e niveau de repli : ultra-compact.** Sous `forme+`/`stylo+`, quand ça déborde encore, le
  dock tombe à : `sélection · gomme · stylo+ · outils+ · couleur · ↶ ↷ · menu`. `outils+`
  ouvre un tiroir unique regroupant **déplacer + les 7 formes (avec modes) + widgets**.
- **Repli déclenché par `window.resize`/`orientationchange`**, pas par un `ResizeObserver` sur
  la rangée : le dock se dimensionne à son contenu, donc une fois replié sa largeur ne suit plus
  l'agrandissement de la fenêtre (l'observateur restait muet). Re-exécution si un resize survient
  pendant une mesure (pas de mise à jour perdue).
- **Dock centré, dimensionné au contenu, y compris sur mobile** (l'ancienne mise en pleine
  largeur laissait un vide à droite en ultra-compact). Le plafond `max-width: calc(100vw - 16px)`
  continue de déclencher le repli.
- **`toolSettingsOpen` supprimé** du store (le re-tap ne pilote plus de panneau ; les réglages
  vivent dans la rangée manipulation).
