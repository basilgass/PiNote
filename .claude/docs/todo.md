# PiNote — Todo & améliorations

## Outils / fonctionnalités

- [x] **A. Outil Texte** — Shape `Text` (outil `text`) : clic pour placer, saisie inline, rendu canvas, snap sur points existants
- [x] **B. Clear / Reset** — Exposer `engine.clearAll()` dans l'UI (bouton dans NoteHistory ou NoteTools) avec confirmation
- [ ] **C. Sélection multiple** — Drag-select ou Shift+clic pour grouper des shapes, puis déplacer/supprimer le groupe
- [x] **D. Outil Arrow** — Shape dérivée de Segment avec options `arrowStart`/`arrowEnd` (flèches aux extrémités)
- [x] **E. Export PNG/SVG** — Bouton export dans l'UI ; PNG via `Layer.exportPNG()` à agréger ; SVG = conversion shapes → SVG nodes

---

## Snap

- [ ] **F. IntersectionSnap** — Snap sur l'intersection calculée de deux segments/droites (stub en place dans `src/snap/strategies/`)
- [ ] **G. AngleSnap** — Contraindre les angles à 15°/30°/45°/90° lors du dessin de droites et segments (stub en place)
- [ ] **H. ProjectionSnap** — Snap sur la projection orthogonale d'un point sur un segment existant (stub en place)

---

## Persistance

- [x] **I. Multi-session localStorage** — Plusieurs "pages" nommées (`pi_note_draft_<id>` + index), actuellement une seule clé fixe
- [x] **J. Auto-expiry / timeout** — Sauvegarder un timestamp avec le draft ; warning si draft > N jours, proposition de suppression
- [x] **K. Export/Import JSON** — Télécharger le draft courant en `.json` / importer depuis fichier (backup manuel sans backend)
- [x] **L. Backend / database output** — `engine.syncRemote(url)` : POST JSON shapes vers URL configurable, sans changer l'architecture

---

## Performance / scalabilité

- [ ] **M. Rendu incrémental (dirty-flag)** — Ne redessiner que le layer modifié au lieu du `draw()` complet (`excludeLayer` existe mais non systématisé)
- [x] **N. Web Worker pour le snap** — Déplacer `SnapManager.snap()` dans un Worker pour ne pas bloquer le thread UI sur canvas très chargé
- [ ] **O. Virtualisation historique** — NoteHistory lent avec beaucoup de shapes → virtualiser la liste (sliding window ou `@tanstack/virtual`)

---

## Workflow / UX

- [ ] **P. Raccourcis clavier** — `Ctrl+Z/Y` undo/redo, `Suppr` supprime la sélection, `D` duplique, `Échap` désélectionne / annule polygone en cours
- [x] **Q. Grille visuelle toggleable** — Afficher/masquer la grille de snap dans le background (couplée à `snapGridEnabled`)
- [ ] **R. Propriétés de shape sélectionnée** — ⚠️ régressé par la refonte (juin 2026) : le panneau `ShapeProperties` a été supprimé. Seules la **couleur** (ruban + `⋯` barre flottante) et la transform restent. Voir AA.1 ci-dessous
- [ ] **S. Verrouillage de shape** — Propriété `locked: boolean` sur `Adaptable` — shape non déplaçable/supprimable par l'UI
- [ ] **T. Snapshots nommés** — `saveSnapshot(name)` dans localStorage, liste et restauration d'états nommés

---

## Refactoring / dette technique

- [ ] **U. Snap strategies manquantes** — Implémenter `AngleSnap`, `AxisSnap`, `IntersectionSnap`, `ProjectionSnap` (stubs en place dans `src/snap/strategies/`)
- [ ] **V. Unifier `_handlePositions` et le rendu** — `_drawSelectionOverlay` recalcule `gap` localement alors que `_handlePositions` le fait déjà — dédupliquer
- [ ] **W. Tests unitaires shapes** — Vitest sur `hitTest`, `getBounds`, `getSnapPoints` pour chaque shape (actuellement non couverts)
- [ ] **X. Composable `useToolMemory`** — Extraire la logique de mémoire par outil de `NoteTools.vue` vers un composable dédié
- [ ] **Y. Helper `_withWorldTransform` dans Engine** — Factoriser le pattern `ctx.save(); translate(tx,ty); scale(s,s); …; ctx.restore()` dupliqué ~10 fois (`_drawPointPreview`, `hoverSnap`, `clearHoldIndicator`, `_renderHoldFrame`, `_drawReference`, `_drawSelectionOverlay`, `_startTempFade`, `_commitCurrentShape`). Attention : `exportA4` utilise un transform local, **pas** `_viewTransform`
- [ ] **Z. Découper `Engine.ts`** — Le fichier dépasse 1280 lignes ; extraire `SelectionOverlayController` (bounding box + handles + hit-tests), `HoldIndicatorController` (FSM `pending/adjusting` + RAF) et `EnginePersistence` (load/save/export PNG+A4+JSON). Garder `Engine` comme orchestrateur

---

## Refonte interface « canvas d'abord » — hors-scope & différés (juin 2026)

Éléments laissés de côté pendant la refonte (5 phases livrées sur `feature/redesign-interface`).
Specs : `.claude/docs/specs/2026-06-02-redesign-interface-design.md`,
`2026-06-03-options-outil-design.md`, `2026-06-03-menu-tiroir-design.md`.

- [ ] **AA.1. Édition des propriétés d'une sélection** *(priorité haute — gap fonctionnel)* — une shape sélectionnée ne peut plus voir éditer ses **flèches / remplissage / style de trait / lissage / secteur** (panneau Propriétés supprimé). Réutiliser `ToolOptions.vue` (conçu réutilisable) lié à la shape via `store.updateShapeProps(id, patch)`, depuis la barre flottante (`⋯`) ou un panneau contextuel ; gérer la multi-sélection. Recoupe l'item **R**.
- [ ] **AA.2. Cadrage d'export A4** — déplacer la « fausse page » A4 (guide `pageFormat`, basculé par l'œil d'Exporter) sur le canvas pour **choisir la zone exportée** (pas seulement le recadrage automatique).
- [ ] **AA.3. Presets de couleur utilisateur** — limiter le ruban aux presets de l'utilisateur + **appui long** sur un segment pour le redéfinir (presets éditables). Voir spec redesign §2.
- [ ] **AA.4. Mémoire couleur par outil** — volontairement supprimée (couleur unique partagée). À réintroduire si le besoin « crayon noir + surligneur jaune persistants » se confirme.
- [ ] **AA.5. Persistance des options d'outil** — `toolOptionsMemory` (flèches, remplissage, style, lissage, secteur) n'est qu'en mémoire de session. À persister comme la couleur (`pi_note_colors`).
- [ ] **AA.6. Option « polygone fermé » par défaut** — écartée des options d'outil (pilotée par `finalize()` au dessin). À repenser si un vrai défaut souhaité.
- [ ] **AA.7. Rotation des shapes** — étape 8 du chantier sélection multiple, indépendante, déférée.
- [ ] **AA.8. Persistance de l'état du menu** — sections dépliées/repliées du tiroir non mémorisées entre sessions.
- [ ] **AA.9. Nouveaux formats d'export** — SVG / PDF (actuellement PNG + A4 PNG).
- [ ] **AA.10. Dette : `config.defaults.bezier`** — reste dans le schéma de config public mais sans consommateur interne (lissage désormais par outil). Déprécier / retirer si breaking accepté. Note : le payload public `tool-change` a perdu `bezier`.