# Design — Sélection multiple, groupes, redimensionnement & panneau de navigation

Date : 2026-06-01
Statut : livré et mergé dans main — étapes 0-8 livrées en propre ; 9 (couleur commune) et 10 (migration undo/redo) absorbées par la refonte interface (ruban couleur + dock). Reste seulement le hors-scope différé (7b, resize non-uniforme, édition d'un enfant isolé).

## Contexte et objectif

L'outil « sélection » de PiNote ne gère aujourd'hui qu'un seul objet : on clique sur une
shape pour la sélectionner, et trois handles (move / duplicate / delete) sont dessinés sur
l'overlay. On veut étendre cet outil pour :

1. Tracer un **rectangle de sélection** (marquee) qui sélectionne tout ce qui **touche** le
   rectangle — un fragment de l'objet dans le cadre suffit (intersection, pas inclusion).
2. Agir sur la **sélection multiple** : supprimer, changer la couleur, **regrouper** en une
   figure, **redimensionner**.
3. Remplacer le panneau **Historique** (devenu inadapté : la gomme destructive découpe un
   trait en plusieurs sous-segments, rendant la liste chronologique illisible) par un
   **panneau de navigation** listant les objets et synchronisé avec la sélection.

## Décisions de conception (validées)

| Sujet | Décision |
|---|---|
| Regroupement | **Groupe conteneur réversible** (pattern Composite) — objet `Group` possédant ses enfants, dégroupable |
| Redimensionnement | **Uniforme via les 4 coins** (proportionnel), pivot = coin opposé |
| UI des actions | **Barre flottante** (actions rapides) **+ panneau Propriétés** (réglages fins) |
| Geste de sélection | **Auto** : clic sur objet = select/move ; glisser sur le vide = marquee ; Shift+clic = ajouter/retirer |
| Panneau navigation | **Arbre lecture seule** synchronisé à la sélection ; conçu pour accueillir le z-order plus tard |
| Portée de la sélection | **Premier niveau uniquement** — on sélectionne un groupe entier, pas un enfant isolé sans dégrouper |
| Z-order (drag-drop) | **Différé** en fin de chantier |
| Migration undo/redo vers `NoteTools.vue` | **Différée** en fin de chantier ; provisoirement dans le panneau Navigation |

## Architecture

### 1. Modèle de données — `Group` (Composite)

Nouveau `src/shapes/Group.ts` implémentant le contrat `Adaptable` comme n'importe quelle
shape. L'Engine, le snap, la sérialisation et le rendu manipulent des `Adaptable` sans avoir
à connaître l'existence des groupes.

- **Possession** : le `Group` contient ses enfants. Ceux-ci quittent le niveau racine de
  `Engine._shapes` et vivent à l'intérieur du groupe. `_shapes` ne contient donc que des
  éléments de premier niveau (shapes simples ou groupes).
- Méthodes propagées / agrégées :
  - `draw(ctx)` — itère les enfants
  - `translate(dx, dy)` / `scale(factor, pivot)` — propagent à tous les enfants
  - `getBounds()` — union des bounds des enfants
  - `hitTest(x, y, tol)` — vrai si un enfant est touché
  - `intersectsRect(rect)` — vrai si un enfant intersecte
  - `getSnapPoints()` / `getSegments()` / `getCircles()` — concaténation des enfants
  - `toJSON()` — sérialise récursivement (type `'group'`, tableau `children`)
- **Dégroupage** : retirer le `Group` de `_shapes`, réinsérer ses enfants à la position du
  groupe (z-order préservé).
- IDs : `group-N` via le compteur statique `ShapeFactory`.
- `ShapeFactory.fromJSON()` : reconnaît `type === 'group'`, reconstruit récursivement les
  enfants.

### 2. État de sélection multiple

- Engine : remplacer `_selectedShapeId: string | null` par **`_selection: Set<string>`**
  (+ accès ordonné si besoin pour la bbox). La sélection porte sur les éléments de premier
  niveau de `_shapes`.
- Store : `selectedIds: ref<string[]>`. Conserver un getter `selectedShapeId`
  (= l'unique élément si `selectedIds.length === 1`, sinon `null`) pour la rétro-compatibilité
  du panneau Propriétés mono-objet et du code existant de `NoteCanvas`.
- Actions store : `selectMany(ids)`, `toggleInSelection(id)`, `clearSelection()`,
  `groupSelection()`, `ungroupSelection()`, `setSelectionColor(c)`, `deleteSelection()`,
  `duplicateSelection()`, `scaleSelection(factor, pivot)`.

### 3. Test d'intersection rectangle « qui touche »

Nouvelle méthode du contrat `Adaptable` : **`intersectsRect(rect: Bounds): boolean`**.

- Implémentation par défaut dans `AbstractShape` : test segments (via `getSegments()`) vs
  rectangle + test de bounds (un objet entièrement dans le cadre, ou le cadre entièrement
  dans l'objet).
- `Circle` / `Arc` : override (intersection cercle/arc vs rectangle).
- `Group` : au moins un enfant intersecte.
- `Stroke` : au moins un segment intersecte.

Marquee : glisser sur le vide → rectangle pointillé sur l'overlay → au `pointerup`,
sélectionne tous les éléments de premier niveau dont `intersectsRect(marqueeRect)` est vrai.

### 4. Contrat de transformation — `scale`

Nouvelle méthode du contrat : **`scale(factor: number, pivot: Point): void`**, pendant de
`translate(dx, dy)`.

- Chaque shape met ses points / champs cache à l'échelle autour du pivot :
  `p' = pivot + (p - pivot) * factor`.
- `width` est multipliée par `factor` (cohérence visuelle du trait).
- `TextShape` : `fontSize × factor` (+ bounding box). `GraphShape` : bounding box × factor.
- `Group` : propage `scale(factor, pivot)` aux enfants avec le **même pivot**.
- Multi-sélection sans groupe : `scale` appliquée à chaque élément autour du **pivot commun**
  (coin opposé de la bounding box globale de la sélection).

### 5. Overlay de sélection (poignées de redimensionnement)

- L'Engine calcule la **bounding box de la sélection** (union des bounds des éléments
  sélectionnés).
- Sur l'overlay : contour de la bbox + **4 poignées de coin** (resize). Pas de poignée de
  déplacement (le déplacement = glissé dans la bbox, décision Phase 3). Pas de poignée
  centrale (référence d'échelle instable près du centre — voir §6, toggle de pivot).
- Interaction : glisser un coin = `scale` uniforme. Le **pivot** dépend du toggle de pivot de
  la barre flottante : `coin opposé` (défaut) ou `centre` de la bbox. Facteur =
  `dist(pivot, souris) / dist(pivot, coin_au_départ)` (stable car pivot ≠ coin tiré dans les
  deux cas). Glisser l'intérieur de la bbox = translate de toute la sélection.
- Hit radius des poignées : 14px écran (cohérent avec l'existant), projection monde→écran via
  `viewX/viewY/viewScale`.
- **Tactile d'abord** : l'usage principal est sur tablette / écran interactif, donc **pas de
  raccourci clavier** (pas d'Alt pour le centré) — le pivot se choisit via un bouton-toggle,
  dans l'idiome des outils multi-mode existants (`ShapeFactory.getModes` / `toolModes`).
- **Mode rotation** : la barre porte un sélecteur de mode `redimensionner` / `rotation`.
  L'étape 5 livre uniquement le mode redimensionner ; le bouton rotation est **présent mais
  grisé** (pose l'UX). La rotation complète fait l'objet de l'**étape 8** (impact contrat
  fort : nouvelle méthode `rotate(angle, pivot)` sur toutes les shapes + sérialisation + snap,
  shapes paramétriques alignées aux axes à repenser).

### 6. UI des actions — barre flottante + panneau Propriétés

- **Barre flottante** : nouveau composant `src/vue/components/SelectionToolbar.vue`,
  positionné en coordonnées **écran** au-dessus de la bbox (projection monde → écran via la
  view transform). Actions rapides : supprimer, dupliquer, **grouper** (visible si ≥ 2
  éléments), **dégrouper** (visible si un groupe est sélectionné). Apparaît quand la
  sélection est non vide, disparaît sinon. Styles dans `src/styles/pi-note.css` (aucun
  `<style>` dans le `.vue`).
  - **Mise à jour (Phase 3 livrée) :** les **handles canvas** (move ✛ / duplicate ⧉ /
    delete ✕) ont été **retirés** ; la barre flottante est désormais l'**unique interface
    d'actions** de la sélection. Le déplacement se fait en glissant n'importe où dans la bbox
    (pas de bouton « déplacer »). Phase 3 livre **dupliquer + supprimer**. Boutons à ajouter
    dans cette barre par la suite : **grouper / dégrouper** (étape 4) et
    **réordonner / z-order** (étape 7). La barre est conçue pour être facilement extensible.
  - **Mise à jour (Étape 5) :** la barre gagne une **section transformation**, visuellement
    **séparée** (séparateur) de la section actions (grouper/dégrouper/dupliquer/supprimer).
    Section transformation : **sélecteur de mode** `redimensionner` (actif) / `rotation`
    (grisé, future) + **toggle de pivot** `coin opposé` ⇄ `centre` (visible en mode
    redimensionner). Le toggle de pivot remplace l'Alt façon Photoshop (cible tactile).
  - **Mise à jour (Étape 7 — refonte) :** avec l'arrivée du z-order, la barre était devenue
    trop large. Elle est **refondue en `|transform|duplicate|delete|menu|`** : `transform` =
    un bouton qui **cycle le pivot** au tap (corner ⇄ center, idiome tap-to-cycle de PiNote ;
    plus de sélecteur de mode ni de séparateurs) ; `menu` = **bottom-sheet** (`Popover.vue`)
    extensible contenant le **z-order** (4 actions), **grouper / dégrouper** (contextuels) et
    la **couleur commune** (emplacement réservé/grisé, étape 9). Décision : **pas de
    long-press** (peu découvrable, risqué au tactile, incohérent avec le tap-to-cycle). Le
    type scale/rotate n'a plus de contrôle UI tant que la rotation est déférée.
- **Panneau Propriétés** : `Sidebar/ShapeProperties.vue` étendu pour la multi-sélection —
  compte d'objets, éditeur de **couleur commune** (appliquée à tous via `setSelectionColor`),
  boutons grouper / supprimer.

### 7. Panneau de navigation (remplace l'Historique)

- `Sidebar/SidebarPanelHistory.vue` → **`Sidebar/SidebarPanelNavigator.vue`** : arbre des
  éléments de premier niveau. Les groupes sont **dépliables** (enfants listés en dessous,
  en lecture seule). Clic sur une ligne ↔ sélection canvas (**bidirectionnel**, multi via
  Shift). Œil (visibilité) + poubelle par ligne, comme aujourd'hui.
- **Ordre figé** (création) pour cette version, mais la structure de données et le composant
  sont conçus pour accueillir le **drag-drop z-order** en étape finale.
- L'ancien `NoteHistory.vue` autonome et la section Historique du sidebar deviennent
  muets / cachés.
- Les boutons undo/redo restent **provisoirement** dans l'en-tête de ce panneau.
- **Mise à jour (Étape 6 livrée) :** modèle d'arbre extrait dans le helper pur
  `src/core/navigator-rows.ts` (`buildNavigatorRows`, testé) ; état de dépliage local
  (`expanded`). Sélection **premier niveau** : cliquer un enfant sélectionne son groupe parent.
  `SidebarPanelHistory.vue` **supprimé**. UX affinée : pas de colonne vide à gauche, **chevron
  placé après** le titre `Groupe (N)`, **double-clic** sur une ligne de groupe = plier/déplier
  (sans sélectionner, via un timer simple/double clic), enfants nettement plus indentés.
  Section renommée « Navigation » (classe CSS `.sec-history` conservée comme hook de mise en
  page). Bug corrigé au passage : `Engine.destroyById` ne poussait **aucune** entrée
  d'historique → la suppression par ligne n'était pas annulable et corrompait la pile d'undo
  (symptôme : undo d'un groupe supprimé depuis le panneau restaurait les enfants sans le
  groupe). Désormais annulable via une entrée `bulk`.

### 8. Undo / Redo

- La logique reste dans l'Engine.
- Les **nouvelles opérations deviennent annulables** : nouveaux types d'entrées d'historique
  pour `group` / `ungroup`, `scale`, suppression multiple, changement de couleur. Toute
  nouvelle action vide le `_redoStack` (règle existante conservée).
- **Redimensionnement (étape 5)** : entrée `{type:'scale', ids, factor, pivot}`, cumul du
  geste (session `beginSelectionScale` / `endSelectionScale`, seuil pour ignorer un
  micro-geste). Undo = `scale(1/factor, pivot)` sur chaque id ; redo = `scale(factor, pivot)`.
  Le pivot étant fixe pendant tout le glissé, le cumul du facteur est multiplicatif et
  l'inverse est exact (transformation affine uniforme). Sur le modèle de l'entrée `move`.
- **Suppression par ligne (étape 6)** : `Engine.destroyById` pousse désormais une entrée
  `bulk` (auparavant aucune → suppression non annulable, pile d'undo corrompue). Cohérent avec
  `deleteSelection`.

## Découpage en étapes testables sur le build preview

Chaque étape est livrable et vérifiable indépendamment (`npm run build` + preview, ou Vitest
pour l'étape 0).

> **Ordre révisé (2026-06-01)** : la « couleur commune » a été déplacée en fin de chantier
> (après le z-order). Elle n'a aucune dépendance amont et profite d'arriver après les groupes
> et le panneau Navigation (foyer naturel pour une édition de propriétés multi/groupe). Les
> étapes 0-7 sont **livrées et mergées dans `main`**.

| # | Étape | Critère de test |
|---|---|---|
| 0 | ✅ **Fondations modèle** : `scale(factor, pivot)` + `intersectsRect(rect)` sur toutes les shapes | tests unitaires Vitest |
| 1 | ✅ **Marquee + multi-sélection** : glisser sur le vide → rectangle → surligne tout ce qui touche ; Shift+clic ajoute/retire | preview : tracer un cadre, voir la sélection multiple |
| 2 | ✅ **Déplacement de la sélection** (translate du lot) + bbox overlay | preview : déplacer plusieurs objets d'un coup |
| 3 | ✅ **Barre flottante** : supprimer + dupliquer la sélection (handles canvas retirés) | preview : supprimer / dupliquer le lot |
| 4 | ✅ **Grouper / Dégrouper** (`Group` + sérialisation + undo) ; boutons grouper/dégrouper dans la barre | preview : grouper, déplacer en bloc, dégrouper, recharger (persistance) |
| 5 | ✅ **Redimensionnement** (poignées de coin → `scale` ; toggle de pivot coin opposé/centre ; sélecteur de mode resize/rotation avec rotation grisée ; undo `scale`) | preview : redimensionner le lot, centré et par coin opposé |
| 6 | ✅ **Panneau Navigation** remplace l'Historique (arbre, sync bidirectionnelle, œil/suppr) ; undo/redo y restent provisoirement | preview : naviguer, sélectionner depuis l'arbre, déplier un groupe |
| 7 | ✅ **Z-order** (boutons + glisser pointer-based dans le navigateur ; refonte de la barre en menu) ; *entrer/sortir d'un groupe reporté en 7b* | preview : réordonner (boutons + glisser) |
| 8 | ✅ **Rotation des shapes** (`rotate(angle, pivot)` hybride : géométrie tournée + champ `angle` pour les widgets ; session Engine + undo ; accrochage distance-gated façon Tinkercad ; mode rotation activé dans la barre) — spec dédiée `2026-06-04-rotation-design.md` | preview : tourner une sélection, recharger (persistance) |
| 9 | **Couleur commune** (action rapide barre + éditeur de propriétés multi/groupe dans le panneau Propriétés) | preview : recolorer le lot |
| 10 | *(nettoyage)* **Migration undo/redo** vers `NoteTools.vue` | preview : undo/redo depuis la barre d'outils |

## Notes d'implémentation

- L'ordre est choisi pour que **chaque phase ait de la valeur seule** : la multi-sélection +
  déplacement (1-2) est utile même sans groupes ; le redimensionnement (5) fonctionne sur une
  multi-sélection libre, sans dépendre des groupes (4).
- L'étape 0 (modèle pur, testable unitairement) ouvre le chantier ; le panneau Navigation (6)
  bascule l'Historique pour ne pas casser la navigation pendant le développement. La rotation
  (8) introduit le contrat `rotate` ; la couleur commune (9) profite des groupes et du
  navigateur ; la migration undo/redo (10) ferme la marche.
- Respecter les règles projet : zéro `<style>` dans les `.vue` (tout dans
  `src/styles/pi-note.css`), priorité au store (pas de prop drilling), IDs via
  `ShapeFactory`, handles en coordonnées monde (hit radius 14px écran).
- Mettre à jour `.claude/docs/pinote.md` au fil des étapes structurantes (skill `/sync-doc`).

## Hors-scope (cette itération)

- Sélection / édition d'un enfant isolé à l'intérieur d'un groupe sans dégrouper.
- Redimensionnement non-uniforme (étirement X/Y indépendant → ellipses).
- **Rotation de la sélection** : désormais **planifiée en étape 8** (le mode est posé dans
  l'UI dès l'étape 5, bouton grisé). Impact contrat fort : nouvelle méthode
  `rotate(angle, pivot)` sur toutes les shapes + `Group`, sérialisation d'un angle, snap à
  adapter, et refonte des shapes paramétriques alignées aux axes (`Rectangle`, `Circle`,
  `TextShape`, `Arc`, `GraphShape`) dont `getBounds()` n'est plus la géométrie une fois
  tournées. Mérite sa propre phase de brainstorming/spec avant exécution.
- **Entrer/sortir d'un objet d'un groupe par glisser** : reporté en **étape 7b future** (le
  z-order de l'étape 7 ne couvre que le réordonnancement de premier niveau). La réaffectation
  parent/enfant (drop-target imbriqué + cas d'undo) mérite son propre plan.
- Migration des boutons undo/redo (étape 9, nettoyage).