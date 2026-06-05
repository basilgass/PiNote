# PiNote — Todo & améliorations

> **Révision 2026-06-05** — vérifié au git/code.
> **Légende priorité** : 🔴 haute · 🟠 moyenne · 🟢 basse — effort indicatif ~S (≤½ j) · ~M (1–2 j) · ~L (≥3 j).
> `caduc` = l'entrée ne correspond plus au code actuel. `⟶ à cocher après OK` = vérifié livré, case laissée à valider.

## Outils / fonctionnalités

- [x] **A. Outil Texte** — Shape `Text` (outil `text`) : clic pour placer, saisie inline, rendu canvas, snap sur points existants
- [x] **B. Clear / Reset** — Exposer `engine.clearAll()` dans l'UI (bouton dans NoteHistory ou NoteTools) avec confirmation
- [x] **C. Sélection multiple** — Drag-select ou Shift+clic pour grouper des shapes, puis déplacer/supprimer le groupe. **Livré et mergé** (chantier complet, étapes 0-8). Spec : `specs/2026-06-01-selection-multiple-design.md`.
- [x] **D. Outil Arrow** — Shape dérivée de Segment avec options `arrowStart`/`arrowEnd` (flèches aux extrémités)
- [x] **E. Export PNG/SVG** — Bouton export dans l'UI ; PNG via `Layer.exportPNG()` à agréger ; SVG = conversion shapes → SVG nodes

---

## Snap

- [ ] **F. IntersectionSnap** — Snap sur l'intersection calculée de deux segments/droites. *Vérifié : `src/snap/strategies/IntersectionSnap.ts` est un stub vide.* 🟢 ~M
- [ ] **G. AngleSnap** — Contraindre les angles à 15°/30°/45°/90° lors du dessin de droites et segments. *Stub vide ; distinct du snap de rotation 15° (livré, autonome dans l'Engine).* 🟠 ~M
- [ ] **H. ProjectionSnap** — Snap sur la projection orthogonale d'un point sur un segment existant. *Stub vide.* 🟢 ~M

> **F/G/H font doublon avec U** (même périmètre). À traiter comme un seul lot « stratégies snap restantes ».

---

## Persistance

- [x] **I. Multi-session localStorage** — Plusieurs "pages" nommées (`pi_note_draft_<id>` + index), actuellement une seule clé fixe
- [x] **J. Auto-expiry / timeout** — Sauvegarder un timestamp avec le draft ; warning si draft > N jours, proposition de suppression
- [x] **K. Export/Import JSON** — Télécharger le draft courant en `.json` / importer depuis fichier (backup manuel sans backend)
- [x] **L. Backend / database output** — `engine.syncRemote(url)` : POST JSON shapes vers URL configurable, sans changer l'architecture

---

## Performance / scalabilité

- [ ] **M. Rendu incrémental (dirty-flag)** — Ne redessiner que le layer modifié au lieu du `draw()` complet. *Vérifié : `excludeLayer` existe (`Engine.draw`) mais non systématisé.* 🟢 ~L
- [x] **N. Web Worker pour le snap** — Déplacer `SnapManager.snap()` dans un Worker pour ne pas bloquer le thread UI sur canvas très chargé

---

## Workflow / UX

- [ ] **P. Raccourcis clavier** — `Ctrl+Z/Y` undo/redo, `Suppr` supprime la sélection, `D` duplique, `Échap` désélectionne / annule polygone en cours. *Vérifié : seul `Échap` est géré (`NoteCanvas.vue`) ; le reste manque.* 🔴 ~S (meilleur rapport usabilité/effort, surtout poste PC)
- [x] **Q. Grille visuelle toggleable** — Afficher/masquer la grille de snap dans le background (couplée à `snapGridEnabled`)
- [x] **R. Propriétés de shape sélectionnée** — **Livré et mergé** (2026-06-05) : édition depuis la barre flottante (popover restructuré, couleur/épaisseur/style + flèches/remplissage/secteur pour l'objet unique). Spec : `specs/2026-06-05-barre-selection-edition-design.md`. **Doublon avec AA.1.**
- [ ] **S. Verrouillage de shape** — Propriété `locked: boolean` sur `Adaptable` — shape non déplaçable/supprimable par l'UI. *Explicitement laissé hors-scope par `specs/2026-06-05-barre-selection-edition-design.md`.* 🟢 ~M
- [ ] **T. Snapshots nommés** — `saveSnapshot(name)` dans localStorage, liste et restauration d'états nommés. 🟢 ~M

---

## Refactoring / dette technique

- [ ] **U. Snap strategies manquantes** — Implémenter `AngleSnap`, `AxisSnap`, `IntersectionSnap`, `ProjectionSnap` (stubs vides confirmés dans `src/snap/strategies/`). **Englobe F/G/H** + `AxisSnap`. 🟠 ~L (lot)
- [ ] **W. Tests unitaires shapes** — Vitest sur `hitTest`, `getBounds`, `getSnapPoints` pour chaque shape. *Partiellement entamé : `scale`/`rotate` sont couverts ; le reste non.* 🟠 ~M
- [ ] **Y. Helper `_withWorldTransform` dans Engine** — Factoriser le pattern `ctx.save(); translate(tx,ty); scale(s,s); …; ctx.restore()` dupliqué (`_drawReference`, `_drawSelectionOverlay`, `_renderHoldFrame`…). *Vérifié : ces méthodes existent toujours.* Attention : `exportA4` utilise un transform local, **pas** `_viewTransform`. 🟠 ~M
- [ ] **Z. Découper `Engine.ts`** — Le fichier fait **2118 lignes** (le todo disait « 1280+ » : la dette a doublé). Extraire `SelectionOverlayController` (bbox/OBB + handles + hit-tests), `HoldIndicatorController` (FSM `pending/adjusting` + RAF) et `EnginePersistence` (load/save/export PNG+A4+JSON). Garder `Engine` comme orchestrateur. 🟠 ~L (maintenabilité, priorité croissante)

---

## Refonte interface « canvas d'abord » — hors-scope & différés (juin 2026)

Éléments laissés de côté pendant la refonte (5 phases livrées et mergées).
Specs liées : `specs/2026-06-02-redesign-interface-design.md`,
`specs/2026-06-03-options-outil-design.md`, `specs/2026-06-03-menu-tiroir-design.md`,
`specs/2026-06-05-barre-selection-edition-design.md`.

- [x] **AA.1. Édition des propriétés d'une sélection** — **Livré et mergé** (2026-06-05, approche A : `updateSelectionProps` annulable en une entrée `props`, popover restructuré, module pur `selection-props.ts`, bouton grouper/dégrouper intelligent sur la barre). Spec : `specs/2026-06-05-barre-selection-edition-design.md` + `plans/2026-06-05-barre-selection-edition.md`. **Doublon avec R.**
- [ ] **AA.2. Cadrage d'export A4** — déplacer la « fausse page » A4 (guide `pageFormat`) sur le canvas pour **choisir la zone exportée**. Spec : `specs/2026-06-03-menu-tiroir-design.md` (Hors-scope). 🟢 ~M
- [ ] **AA.3. Presets de couleur utilisateur** — limiter le ruban aux presets de l'utilisateur + **appui long** pour redéfinir un segment. Spec : `specs/2026-06-02-redesign-interface-design.md` §2. 🟠 ~M
- [ ] **AA.4. Mémoire couleur par outil** — volontairement supprimée (couleur unique partagée). À réintroduire si le besoin « crayon noir + surligneur jaune persistants » se confirme. Spec : `specs/2026-06-02-redesign-interface-design.md` (Hors-scope). 🟢 ~S
- [ ] **AA.5. Persistance des options d'outil** — `toolOptionsMemory` (flèches, remplissage, style, lissage, secteur) n'est qu'en mémoire de session. À persister comme la couleur (`pi_note_colors`). Spec : `specs/2026-06-03-options-outil-design.md` (Hors-scope). 🟠 ~S
- [ ] **AA.6. Option « polygone fermé » par défaut** — écartée des options d'outil (pilotée par `finalize()` au dessin). À repenser si un vrai défaut souhaité. Spec : `specs/2026-06-03-options-outil-design.md`. 🟢 ~S
- [x] **AA.7. Rotation des shapes** — **Livré et mergé** (étape 8, 4 sous-étapes). Spec : `specs/2026-06-04-rotation-design.md`.
- [ ] **AA.8. Persistance de l'état du menu** — sections dépliées/repliées du tiroir non mémorisées entre sessions. Spec : `specs/2026-06-03-menu-tiroir-design.md` (Hors-scope). 🟢 ~S
- [ ] **AA.9. Nouveaux formats d'export** — SVG / PDF (actuellement PNG + A4 PNG). 🟢 ~L
- [ ] **AA.10. Dette : `config.defaults.bezier`** — reste dans le schéma de config public mais sans consommateur interne (lissage désormais par outil). Déprécier / retirer si breaking accepté. Note : le payload public `tool-change` a perdu `bezier`. Spec : `specs/2026-06-03-options-outil-design.md`. 🟢 ~S
