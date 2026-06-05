# Design — Rotation des shapes (étape 8 de la sélection multiple)

Date : 2026-06-04
Statut : livré et mergé dans main — 4/4 sous-étapes (8.1 fondations, 8.2 geste+session+undo, 8.3 accrochage distance-gated, 8.4 widgets). Reste seulement le hors-scope (champ d'angle éditable au clavier).
Spec parente : [`2026-06-01-selection-multiple-design.md`](./2026-06-01-selection-multiple-design.md) (étape 8 du découpage)

## Contexte et objectif

La refonte de la sélection multiple (étapes 0-7, mergées dans `main`) a livré le marquee, la
multi-sélection, le déplacement, la barre flottante, les groupes, le redimensionnement, le
panneau Navigation et le z-order. L'étape 5 a **posé l'UX de la rotation** (un mode
`rotation` présent mais **grisé** dans la barre) en différant l'implémentation, car elle a un
« impact contrat fort ».

Cette étape livre la rotation complète : faire **tourner une sélection** (objet seul,
multi-sélection libre ou groupe) au geste, avec persistance au rechargement.

### Pourquoi `rotate` est plus dur que `scale`

`AbstractPointShape` reconstruit ses champs paramétriques depuis `_points` via
`_syncFromPoints()`. Une mise à l'échelle **uniforme préserve l'alignement aux axes** (une
arête horizontale reste horizontale), donc ce re-sync ne casse rien. Une rotation **détruit**
cet alignement : c'est l'« impact contrat fort » annoncé dans la spec parente
(« getBounds() n'est plus la géométrie une fois tournées », refonte des shapes paramétriques).

## Décisions de conception (validées)

| Sujet | Décision |
|---|---|
| Représentation | **Hybride (« tourner la géométrie »)** — `rotate(angle, pivot)` transforme la géométrie réelle là où elle porte déjà l'orientation ; champ `angle` sérialisé **uniquement** pour les widgets `TextShape`/`GraphShape` |
| Geste | **Réutilisation des 4 poignées de coin** : en mode rotation, saisir un coin = tourner (Option « les coins cyclent ») |
| Pivot | **Coin opposé** (défaut) **ou centre** de la bbox — réutilise `PivotMode`/`resolvePivot` de l'étape 5, partagé entre resize et rotation |
| UI barre | **Deux toggles séparés** `mode` (resize ⇄ rotation) + `pivot` (coin ⇄ centre), plutôt qu'un cycle aveugle à 4 crans sur un seul bouton |
| Accrochage angulaire | **Distance-gated façon Tinkercad** : libre loin du pivot, paliers de 15° dans un disque `R_snap` ; visuel overlay + lecture d'angle ; **autonome** (hors `SnapManager`) |
| Boîte de sélection | **AABB conservée** (alignée aux axes, grandit pour englober l'objet tourné) ; boîte orientée différée |
| Undo/redo | Nouvelle entrée `{type:'rotate', ids, angle, pivot}`, session `begin/update/endSelectionRotate`, miroir exact de `scale` |

L'option « champ angle universel » (chaque shape porte un état de rotation ré-appliqué au
draw/bounds/snap/hitTest) a été **écartée** : invasive sur les 11 shapes, à contre-courant du
modèle existant où `translate`/`scale` sont déjà **destructifs**. Elle ne se justifierait que
pour un angle éditable/non-destructif, hors-scope ici.

## Architecture

### 1. Contrat de transformation — `rotate`

Nouvelle méthode du contrat `Adaptable`, pendant de `scale(factor, pivot)` :

```ts
/** Tourne la shape de `angle` radians autour du point `pivot`. */
rotate(angle: number, pivot: Point): void
```

Helper pur partagé (testable isolément) :

```ts
function rotatePoint(p: Point, angle: number, pivot: Point): Point {
  const dx = p.x - pivot.x, dy = p.y - pivot.y
  const cos = Math.cos(angle), sin = Math.sin(angle)
  return {
    x: pivot.x + dx * cos - dy * sin,
    y: pivot.y + dx * sin + dy * cos,
  }
}
```

**Principe unificateur** : après création, une transformation agit sur la **géométrie
canonique** de la shape, pas sur les points de construction. Pour la plupart des shapes la
géométrie canonique *est* `_points` (le défaut suffit) ; les shapes paramétriques overrident.

### 2. Stratégie par shape

| Shape | Stratégie `rotate` | Champ sérialisé neuf |
|---|---|---|
| `Line`, `Polygon`, `Segment` | **défaut `AbstractPointShape`** : tourne chaque `_point` puis `_syncFromPoints()` (aucune hypothèse d'axe ; pour `Line` le sync recopie juste les points dans x1/y1/x2/y2) | non |
| `Circle`, `Arc` | **couverts par le défaut `AbstractPointShape`** : leur `_syncFromPoints` dérive centre/rayon/angles des `_points`, et la rotation préserve les distances en décalant les directions → centre tourné, `radius` inchangé, `startAngle`/`endAngle` décalés automatiquement. **Pas d'override** (vérifié par lecture du code ; verrouillé par tests) | non |
| `Stroke` | **override propre** (étend `AbstractShape` directement, pas `AbstractPointShape`, et a déjà son propre `scale`) : tourne chaque point en préservant `t`/`pressure` | non |
| `Rectangle` | override : tourne `p1` et `p2` directement (l'orientation est portée par la direction `p1→p2`, `w` reste un scalaire). **Sa `scale` est aussi overridée** pour agir sur `p1`/`p2`/`w` et ne plus repasser par le `_syncFromPoints` 2pts aplatissant | non |
| `TextShape`, `GraphShape` | champ **`angle`** ; `rotate` tourne le coin `(x,y)` autour du pivot + `angle += angle` ; `scale` overridée pour agir sur les champs canoniques (pas de `_syncFromPoints`) ; `draw` enveloppé d'un `ctx.translate/rotate/translate` ; `getBounds`/`getSnapPoints`/`hitTest` calculés sur les **4 coins tournés** | **oui : `angle`** |
| `Group` | propage `rotate(angle, pivot)` aux enfants avec le **même pivot** | non (les enfants gèrent) |

> **Note (issue de la lecture de code au moment du plan)** : la version initiale de cette table listait `Circle`/`Arc` en override et n'isolait pas `Stroke`. La réalité du code est plus simple pour `Circle`/`Arc` (le défaut suffit) et impose un override propre pour `Stroke` (héritage direct d'`AbstractShape`). Les widgets voient aussi leur `scale` overridée (sinon `scale`-après-`rotate` corromprait `maxWidth`/`width`/`height` via le sync axis-aligned).

Implémentation par défaut dans `AbstractPointShape` (couvre Stroke/Polygon/Line/Segment) :

```ts
rotate(angle: number, pivot: Point): void {
  for (const p of this._points) {
    const r = rotatePoint(p, angle, pivot)
    p.x = r.x; p.y = r.y
  }
  this._syncFromPoints()
}
```

#### Le cas `Rectangle` (piège paramétrique)

Les deux `_points` du mode 2pts sont deux coins **opposés** d'un rectangle aligné aux axes.
Deux coins opposés **ne déterminent pas** un rectangle tourné (une diagonale admet une
infinité de rectangles), et `_syncFromPoints()` (2pts) ré-aplatit en forçant `p2.y = p1.y`.

Solution, dans l'esprit hybride (pas de champ `angle` pour Rectangle) : la géométrie
canonique post-création devient `p1`/`p2`/`w` (qui portent l'orientation, cf. `getCorners()`
qui dérive la perpendiculaire de la direction `p1→p2`). On override **`rotate` et `scale`**
pour transformer `p1`/`p2` directement (et garder `_points` cohérents pour l'overlay/hit-test),
sans repasser par le `_syncFromPoints` aplatissant. `_syncFromPoints` reste cantonné aux
phases de création/preview.

### 3. Session de rotation dans l'Engine + undo

Miroir exact de la session de scale (`_scaleSession`, lignes ~1342-1377 de `Engine.ts`).

- État : `_rotateSession: { ids: string[]; pivot: Point; startAngle: number; angle: number } | null`
- `beginSelectionRotate(handle: ResizeHandle, pivotMode: PivotMode)` : pivot via
  `resolvePivot(bounds, handle, pivotMode, pad)` (réutilisé tel quel), capture l'angle
  initial du coin saisi `startAngle = atan2(corner − pivot)`.
- `updateSelectionRotate(x, y)` :
  - `raw = atan2({x,y} − pivot) − startAngle`
  - **accrochage distance-gated** (cf. §4) → `target`
  - `delta = target − angle` ; si négligeable, abandonner
  - applique `rotate(delta, pivot)` sur chaque shape sélectionnée, `angle = target`
  - `_markGeometryDirty()` + `draw()`
- `endSelectionRotate()` : si `|angle|` dépasse un micro-seuil, pousse
  `{type:'rotate', ids, angle, pivot}` dans l'historique, vide `_redoStack`, `_safeSave()`.

Undo / redo (dans le `switch` d'application des entrées) :

```ts
} else if (entry.type === 'rotate') {
  // undo
  for (const id of entry.ids) this._shapes.find(s => s.id === id)?.rotate(-entry.angle, entry.pivot)
}
// redo : rotate(+entry.angle, entry.pivot)
```

Rotation autour d'un pivot **fixe** pendant tout le geste : transformation affine, inverse
exact (`rotate(-angle)`), cumul additif. Exactement le raisonnement de l'entrée `scale`
(cumul multiplicatif), transposé à l'additif.

### 4. Accrochage angulaire distance-gated (façon Tinkercad)

La précision se règle par la **distance du curseur au pivot**, sans clavier (tactile d'abord).

- `d = dist(pivot, curseur)`.
- `d < R_snap` → l'angle est quantifié au multiple de **15°** le plus proche.
- `d ≥ R_snap` → angle **libre**, suit exactement le curseur.
- `R_snap` : constante en **pixels écran**, projetée en monde via `viewScale` (comme le
  hit-radius des poignées, 14px).

**Visuel overlay** (pendant le geste de rotation uniquement) :
- un **disque** centré sur le pivot, rayon `R_snap`, avec des **traits tous les 15°**
  (accentuer 45°/90°), signalant la zone d'accrochage ;
- une **lecture d'angle** près du curseur (ex. « 30° »).

Ce mécanisme est **autonome** : il vit dans la session de rotation (`updateSelectionRotate`)
et le rendu overlay. Il **ne passe pas** par le `SnapManager`/`SpatialIndex` (qui reconstruit
un index spatial à partir des shapes — sans objet ici). On ne réutilise d'`AngleSnap` que
l'idée du pas de 15°, pas son code. **Zéro impact sérialisation** (purement visuel/transitoire).

### 5. UI — barre flottante + overlay

- **Barre** : `|mode|pivot|dup|del|menu|`. Deux toggles compacts (même gabarit que les autres
  boutons, pas de sélecteur segmenté large ni de séparateurs — on ne réintroduit pas ce que
  l'étape 7 avait retiré) :
  - `mode` : bascule **resize ⇄ rotation** (icône de l'état actif) ;
  - `pivot` : bascule **coin ⇄ centre**, **partagé** par resize et rotation (sémantique de
    pivot identique des deux côtés).
  - Le bouton rotation **grisé depuis l'étape 5 est activé**.
- **Overlay** : les **4 mêmes poignées de coin** servent au geste actif selon `mode`. En mode
  rotation, saisir un coin lance la rotation ; `hitSelectionHandle` est réutilisé. **AABB
  conservée** : la bbox de sélection reste alignée aux axes et grandit pour englober les
  objets tournés.
- Styles dans `src/styles/pi-note.css` (zéro `<style>` dans les `.vue`), priorité au store.

### 6. Sérialisation & rétro-compatibilité

- Seuls `TextShape` et `GraphShape` gagnent un champ `angle` dans leur `toJSON()`/`config`.
  Défaut `angle = 0` à la reconstruction → **aucun JSON existant à migrer**.
- Toutes les autres shapes persistent leur **géométrie déjà tournée** (points de Stroke,
  endpoints de Line, `startAngle`/`endAngle` d'Arc, `p1`/`p2`/`w` de Rectangle, centre de
  Circle). Rien de neuf à sérialiser.
- `Group.toJSON()` inchangé (sérialise récursivement ses enfants, déjà tournés).

### 7. Impact snap

- **Automatique** pour les shapes à géométrie tournée : `getSnapPoints()` de
  Stroke/Polygon/Line/Arc/Rectangle/Circle dérive déjà de coordonnées tournées, donc les
  candidats de snap suivent la rotation sans code supplémentaire. Le `SpatialIndex` se
  reconstruit à chaque mouvement à partir de `getSnapPoints()` — rien à changer.
- **Widgets** : `TextShape`/`GraphShape` doivent tourner leurs 4 coins de snap (et leurs
  bounds/hitTest) en appliquant `this.angle`.

## Découpage en sous-étapes testables

Chaque sous-étape est livrable et vérifiable indépendamment (`npm run build` + preview, ou
Vitest pour la sous-étape 1).

| # | Sous-étape | Critère de test |
|---|---|---|
| 8.1 | **Fondations modèle** : `rotate(angle, pivot)` sur toutes les shapes + `Group` + helper `rotatePoint` ; override `scale` de `Rectangle` corrigé | tests Vitest (miroir de `tests/shapes/scale.test.ts`) |
| 8.2 | **Geste + session Engine + undo** : toggle `mode` (rotation activé), saisie d'un coin → `begin/update/endSelectionRotate`, pivot coin/centre, AABB | preview : tourner un lot, undo/redo |
| 8.3 | **Accrochage distance-gated** : quantification 15° près du pivot, libre au loin, **disque + traits** sur l'overlay, lecture d'angle | preview : caler un 90° net en rentrant dans le disque, angle libre en sortant |
| 8.4 | **Widgets** : champ `angle` (`TextShape`/`GraphShape`), draw tourné, bounds/snap/hitTest tournés, sérialisation + rechargement | preview : tourner un texte/graphe, recharger (persistance) |

## Notes d'implémentation

- Réutiliser au maximum l'existant : `resolvePivot`/`handleCorners`/`scaleFactorFrom`
  (`src/core/selection-scale.ts`), `hitSelectionHandle`, et le patron de session de scale
  dans `Engine.ts`. La session de rotation en est le décalque additif.
- `rotatePoint` peut vivre dans `src/core/selection-scale.ts` (ou un `selection-rotate.ts`
  jumeau) pour rester testable hors DOM.
- Respecter les règles projet : zéro `<style>` dans les `.vue`, priorité au store, IDs via
  `ShapeFactory`, handles en coordonnées monde (hit radius 14px écran).
- Mettre à jour `.claude/docs/pinote.md` au fil des sous-étapes structurantes (skill
  `/sync-doc`), notamment le contrat `Adaptable` (ajout de `rotate`) et le champ `angle` des
  widgets.

## Hors-scope (cette étape)

- **Boîte de sélection orientée** : on garde l'AABB. Une boîte épousant l'orientation
  (rectangle penché) demanderait de stocker/dessiner une orientation de sélection et se
  complique en multi-sélection (objets tournés différemment) — différé.
- **Champ d'angle éditable au clavier** dans le panneau Propriétés (« tourner de 30° pile »).
  C'est le seul cas qui justifierait l'« option B » (angle non-destructif) ; non retenu tant
  que la rotation reste un geste à la poignée.
- **Rotation non-uniforme / cisaillement** : sans objet (la rotation est rigide).