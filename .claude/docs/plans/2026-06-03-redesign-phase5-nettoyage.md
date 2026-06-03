# Phase 5 — Nettoyage (code mort) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Supprimer le code mort accumulé par la refonte (composants Propriétés démontés, champs de store inertes, wiring bezier redondant, CSS d'éléments retirés) sans aucune régression.

**Architecture:** Suppression pure. Chaque retrait a été **vérifié sans consommateur** par grep (résultats en en-tête). Aucun changement de comportement attendu : les 88 tests restent verts et le build passe. Une seule incidence publique mineure : le payload de l'événement `tool-change` perd le champ `bezier` (désormais géré par outil via `toolOptionsMemory`).

**Tech Stack:** Vue 3, Pinia, Vitest, CSS `src/styles/pi-note.css`.

**Spec :** `.claude/docs/specs/2026-06-02-redesign-interface-design.md` §5/§7. Voir [[project_redesign_interface]].

**Vérifications d'inventaire (grep, déjà effectuées) :**
- `SidebarPanelProperties.vue` n'est importé **nulle part** ; `ShapeProperties.vue` n'est importé **que** par lui → les deux sont morts.
- `toggleFitReset` (store) : appelé dans aucun `.vue` (l'ancien chip fit du dock l'utilisait ; `ZoomControls` appelle `fitView`/`resetView`).
- `ToolState.color` : le store ne lit/écrit plus que `.width` (le modèle couleur unique l'a rendu inerte en phase 2).
- `tool.bezier` : `startNewShape` règle `engine.bezier = opts.bezier` (par outil) à chaque tracé ; le watcher et l'init depuis `tool.bezier` sont redondants.
- Classes CSS ci-dessous : **absentes de tous les `.vue`** (vérifié).

---

## Structure des fichiers

| Fichier | Action |
|---|---|
| `src/vue/components/Sidebar/SidebarPanelProperties.vue` | **Supprimer** |
| `src/vue/components/Sidebar/ShapeProperties.vue` | **Supprimer** |
| `src/types/index.ts` | Retirer `ToolState.color`, `ToolConfig.bezier` |
| `src/store/useNoteStore.ts` | `toolMemory` sans `color`, retirer `bezier` de l'init `tool`, retirer `toggleFitReset` |
| `src/vue/NoteCanvas.vue` | Retirer le watcher `tool.bezier` + l'init `engine.bezier = store.tool.bezier` |
| `src/styles/pi-note.css` | Retirer les règles mortes |

---

### Task 1 : Supprimer les composants Propriétés morts

**Files:**
- Delete: `src/vue/components/Sidebar/SidebarPanelProperties.vue`
- Delete: `src/vue/components/Sidebar/ShapeProperties.vue`

- [ ] **Step 1 : Confirmer l'absence de consommateur**

Run: `git grep -n "SidebarPanelProperties\|ShapeProperties" -- "src/**/*.vue" "src/**/*.ts"`
Expected : seules des occurrences **internes** à ces deux fichiers (l'import de `ShapeProperties` par `SidebarPanelProperties`). Aucun autre fichier.

- [ ] **Step 2 : Supprimer les deux fichiers**

Run:
`git rm src/vue/components/Sidebar/SidebarPanelProperties.vue src/vue/components/Sidebar/ShapeProperties.vue`

- [ ] **Step 3 : Vérifier la compilation**

Run: `npm run build`
Expected : build sans erreur (aucun import cassé).

- [ ] **Step 4 : Commit**

Run: `git commit -m "chore(cleanup): suppression des composants Propriétés (démontés en phase 4)"`

---

### Task 2 : Nettoyer les types (`ToolState.color`, `ToolConfig.bezier`)

**Files:**
- Modify: `src/types/index.ts`

- [ ] **Step 1 : Retirer `color` de `ToolState`**

Remplacer :

```ts
interface ToolState {
    color: string
    width: number
}
```

par :

```ts
interface ToolState {
    width: number
}
```

- [ ] **Step 2 : Retirer `bezier` de `ToolConfig`**

Dans l'interface `ToolConfig`, supprimer la ligne :

```ts
    bezier: boolean
```

- [ ] **Step 3 : Vérifier (échouera à la compilation tant que le store n'est pas ajusté)**

Run: `npm run build`
Expected : erreurs TypeScript dans `useNoteStore.ts` (entrées `toolMemory` avec `color`, init `tool` avec `bezier`) — corrigées en Task 3. C'est attendu à ce stade.

---

### Task 3 : Nettoyer le store

**Files:**
- Modify: `src/store/useNoteStore.ts`

- [ ] **Step 1 : `toolMemory` sans `color`**

Remplacer le bloc :

```ts
  const toolMemory = reactive<ToolMemory>({
    pen:         { color: _defaultToolColor, width: _cfg.defaults.width },
    highlighter: { color: '#eab308', width: 12 },
    eraser:      { color: '', width: 2 },
    move:        { color: '', width: 0 },
    select:      { color: '', width: 0 },
    line:        { color: _defaultToolColor, width: 2 },
    segment:     { color: _defaultToolColor, width: 2 },
    vector:      { color: _defaultToolColor, width: 2 },
    circle:      { color: _defaultToolColor, width: 2 },
    rectangle:   { color: _defaultToolColor, width: 2 },
    polygon:     { color: _defaultToolColor, width: 2 },
    arc:         { color: _defaultToolColor, width: 2 },
    text:        { color: _defaultToolColor, width: 24 },
    graph:       { color: '#333333', width: 2 },
  })
```

par :

```ts
  const toolMemory = reactive<ToolMemory>({
    pen:         { width: _cfg.defaults.width },
    highlighter: { width: 12 },
    eraser:      { width: 2 },
    move:        { width: 0 },
    select:      { width: 0 },
    line:        { width: 2 },
    segment:     { width: 2 },
    vector:      { width: 2 },
    circle:      { width: 2 },
    rectangle:   { width: 2 },
    polygon:     { width: 2 },
    arc:         { width: 2 },
    text:        { width: 24 },
    graph:       { width: 2 },
  })
```

> `_defaultToolColor` reste utilisé par l'init de `tool` (`color: _defaultToolColor`, écrasé ensuite par `tool.color = currentColor.value`) — ne pas le supprimer.

- [ ] **Step 2 : Retirer `bezier` de l'init `tool`**

Dans `const tool = reactive<ToolConfig>({ … })`, supprimer la ligne :

```ts
    bezier: _cfg.defaults.bezier,
```

- [ ] **Step 3 : Retirer la fonction `toggleFitReset`**

Supprimer la fonction (≈ lignes 753-758) :

```ts
  /**
   * Bouton toggle (mode large) : si le zoom est ~100 %, recadre tout le contenu (fitView) ;
   * sinon réinitialise la vue à 100 % (resetView).
   */
  function toggleFitReset() {
    if (Math.abs(viewScale.value - 1) < 0.01) fitView()
    else resetView()
  }
```

- [ ] **Step 4 : Retirer `toggleFitReset` de l'objet retourné**

Remplacer dans le `return` :

```ts
    zoomIn, zoomOut, resetView, fitView, viewScale, viewX, viewY, setZoom, toggleFitReset,
```

par :

```ts
    zoomIn, zoomOut, resetView, fitView, viewScale, viewX, viewY, setZoom,
```

- [ ] **Step 5 : Vérifier (toujours en échec tant que NoteCanvas lit `tool.bezier`)**

Run: `npm run build`
Expected : erreurs restantes dans `NoteCanvas.vue` (`store.tool.bezier`) — corrigées en Task 4.

---

### Task 4 : Retirer le wiring bezier redondant de `NoteCanvas.vue`

**Files:**
- Modify: `src/vue/NoteCanvas.vue`

> `engine.bezier` est réglé par `startNewShape` (`engine.value.bezier = opts.bezier`) à chaque tracé, depuis `toolOptionsMemory`. Le watcher et l'init depuis `tool.bezier` n'ont plus d'effet utile.

- [ ] **Step 1 : Retirer le watcher `tool.bezier`**

Supprimer :

```ts
// Bezier : propagé directement à l'engine
watch(() => store.tool.bezier, (val) => {
  if (engine.value) engine.value.bezier = val
})
```

- [ ] **Step 2 : Retirer l'init `engine.bezier` au montage**

Dans `onMounted`, supprimer la ligne :

```ts
  engine.value.bezier = store.tool.bezier
```

- [ ] **Step 3 : Vérifier compilation + non-régression**

Run: `npm run build && npx vitest run`
Expected : build sans erreur ; **88 tests** passent.

- [ ] **Step 4 : Commit**

Run:
`git add src/types/index.ts src/store/useNoteStore.ts src/vue/NoteCanvas.vue`
`git commit -m "chore(cleanup): retrait du code couleur/bezier inerte (ToolMemory.color, ToolConfig.bezier, toggleFitReset)"`

---

### Task 5 : Retirer le CSS mort

**Files:**
- Modify: `src/styles/pi-note.css`

Toutes les classes ci-dessous ont été **vérifiées absentes de tous les `.vue`**. Supprimer chaque règle (y compris variantes `:hover` / `.active` / media-query mobile).

- [ ] **Step 1 : Supprimer les règles mortes « ère NoteTools » et tiroir/mini-panel**

Supprimer les règles de ces sélecteurs dans `src/styles/pi-note.css` :

- `.mini-panel`, `.mini-panel-row`, `.mini-open`, et la transition `mini` (`.mini-enter-active`/`.mini-leave-active`/`.mini-enter-from`/`.mini-leave-to` si présentes)
- `.nt-spacer`, `.nt-row-top`, `.nt-row-tools`
- `.nt-tools-meta`, `.nt-tools-main`, `.nt-tools-quick`
- `.nt-chip-color`, `.nt-chip-color.active`, `.nt-chip-color-dot`, `.nt-chip-width-dot`, `.nt-chip-layer`, `.nt-chip-trash` (+`:hover`), `.nt-chip-more`, `.nt-chip-fit-large`
- `.nt-confirm`, `.nt-confirm-msg`, `.nt-confirm-actions`
- `.nt-layer-list`, `.nt-layer-item` (+`.active`), `.nt-layer-letter`, `.nt-layer-label`
- `.nt-more-tools`

> Conserver les classes encore utilisées par `NoteTools.vue` actuel : `.nt-row`, `.nt-tab`, `.nt-tab-label`, `.nt-tools-divider`, `.nt-chip` (base), `.nt-shape-*`.

- [ ] **Step 2 : Supprimer le CSS des composants retirés**

Supprimer :
- La rangée de format de page : `.zoom-format-row`
- La section commentée `/* ---- SidebarPanelProperties ---- */` et toutes ses règles
- La section commentée `/* ---- ShapeProperties ---- */` et toutes ses règles (`.sp-root`, `.sp-body`, `.sp-label`, `.sp-divider`, `.sp-row`, `.sp-row-gap`, `.sp-toggle`, `.sp-opacity-row`, `.sp-slider`, `.sp-opacity-val`, et toute autre `.sp-*`)
- `.sec-props`
- Les sélecteurs SidebarPanelCanvas devenus inutilisés : `.pages-header`, `.export-field`

- [ ] **Step 3 : Nettoyer les surcharges mobiles correspondantes**

Dans la media query `@media (max-width: 600px)`, supprimer les surcharges des classes mortes : `.nt-chip-fit-large { display: none; }` et `.nt-chip-color-dot { … }`.

- [ ] **Step 4 : Vérifier qu'aucun sélecteur retiré n'est référencé**

Run: `git grep -nE "mini-panel|nt-spacer|nt-row-top|nt-row-tools|nt-tools-(meta|main|quick)|nt-chip-(color|width-dot|layer|trash|more|fit-large)|nt-confirm|nt-layer-(list|item|letter|label)|nt-more-tools|zoom-format-row|sec-props|pages-header|export-field|sp-(root|body|label|divider|row|toggle|slider|opacity)" -- "src/**/*.vue"`
Expected : **aucun résultat** (les classes retirées ne sont utilisées dans aucun `.vue`).

- [ ] **Step 5 : Vérifier le build**

Run: `npm run build`
Expected : build sans erreur ; `dist/pi-note.css` plus léger.

- [ ] **Step 6 : Commit**

Run:
`git add src/styles/pi-note.css`
`git commit -m "chore(cleanup): retrait du CSS mort (NoteTools legacy, mini-panel, Propriétés, format de page)"`

---

### Task 6 : Vérification finale

**Files:** aucun (vérification)

- [ ] **Step 1 : Suite de tests verte**

Run: `npm run test`
Expected : **88 tests** passent.

- [ ] **Step 2 : Build de la librairie**

Run: `npm run build`
Expected : build `dist/pi-note.*` sans erreur.

- [ ] **Step 3 : Revue preview de non-régression (spec §Découpage, ligne « 5 »)**

Critère : « non-régression ; aucune voie morte ». Dans `npm run dev` :
- [ ] Dock + ruban + panneau de réglages (épaisseur/calque/options) : OK
- [ ] Ruban couleur, recoloration de sélection : OK
- [ ] Menu `⋮` : actions Fichier, Exporter (+ œil), Zoom, Document (fond/snap), Calques, Navigation : OK
- [ ] Dessin avec lissage (crayon) toujours correct (bezier piloté par les options d'outil)
- [ ] Aucune erreur console liée à un composant/classe manquant

---

## Self-review

**Couverture spec (§5/§7) :**
- Suppression section/composants Propriétés → Task 1 (+ CSS Task 5).
- Code couleur résiduel (`ToolMemory.color`) → Tasks 2-3.
- `tool.bezier` redondant → Tasks 2-4.
- Bottom-sheets / chips obsolètes (CSS `nt-chip-*`, `nt-confirm`, `nt-layer-*`, `nt-more-tools`, `mini-panel`) → Task 5.
- `toggleFitReset` (chip fit retiré) → Task 3.
- Format de page hors zoom (`zoom-format-row`) → Task 5.

**Cohérence :** `_defaultToolColor` conservé (init `tool.color`). `toolMemory` garde ses 14 clés (source de `Object.keys` pour `toolOptionsMemory`). `engine.bezier` reste réglé par `startNewShape` (inchangé). Aucune fonction supprimée n'est encore appelée (vérifié grep).

**Incidence publique notée :** le payload `tool-change` perd `bezier` (déplacé dans `toolOptionsMemory`). `config.defaults.bezier` reste dans le schéma de config (option publique, sans consommateur interne).

**Placeholders :** les retraits de code sont donnés au texte près ; le CSS est spécifié par **liste de sélecteurs vérifiés morts** + grep de confirmation (la liste *est* le contenu à retirer).

---

## Execution Handoff

Plan complet, sauvegardé dans `.claude/docs/plans/2026-06-03-redesign-phase5-nettoyage.md`.
