# Design — Options de tracé par outil (panneau de réglages)

Date : 2026-06-03
Statut : livré et mergé dans main (livrable unique, pas de table d'étapes). Reste seulement le hors-scope (persistance des options, refonte de ShapeProperties).

## Contexte et objectif

La phase 3 de la refonte a introduit un panneau de réglages ouvert par re-tap de l'outil
actif, mais limité à **épaisseur** + **calque**. L'ancien panneau « Propriétés » exposait
davantage d'options de tracé (style de trait, flèches, lissage, fermé, secteur, remplissage)
— mais uniquement pour une shape **déjà sélectionnée**, donc en correction *a posteriori*.

Objectif : exposer ces options dans le **panneau outil** comme **défauts du prochain tracé**,
mémorisés **par outil**. On pourra ainsi régler « vecteur avec flèche » ou « rectangle rempli »
avant de dessiner.

## Décisions de conception (validées)

| Sujet | Décision |
|---|---|
| Mémoire | **Par outil** (comme l'épaisseur) : chaque outil garde ses options |
| Périmètre | **Parité** avec l'ancien panneau Propriétés (toutes les options de tracé applicables) |
| Modèle de données | Carte dédiée `toolOptionsMemory: Record<ToolType, ToolOptions>` (sans toucher `ToolConfig`/`toolMemory`) |
| UI | Composant réutilisable `ToolOptions.vue`, monté dans `ToolSettingsPanel` sous épaisseur/calque |
| `ShapeProperties.vue` | **Non refondu** (retiré en phase 5 ; `ToolOptions` y sera réutilisé pour l'édition de sélection) |

## Modèle de données

```ts
interface ToolOptions {
  lineStyle: LineStyle          // 'solid' | 'dashed' | 'dotted'
  arrowStart: boolean
  arrowEnd: boolean
  arrowStyle: ArrowStyle        // 'filled' | 'open'
  bezier: boolean               // lissage (crayon)
  fill: boolean
  fillOpacity: number           // 0.05–1
  sector: boolean               // arc
}
```

> **Note `closed` (polygone) retiré du périmètre** : `Polygon.closed` est déterminé
> par `finalize(closed)` **pendant le dessin** (fermeture interactive du tracé), pas par une
> option pré-réglée. Le proposer comme défaut d'outil n'aurait pas d'effet fiable. L'option
> « fermé » reste éditable *a posteriori* sur une sélection (phase 5). Le remplissage du
> polygone, lui, est conservé (il s'applique quand le polygone est fermé).

- Store : `toolOptionsMemory = reactive<Record<ToolType, ToolOptions>>(...)`, initialisé par des
  défauts par outil. Les **options actives** = `toolOptionsMemory[tool.tool]` (source unique,
  clé = outil courant). Aucune logique de restauration dans `selectTool` (la mémoire *est* la
  source).
- `bezier` y est **consolidé** : le toggle global `engine.bezier` est désormais alimenté par
  l'option de l'outil courant (au lieu de `tool.bezier`).
- Persistance : non requise (cohérent avec `toolMemory` actuel, en mémoire de session). Hors-scope.

### Défauts par outil

Tous neutres, sauf le vecteur (flèche à l'arrivée, conforme au comportement actuel de
`ShapeFactory.create`) et le lissage crayon activé :
`lineStyle='solid'`, `arrowStart=false`, `arrowEnd=false` (**vecteur : `true`**),
`arrowStyle='filled'`, `bezier=true`, `fill=false`, `fillOpacity=0.3`, `sector=false`.

## Capacités par outil (sections affichées)

Helper pur `src/core/tool-options.ts` : `toolOptionFlags(tool)` → quelles sections montrer,
dérivé des capacités réelles des classes de shapes (`canHaveArrows` : Segment, Arc ;
`canBeFilled` : Circle, Rectangle, Polygon, Arc) et des règles par outil. Mapping figé :

| Outil | Sections en plus de épaisseur + calque |
|---|---|
| crayon (`pen`) | lissage |
| surligneur (`highlighter`) | — |
| droite (`line`) | style de trait |
| segment | style de trait, flèches (+ style) |
| vecteur (`vector`) | style de trait, flèches (+ style) — défaut flèche arrivée |
| cercle (`circle`) | remplissage (+ opacité) |
| rectangle | remplissage (+ opacité) |
| polygone (`polygon`) | remplissage (+ opacité) |
| arc | secteur, flèches (+ style), remplissage (+ opacité) |
| texte, graphe | — |
| sélection, déplacer, gomme | aucun panneau (déjà géré par `toolHasSettings`) |

Le style de flèche (plein/ouvert) ne s'affiche que si une flèche (départ ou arrivée) est active,
comme dans `ShapeProperties`.

## Composant `ToolOptions.vue`

- Réutilisable : prend les valeurs courantes + les flags de sections + émet les changements.
- Rend les sections conditionnelles avec les mêmes contrôles visuels que `ShapeProperties`
  (toggles style de trait ; toggles flèche départ/arrivée + style ; toggles lissage / fermé /
  secteur / remplissage ; slider opacité).
- Lié à `toolOptionsMemory[tool.tool]` dans le store ; monté dans `ToolSettingsPanel` sous les
  sections épaisseur et calque.
- Réutilisable en **phase 5** pour éditer une sélection (lié alors à une shape via
  `updateShapeProps`).

## Application aux nouveaux tracés

- `ShapeStartConfig` : ajout de `sector` (les autres — `arrowStart`, `arrowEnd`, `arrowStyle`,
  `lineStyle`, `fill`, `fillOpacity` — y sont déjà et sont lus par le constructeur
  `AbstractShape`).
- `NoteCanvas.startNewShape` : transmet les options de l'outil courant
  (`toolOptionsMemory[resolved.tool]`) à `engine.beginDraw`, et règle `engine.bezier` depuis
  l'option `bezier` de l'outil.
- `ShapeFactory.create` : injecte `sector` (Arc) dans l'`ArcConfig` dégénéré (les autres
  options sont déjà posées dans `ShapeOptions` via le constructeur).

## Tests

- `tool-options.ts` (flags par outil + défauts) : unitaire (Vitest).
- Store (`toolOptionsMemory`, setters), création (options appliquées au tracé) et UI : preview.

## Hors-scope

- Persistance des options (session uniquement, comme `toolMemory`).
- Refonte de `ShapeProperties.vue` / édition de sélection (phase 5).
- Nouvelles options non présentes dans l'ancien panneau.
