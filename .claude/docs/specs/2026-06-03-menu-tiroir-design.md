# Design — Tiroir `⋮` repensé en menu (actions directes + sections)

Date : 2026-06-03
Statut : livré et mergé dans main (restructuration UI, pas de table d'étapes). Reste seulement le hors-scope (déplacer la fausse page A4, persistance de l'état déplié).

## Contexte et objectif

Le tiroir latéral (phase 4) est un empilement de sections repliables homogènes
(Navigation · Calques · Document) qui noie les actions fréquentes (nouveau, enregistrer,
exporter) dans la section Document et n'expose plus le **zoom** (composant `ZoomControls`
orphelin depuis la phase 1).

Objectif : transformer le tiroir en **menu** clair à deux registres — des **entrées d'action
directes** en haut (Fichier + Zoom) et des **sections repliables** en bas (Document · Calques ·
Navigation) — en réutilisant les composants existants et en comblant le gap zoom.

## Décisions de conception (validées)

| Sujet | Décision |
|---|---|
| Deux registres | **Entrées d'action** (icône + libellé, clic = agit) et **entrées dépliables / sections** (libellé + chevron) |
| Actions Fichier en haut | **Nouveau document · Ouvrir… · Enregistrer · Exporter ▾ · Zoom ▾** |
| Exporter | **Déplié, un item par ligne** : PNG · A4 auto · A4 portrait · A4 paysage. A4 portrait/paysage portent un **œil** d'aperçu de page (toggle `setPageFormat`) |
| Zoom | **Déplié en ligne**, réutilise `ZoomControls` (slider %, −/+, Tout afficher, 100 %) — couvre le cas PC non tactile. **Le format de page (A4) quitte le zoom** : c'est un guide visuel, exposé via l'œil d'Exporter |
| Sections | **Document** (réglages document) · **Calques** (tiroir dédié) · **Navigation** (arbre) |
| Calques | **Tiroir de premier niveau** (pas dans Document) — toggle fréquent en présentation |

## Structure cible

```
PiNote                                    ✕
──────────────────────────────────────────
📄  Nouveau document            (action, confirme)
📂  Ouvrir…                     (action, charge .json)
💾  Enregistrer                 (action, sauve .json)
⤓   Exporter           ▾   →   PNG
                                A4 auto
                                A4 portrait        👁  (aperçu page)
                                A4 paysage         👁  (aperçu page)
🔍  Zoom               ▾   →   ZoomControls (slider %, −/+, Tout afficher, 100 %)
──────────────────────────────────────────
▸  Document   →  Pages (+ Nouvelle · Pages…) · Titre · Fond · Snap · PDF
──────────────────────────────────────────
▸  Calques    →  visibilité des 3 calques
──────────────────────────────────────────
▸  Navigation →  arbre des objets
```

## Architecture

### `NoteSidebar.vue` (coquille du menu)
Devient le **menu** : topbar (titre + fermer), puis les **entrées d'action Fichier**, les deux
**dépliables Exporter / Zoom**, puis les **trois sections** repliables. Porte la logique des
actions déplacées depuis `SidebarPanelCanvas` :
- **Nouveau document** : `confirm()` puis `store.newDocument()`.
- **Ouvrir…** : input fichier caché `.json` → `store.importJSON(file)`.
- **Enregistrer** : `store.exportJSON()`.
- **Exporter** (déplié, un item par ligne) : `store.exportPNG('screen' | 'a4-auto' | 'a4-portrait' | 'a4-landscape')`. Les lignes A4 portrait/paysage portent un bouton **œil** (`eye`/`eye-slash`) qui bascule l'aperçu de page via `store.setPageFormat('a4-portrait' | 'a4-landscape')` ; l'œil n'exporte pas et ne ferme pas le tiroir. PNG et A4 auto n'ont pas d'aperçu (`pageFormat` ne couvre que portrait/landscape).
- **Zoom** (déplié) : `<ZoomControls />`. La rangée « Format de page » est **retirée** de `ZoomControls` (le guide A4 passe sous l'œil d'Exporter).

État local : `openExport`, `openZoom` (dépliables) ; `openDocument`, `openLayers`,
`openNavigator` (sections). **Fermeture du tiroir** après une action *terminale* (Nouveau,
Ouvrir, Enregistrer, une option d'export) ; les dépliables Zoom et les sections ne ferment pas.

### `SidebarPanelCanvas.vue` (contenu « Document », allégé)
Conserve **Pages (+ Nouvelle · Pages…), Titre, Fond (+ dimensions/couleur), Snap, PDF**.
**Retire** les blocs déplacés vers le menu : « Nouveau document », « Enregistrer / Charger »,
« Export PNG/A4 » (et leurs handlers `confirmNewDocument`, `onFileLoad`, refs d'input JSON).
Le libellé de section devient « Document » (déjà fait en phase 4).

### Composants réutilisés tels quels
`ZoomControls.vue` (Zoom), `PagesDialog.vue` (Pages…), `SidebarPanelLayers.vue` (Calques),
`SidebarPanelNavigator.vue` (Navigation).

## Comportement

- **Entrée d'action** : `role="button"`, clic → exécute puis ferme le tiroir (sauf dépliables).
- **Entrée dépliable** (Exporter, Zoom) : clic → bascule l'affichage en ligne sous l'entrée.
  Choisir une option d'export exécute l'export **et ferme** le tiroir ; ajuster le zoom **ne
  ferme pas** (on voit l'effet sur le canvas resté visible à gauche).
- **Section** (Document, Calques, Navigation) : clic → replie/déplie, ne ferme pas le tiroir.

## Tests

Aucune logique pure nouvelle : restructuration UI + recâblage d'appels store existants
(`newDocument`, `importJSON`, `exportJSON`, `exportPNG`, `fitView`/zoom via `ZoomControls`).
Vérification en preview (comme phases 1/3/4).

## Hors-scope

- **Déplacer la « fausse page » A4 (guide d'aperçu) sur le canvas pour cadrer la zone exportée** — l'aperçu est pour l'instant figé (recadrage automatique de la vue) ; le déplacement manuel de la zone A4 est une évolution future.
- Persistance de l'état déplié/replié du menu.
- Nouveaux formats d'export ou de fichier.
- Nettoyage du code mort résiduel (phase 5).
