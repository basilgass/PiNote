# Design — Refonte de l'interface (canvas d'abord)

Date : 2026-06-02
Statut : livré et mergé dans main — 5/5 phases (dock, ruban couleur, panneau réglages, tiroir, nettoyage). Reste seulement les points « à régler en live » (visuel épaisseur, repli très petite largeur).

## Contexte et objectif

Au fil des chantiers (sélection multiple, barre flottante, panneau Navigation), l'interface a
accumulé **plusieurs zones de commande** qui se ressemblent et se recouvrent : la barre d'outils
(`NoteTools`, deux rangées), la barre flottante de sélection, la sidebar à quatre panneaux, et
**sept bottom-sheets** déclenchés un peu partout. Résultat : on peut faire la même chose à
plusieurs endroits, la densité visuelle augmente, et la « simplicité d'usage » recherchée se
perd.

Objectif : **simplifier radicalement** l'interface autour d'un principe unique — **canvas
d'abord** — où le dessin occupe presque tout l'écran, une seule chrome est permanente, et tout
le reste est contextuel ou caché.

Usage cible : **tactile d'abord** (tablette / écran interactif), notamment en situation de
**présentation au tableau** où changer de couleur rapidement est essentiel. Pas de dépendance
au survol ni au curseur.

## Décisions de conception (validées)

| Sujet | Décision |
|---|---|
| Principe | **Canvas d'abord** : chrome permanente minimale, reste contextuel/caché |
| Chrome permanente | **Une seule barre en bas** (dock) + un **ruban de couleur fin** collé au-dessus |
| Apparition de l'UI contextuelle (tactile) | **Dock d'outils permanent** + **réglages attachés** (re-tap de l'outil actif) + **barre flottante** extensible pour la sélection |
| Position du dock | **En bas** de l'écran |
| Annuler / rétablir / menu | **Intégrés au dock** (à droite des outils) |
| Modèle de couleur | **Une seule couleur globale** partagée + **récents** (suppression de la mémoire couleur par outil et du toggle global/outil à 2 slots) |
| Accès couleur rapide | **Ruban de couleur fin** (~12px) calé sur le dock, presets toujours visibles, 1 tap |
| Menu `⋮` | **Tiroir latéral** caché par défaut, sections repliables : Navigation · Calques · Document |
| Outils géométriques | **Bouton scindé** « dernière forme utilisée ▾ » (la `▾` ouvre le sélecteur complet) |

## Architecture

### 1. La barre permanente (dock, bas de l'écran)

Une seule barre, de gauche à droite :

```
[✏ Dessin][◈ Widgets] | [sélection][déplacer][gomme] | [crayon][surligneur][⟨dernière forme⟩▾] | [↶][↷] | [⋮]
```

Et **collé juste au-dessus**, sur la même largeur : le **ruban de couleur** (voir §2).

- **Catégories** `✏ Dessin` / `◈ Widgets` : commutent le jeu d'outils de dessin. Les outils
  **méta** (sélection, déplacer, gomme) restent présents dans les deux catégories.
  - Dessin → crayon, surligneur, bouton formes.
  - Widgets → texte, graphe.
- **Bouton formes scindé** : la partie principale réactive la **dernière forme utilisée** (1 tap) ;
  la `▾` ouvre un sélecteur listant droite, segment, vecteur, cercle, rectangle, polygone, arc.
  Un nouvel état `lastShapeTool` (store) mémorise la dernière forme choisie.
- **↶ ↷** (annuler / rétablir) et **⋮** (menu) sont **dans la barre** (séparés des outils par un
  séparateur). Cela **absorbe** la « migration undo/redo » prévue dans le chantier sélection.
- Cible : la barre tient sur une largeur de tablette grâce au regroupement des formes ; sur très
  petite largeur, prévoir un repli des catégories (icône seule) — détail d'implémentation.

Cette barre **remplace** `NoteTools.vue` (deux rangées) et la **topbar de la sidebar**
(`undo/redo` + titre).

### 2. Ruban de couleur (accès couleur ultra-rapide)

- Bande horizontale fine (~10-14px), **largeur du dock**, collée juste au-dessus de lui.
- Affiche les **presets** (`getConfig().colorPresets`) en segments tactiles contigus ; le segment
  **actif** porte un repère (encadré + ergot). À l'extrémité, un **« + »** ouvre la palette
  complète (presets + **récents** + couleur personnalisée).
- **Comportement au tap d'un segment** (validé) :
  - *Si une sélection est active* → **recolore la sélection** (annulable, via `setSelectionColor`).
    Ceci **absorbe** l'étape « couleur commune » du chantier sélection.
  - *Sinon* → définit la **couleur de dessin courante** (`currentColor`).
- Encombrement quasi nul, presets toujours sous les yeux : répond au besoin « présentation,
  je saute de couleur en couleur ».
- Option différée (non bloquante) : ruban limité aux presets de l'utilisateur, appui long sur un
  segment pour le redéfinir.

### 3. Modèle de couleur (simplifié)

Remplace le système actuel à deux slots (`primaryColor` global + `toolMemory[tool].color`
par outil + `activeColorSlot`).

- Store : **`currentColor: ref<string>`** unique, partagée par tous les outils.
- Store : **`recentColors: ref<string[]>`** (taille plafonnée, ex. 8), alimentée à chaque
  nouvelle couleur choisie ; persistée avec le reste de l'état.
- `setColor(c)` : si `selectedIds` non vide → `setSelectionColor(c)` ; sinon `currentColor = c`.
  Dans les deux cas, pousse `c` dans `recentColors`.
- **Suppression** : `activeColorSlot`, `setActiveColorSlot`, la couleur dans `toolMemory`, les
  deux pastilles de `NoteTools`, le popover couleur de `NoteTools`.
- **Épaisseur** et **calque** restent gérés par outil/état comme aujourd'hui (hors-scope de la
  simplification couleur).
- Détail d'implémentation : la **transparence du surligneur** est une propriété de l'outil
  surligneur (rendu), pas de la couleur — elle survit au passage à la couleur unique (on partage
  la teinte, pas l'alpha de rendu).

### 4. Panneau de réglages de l'outil (re-tap)

- **Re-toucher l'outil déjà actif** ouvre un petit panneau **au-dessus du dock** contenant
  **épaisseur** et **calque** (la couleur est déjà couverte par le ruban).
- Re-toucher à nouveau (ou toucher ailleurs) le referme.
- Remplace les bottom-sheets `width` et `layer` de `NoteTools`.
- *Détail visuel de l'épaisseur (slider, pas, aperçu) à régler en live dans le preview.*

### 5. Barre flottante de sélection (conservée)

- Inchangée par rapport à l'étape 7 : `transform` (cycle de pivot) · `dupliquer` · `supprimer` ·
  `⋯` (menu : z-order, grouper / dégrouper, couleur).
- La couleur de la sélection est désormais accessible **aussi** (et surtout) via le ruban
  (recolore la sélection). L'entrée couleur du `⋯` peut rester comme accès à la **palette
  complète** (couleur personnalisée) pour la sélection.

### 6. Tiroir `⋮` (ancienne sidebar, cachée)

- `NoteSidebar` devient un **tiroir latéral** masqué par défaut, ouvert par le bouton `⋮` du dock
  (réutilise `store.sidebarOpen`).
- Sections repliables : **Navigation** · **Calques** · **Document**.
  - **Document** regroupe l'actuel panneau Canvas : pages, titre, fond, PDF, snap,
    **zoom / fit**, export PNG, enregistrer / charger, nouveau document, **tout effacer**.
    (Le zoom passe ici ; au tactile, le pincer-pour-zoomer reste le geste principal.)
- **Suppression de la section Propriétés** dédiée : les propriétés d'un objet sont gérées
  contextuellement par la **barre flottante** (et son `⋯`). La Navigation reste utile mais peu
  fréquente (confirmé par l'utilisateur) → sa place dans le tiroir est appropriée.
- L'`undo/redo` quitte la topbar de la sidebar (déplacé dans le dock).

### 7. Éléments retirés ou fusionnés (récapitulatif)

| Élément actuel | Devient |
|---|---|
| `NoteTools` (2 rangées, onglets, chips) | la **barre du bas** (dock) |
| topbar sidebar (titre + undo/redo) | undo/redo dans le dock ; titre dans Document |
| sidebar permanente | **tiroir** convoqué par `⋮` |
| section **Propriétés** | barre flottante + `⋯` (contextuel) |
| 2 pastilles couleur + toggle slot | **ruban** + `currentColor` unique |
| bottom-sheets `color` / `width` / `layer` / `zoom` / `clear` / `moreTools` | ruban / panneau réglages / tiroir |

## Articulation avec le chantier « sélection multiple »

| Étape sélection | Effet de ce redesign |
|---|---|
| 8 — Rotation des shapes | **Indépendante** — inchangée |
| 9 — Couleur commune | **Absorbée** par le ruban (recolore la sélection) |
| 10 — Migration undo/redo | **Absorbée** — ↶ ↷ rejoignent le dock |

## Découpage en phases (validé)

Chaque phase est livrable et vérifiable sur le build preview.

| # | Phase | Critère de test |
|---|---|---|
| 1 | **Barre du bas** : fusion de `NoteTools` en une barre unique (catégories + méta + outils + formes scindé + ↶ ↷ + ⋮) | preview : dessiner, changer d'outil, annuler, ouvrir le menu depuis la barre |
| 2 | **Ruban couleur** + modèle couleur global (`currentColor` + `recentColors`, remplace les 2 slots ; recolore la sélection si active) | preview : changer de couleur en 1 tap ; recolorer une sélection |
| 3 | **Panneau réglages outil** (re-tap → épaisseur / calque) | preview : re-toucher l'outil actif, régler épaisseur et calque |
| 4 | **Tiroir `⋮`** : sidebar masquée derrière le menu (Navigation · Calques · Document) | preview : ouvrir / fermer le tiroir, naviguer, régler le document |
| 5 | **Nettoyage** : retrait de la section Propriétés dédiée, des bottom-sheets obsolètes et du code couleur à 2 slots | preview : non-régression ; aucune voie morte |

## Notes d'implémentation

- Respecter les règles projet : **zéro `<style>`** dans les `.vue` (tout dans
  `src/styles/pi-note.css`), priorité au **store** (pas de prop drilling), IDs via `ShapeFactory`,
  handles en coordonnées monde (hit radius 14px écran).
- Extraire la logique pure testable quand c'est pertinent (composition du dock, modèle couleur),
  comme pour les helpers existants (`z-order`, `navigator-rows`, etc.). Le reste se vérifie en
  preview.
- Réutiliser `Popover.vue` pour le sélecteur de formes (`▾`) et la palette complète (`+`).
- Mettre à jour `.claude/docs/pinote.md` au fil des phases structurantes.

## Points à régler en live (preview, non bloquants)

- Visuel du **panneau épaisseur** (slider / pas / aperçu).
- Placement fin du **zoom / fit** (tiroir Document vs petit contrôle flottant) — pincer reste
  le geste principal au tactile.
- Repli du dock sur **très petite largeur** (catégories en icône seule, éventuel overflow).

## Hors-scope (cette refonte)

- La **rotation** des shapes (étape 8 du chantier sélection) — indépendante.
- La mémoire **couleur par outil** (volontairement supprimée ; réintroductible plus tard si le
  besoin « crayon noir + surligneur jaune persistants » se confirme).
- Refonte du **rendu** du canvas ou du pipeline de dessin.
