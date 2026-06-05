# Phase 4 — Grouper / Dégrouper Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Regrouper plusieurs objets sélectionnés en un **`Group` réversible** (pattern Composite) manipulable comme une shape unique (déplacement, sélection, sérialisation), et le dégrouper — via deux boutons dans la barre flottante, le tout annulable.

**Architecture :** Nouveau `src/shapes/Group.ts` implémentant le contrat `Adaptable` ; il possède ses enfants (`Adaptable[]`) et propage/agrège `draw`/`translate`/`scale`/`getBounds`/`hitTest`/`intersectsRect`/`getSnap*`. `ShapeFactory` reconnaît `type:'group'` à la désérialisation (reconstruction récursive) et fournit les ids `group-N`. L'Engine gagne `groupSelection`/`ungroupSelection`/`selectionHasGroup`, annulables via l'entrée d'historique générique `{type:'bulk', before, after}` (Phase 3). La barre flottante gagne les boutons grouper (≥ 2 éléments) / dégrouper (un groupe sélectionné).

**Tech Stack :** TypeScript, Vue 3 + Pinia, Vitest (le `Group` et le round-trip `ShapeFactory` sont testables sans DOM), Canvas 2D. Le câblage Engine/UI se vérifie en preview.

**Référence design :** `.claude/docs/specs/2026-06-01-selection-multiple-design.md` (§1 modèle `Group`, §6 barre, §8 undo). Étape 4 du tableau « Découpage ».

**Pré-requis :** Phases 1-3 mergées (`_selection: Set`, barre flottante, historique `bulk`).

**Décisions / limites assumées (Phase 4) :**
- **Sélection premier niveau uniquement** : cliquer un enfant d'un groupe sélectionne le groupe entier (entrer dans un groupe = étape 7).
- **Rendu d'un groupe sur une seule couche** : `Group.layer` = couche du 1er enfant ; tous les enfants sont dessinés sur cette couche tant qu'ils sont groupés (l'`Engine.draw` regroupe par `shape.layer`). Les enfants retrouvent leur couche au dégroupage. Limite acceptable (on groupe en général des objets d'une même couche).
- **Gomme** : un `Group` est **intouchable** par la gomme destructive (comme les widgets).
- **Panneau Propriétés sur un groupe seul** : peut n'afficher que des champs limités (couleur) — l'éditeur de propriétés multi/groupe complet est l'étape 8. Pas de régression attendue.

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/shapes/Group.ts` | Composite `Adaptable` possédant ses enfants | **Créer** |
| `tests/shapes/group.test.ts` | Tests unitaires du `Group` (pur) | **Créer** |
| `src/core/ShapeFactory.ts` | `generateGroupId()` + branche `fromJSON` groupe | Modifier |
| `tests/core/group-serialization.test.ts` | Round-trip `toJSON`/`fromJSON` groupe | **Créer** |
| `src/core/Engine.ts` | `groupSelection`/`ungroupSelection`/`selectionHasGroup` + gomme ignore les groupes | Modifier |
| `src/store/useNoteStore.ts` | Actions `groupSelection`/`ungroupSelection` + `selectionHasGroup` | Modifier |
| `src/vue/icons.ts` | Icônes `group` / `ungroup` | Modifier |
| `src/vue/components/SelectionToolbar.vue` | Boutons grouper / dégrouper | Modifier |
| `.claude/docs/pinote.md` | Doc `Group` + grouper/dégrouper | Modifier |

**Note build-green :** le `Group` (Task 1) et sa désérialisation (Task 2) précèdent l'Engine (Task 3) qui les utilise ; la barre (Task 6) vient après le store (Task 5).

---

## Task 1: Modèle `Group` (Composite)

**Files:**
- Create: `src/shapes/Group.ts`
- Test: `tests/shapes/group.test.ts`

- [ ] **Step 1: Écrire les tests qui échouent**

```typescript
// tests/shapes/group.test.ts
import {describe, it, expect} from 'vitest'
import {Group} from '../../src/shapes/Group'
import {Segment} from '../../src/shapes/Segment'
import type {Bounds} from '../../src/shapes/GeometryTypes'

function makeGroup() {
  const a = new Segment({x1: 0, y1: 0, x2: 10, y2: 0}, {id: 'a', layer: 'MAIN'})
  const b = new Segment({x1: 0, y1: 20, x2: 30, y2: 20}, {id: 'b', layer: 'MAIN'})
  return {a, b, g: new Group([a, b], {id: 'group-1', layer: 'MAIN'})}
}

describe('Group', () => {
  it('getBounds = union des bounds des enfants', () => {
    const {a, b, g} = makeGroup()
    const ba = a.getBounds()!, bb = b.getBounds()!
    const u = g.getBounds()!
    expect(u.minX).toBeCloseTo(Math.min(ba.minX, bb.minX))
    expect(u.minY).toBeCloseTo(Math.min(ba.minY, bb.minY))
    expect(u.maxX).toBeCloseTo(Math.max(ba.maxX, bb.maxX))
    expect(u.maxY).toBeCloseTo(Math.max(ba.maxY, bb.maxY))
  })

  it('translate propage aux enfants', () => {
    const {a, g} = makeGroup()
    g.translate(5, 7)
    expect(a.x1).toBeCloseTo(5)
    expect(a.y1).toBeCloseTo(7)
  })

  it('scale propage aux enfants (même pivot)', () => {
    const {a, g} = makeGroup()
    g.scale(2, {x: 0, y: 0})
    expect(a.x2).toBeCloseTo(20)
  })

  it('hitTest vrai si un enfant est touché, faux sinon', () => {
    const {g} = makeGroup()
    expect(g.hitTest(5, 0, 2)).toBe(true)
    expect(g.hitTest(500, 500, 2)).toBe(false)
  })

  it('intersectsRect vrai si un enfant intersecte', () => {
    const {g} = makeGroup()
    const rect: Bounds = {minX: -1, minY: -1, maxX: 1, maxY: 1}
    expect(g.intersectsRect(rect)).toBe(true)
    expect(g.intersectsRect({minX: 100, minY: 100, maxX: 110, maxY: 110})).toBe(false)
  })

  it('getSegments concatène ceux des enfants', () => {
    const {a, b, g} = makeGroup()
    expect(g.getSegments().length).toBe(a.getSegments().length + b.getSegments().length)
  })

  it('toJSON : type group + options.id + enfants sérialisés', () => {
    const {g} = makeGroup()
    const json = g.toJSON()
    expect(json.type).toBe('group')
    expect(json.options.id).toBe('group-1')
    expect(json.children.length).toBe(2)
  })
})
```

- [ ] **Step 2: Lancer pour vérifier l'échec**

Run: `npx vitest run tests/shapes/group.test.ts`
Expected: FAIL — `Failed to resolve import "../../src/shapes/Group"`.

- [ ] **Step 3: Écrire `Group.ts`**

```typescript
// src/shapes/Group.ts
import {Adaptable} from "./Adaptable"
import {Bounds, CircleGeom, Point, Segment, SnapCandidate} from "./GeometryTypes"
import {LayerName, ToolType} from "../types"

export interface GroupOptions {
    id: string
    layer?: LayerName | null
    hidden?: boolean
    createdAt?: number
}

/**
 * Conteneur Composite : possède ses enfants et propage le contrat `Adaptable`.
 * L'Engine, le snap, le rendu et la sérialisation le manipulent comme une shape.
 * Sélection de premier niveau : on sélectionne le groupe entier, pas un enfant isolé.
 */
export class Group implements Adaptable {
    id: string
    tool: ToolType = 'select'        // synthétique : un groupe n'est pas créé via un outil
    layer: LayerName | null
    color = '#000000'                // non utilisé pour le rendu (les enfants se dessinent)
    hidden: boolean
    createdAt: number
    readonly canHaveArrows = false
    readonly canBeFilled = false
    children: Adaptable[]

    constructor(children: Adaptable[], options: GroupOptions) {
        this.children = children
        this.id = options.id
        this.layer = options.layer ?? (children[0]?.layer ?? 'MAIN')
        this.hidden = options.hidden ?? false
        this.createdAt = options.createdAt ?? Date.now()
    }

    draw(ctx: CanvasRenderingContext2D): void {
        for (const c of this.children) if (!c.hidden) c.draw(ctx)
    }

    translate(dx: number, dy: number): void {
        for (const c of this.children) c.translate(dx, dy)
    }

    scale(factor: number, pivot: Point): void {
        for (const c of this.children) c.scale(factor, pivot)
    }

    getBounds(): Bounds | null {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
        for (const c of this.children) {
            const b = c.getBounds()
            if (!b) continue
            if (b.minX < minX) minX = b.minX
            if (b.minY < minY) minY = b.minY
            if (b.maxX > maxX) maxX = b.maxX
            if (b.maxY > maxY) maxY = b.maxY
        }
        if (!isFinite(minX)) return null
        return {minX, minY, maxX, maxY}
    }

    hitTest(x: number, y: number, tolerance: number): boolean {
        return this.children.some(c => c.hitTest(x, y, tolerance))
    }

    intersectsRect(rect: Bounds): boolean {
        return this.children.some(c => c.intersectsRect(rect))
    }

    getSnapPoints(): SnapCandidate[] {
        return this.children.flatMap(c => c.getSnapPoints())
    }

    getSegments(): Segment[] {
        return this.children.flatMap(c => c.getSegments())
    }

    getCircles(): CircleGeom[] {
        return this.children.flatMap(c => c.getCircles())
    }

    toJSON(): any {
        return {
            type: 'group',
            options: {id: this.id, layer: this.layer, hidden: this.hidden, createdAt: this.createdAt},
            children: this.children.map(c => c.toJSON()),
        }
    }
}
```

- [ ] **Step 4: Lancer pour vérifier le succès**

Run: `npx vitest run tests/shapes/group.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add src/shapes/Group.ts tests/shapes/group.test.ts
git commit -m "feat(shapes): Group composite (Adaptable) — propage draw/translate/scale/bounds

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 2: `ShapeFactory` — ids de groupe + désérialisation récursive

**Files:**
- Modify: `src/core/ShapeFactory.ts`
- Test: `tests/core/group-serialization.test.ts`

- [ ] **Step 1: Écrire les tests qui échouent**

```typescript
// tests/core/group-serialization.test.ts
import {describe, it, expect} from 'vitest'
import {ShapeFactory} from '../../src/core/ShapeFactory'
import {Group} from '../../src/shapes/Group'
import {Segment} from '../../src/shapes/Segment'

describe('ShapeFactory — groupes', () => {
  it('generateGroupId renvoie des ids group-N incrémentaux', () => {
    const a = ShapeFactory.generateGroupId()
    const b = ShapeFactory.generateGroupId()
    expect(a).toMatch(/^group-\d+$/)
    expect(a).not.toBe(b)
  })

  it('round-trip toJSON/fromJSON reconstruit le groupe et ses enfants', () => {
    const s1 = new Segment({x1: 0, y1: 0, x2: 10, y2: 0}, {id: 'a', layer: 'MAIN'})
    const s2 = new Segment({x1: 0, y1: 5, x2: 10, y2: 5}, {id: 'b', layer: 'MAIN'})
    const g = new Group([s1, s2], {id: 'group-7', layer: 'MAIN'})

    const restored = ShapeFactory.fromJSON(JSON.parse(JSON.stringify(g.toJSON())))
    expect(restored).toBeInstanceOf(Group)
    const rg = restored as Group
    expect(rg.id).toBe('group-7')
    expect(rg.children.length).toBe(2)
    expect(rg.children[0]).toBeInstanceOf(Segment)
    expect(rg.children[0].id).toBe('a')
  })
})
```

- [ ] **Step 2: Lancer pour vérifier l'échec**

Run: `npx vitest run tests/core/group-serialization.test.ts`
Expected: FAIL — `generateGroupId` n'existe pas / `fromJSON` renvoie null (pas de branche groupe).

- [ ] **Step 3: Ajouter l'import et le compteur de groupe**

Dans `src/core/ShapeFactory.ts`, ajouter l'import en tête (après la ligne `import {Adaptable, ShapeOptions} from "../shapes/Adaptable"`) :

```typescript
import {Group} from "../shapes/Group"
```

Ajouter le compteur à côté de `_idCounter` (sous `private static _idCounter = 0`) :

```typescript
    private static _groupCounter = 0

    /** Id séquentiel pour un groupe : `group-N`. */
    static generateGroupId(): string {
        this._groupCounter++
        return `group-${this._groupCounter}`
    }
```

- [ ] **Step 4: Ajouter la branche groupe dans `fromJSON`**

Dans `fromJSON`, au tout début du `try` (avant `const { config, options } = data`), ajouter :

```typescript
            if (data?.type === 'group') {
                const children = (data.children ?? [])
                    .map((c: any) => ShapeFactory.fromJSON(c))
                    .filter((c: Adaptable | null): c is Adaptable => c !== null)
                return new Group(children, data.options ?? {id: ShapeFactory.generateGroupId()})
            }
```

- [ ] **Step 5: Lancer pour vérifier le succès**

Run: `npx vitest run tests/core/group-serialization.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add src/core/ShapeFactory.ts tests/core/group-serialization.test.ts
git commit -m "feat(shapes): ShapeFactory — ids group-N + désérialisation récursive des groupes

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 3: Engine — grouper / dégrouper + gomme ignore les groupes

**Files:**
- Modify: `src/core/Engine.ts`

- [ ] **Step 1: Importer `Group`**

Dans `src/core/Engine.ts`, après la ligne `import {Stroke} from "../shapes/Stroke"`, ajouter :

```typescript
import {Group} from "../shapes/Group"
```

- [ ] **Step 2: La gomme ignore les groupes**

Dans `eraseAt`, remplacer :

```typescript
            if (shape instanceof AbstractWidgetShape) continue
```

par :

```typescript
            if (shape instanceof AbstractWidgetShape) continue
            if (shape instanceof Group) continue
```

- [ ] **Step 3: Ajouter `groupSelection` / `ungroupSelection` / `selectionHasGroup`**

Juste après la méthode `duplicateSelection` (Phase 3), ajouter :

```typescript
    /** Vrai si au moins un élément sélectionné est un groupe. */
    selectionHasGroup(): boolean {
        return this._shapes.some(s => this._selection.has(s.id) && s instanceof Group)
    }

    /** Regroupe les éléments sélectionnés (≥ 2) en un `Group` ; le groupe devient la sélection. Annulable. */
    groupSelection() {
        if (this._selection.size < 2) return
        const selected = this._shapes.filter(s => this._selection.has(s.id))
        if (selected.length < 2) return
        const before = this._shapes.slice()
        const insertIndex = this._shapes.findIndex(s => this._selection.has(s.id))
        this._shapes = this._shapes.filter(s => !this._selection.has(s.id))
        const group = new Group(selected, {id: ShapeFactory.generateGroupId(), layer: selected[0].layer})
        this._shapes.splice(insertIndex, 0, group)
        this._selection = new Set([group.id])
        this._history.push({type: 'bulk', before, after: this._shapes.slice()})
        this._redoStack = []
        this._markGeometryDirty()
        this.draw()
        this._safeSave()
    }

    /** Dégroupe les groupes sélectionnés : leurs enfants reprennent la place du groupe (z-order préservé). Annulable. */
    ungroupSelection() {
        const groups = this._shapes.filter(s => this._selection.has(s.id) && s instanceof Group) as Group[]
        if (groups.length === 0) return
        const before = this._shapes.slice()
        const freed = new Set<string>()
        for (const group of groups) {
            const idx = this._shapes.indexOf(group)
            if (idx === -1) continue
            this._shapes.splice(idx, 1, ...group.children)
            for (const c of group.children) freed.add(c.id)
        }
        this._selection = freed
        this._history.push({type: 'bulk', before, after: this._shapes.slice()})
        this._redoStack = []
        this._markGeometryDirty()
        this.draw()
        this._safeSave()
    }
```

- [ ] **Step 4: Vérifier la compilation**

Run: `npx vue-tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS"`
Expected: uniquement les 4 erreurs pré-existantes (3 × `controls/*.vue` import `'../../types'`, 1 × `Engine.ts` `addPoint` sans `pressure`). Aucune nouvelle.

- [ ] **Step 5: Commit**

```bash
git add src/core/Engine.ts
git commit -m "feat(selection): Engine groupSelection/ungroupSelection (+ gomme ignore les groupes)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 4: Store — actions grouper / dégrouper + `selectionHasGroup`

**Files:**
- Modify: `src/store/useNoteStore.ts`

- [ ] **Step 1: Ajouter la ref `selectionHasGroup`**

Juste après `const selectionInteracting = ref(false)`, ajouter :

```typescript
  /** Vrai si la sélection contient au moins un groupe (active le bouton dégrouper). */
  const selectionHasGroup = ref(false)
```

- [ ] **Step 2: Rafraîchir `selectionHasGroup` dans `syncSelectionFromEngine`**

Dans `syncSelectionFromEngine`, après la ligne `refreshSelectionBounds()`, ajouter :

```typescript
    selectionHasGroup.value = engine.value?.selectionHasGroup() ?? false
```

- [ ] **Step 3: Ajouter les actions**

Juste après la fonction `duplicateSelection` (Phase 3), ajouter :

```typescript
  /** Regroupe la sélection (≥ 2 éléments). */
  function groupSelection() {
    engine.value?.groupSelection()
    syncSelectionFromEngine()
    syncFromEngine()
  }

  /** Dégroupe les groupes de la sélection. */
  function ungroupSelection() {
    engine.value?.ungroupSelection()
    syncSelectionFromEngine()
    syncFromEngine()
  }
```

- [ ] **Step 4: Exporter les nouveaux membres**

Dans le `return { ... }`, remplacer :

```typescript
    selectionBounds, selectionInteracting, refreshSelectionBounds,
    deleteSelection, duplicateSelection,
```

par :

```typescript
    selectionBounds, selectionInteracting, refreshSelectionBounds,
    deleteSelection, duplicateSelection,
    selectionHasGroup, groupSelection, ungroupSelection,
```

- [ ] **Step 5: Vérifier la compilation**

Run: `npx vue-tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS"`
Expected: uniquement les 4 erreurs pré-existantes. Aucune nouvelle.

- [ ] **Step 6: Commit**

```bash
git add src/store/useNoteStore.ts
git commit -m "feat(selection): store actions group/ungroup + selectionHasGroup

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 5: Icônes `group` / `ungroup`

**Files:**
- Modify: `src/vue/icons.ts`

- [ ] **Step 1: Ajouter les deux icônes**

Dans `src/vue/icons.ts`, juste après l'entrée `'clone': { ... },`, ajouter :

```typescript
  'group': {
    viewBox: '0 0 24 24',
    content: '<rect x="2.5" y="2.5" width="19" height="19" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="3 2.5"/><rect x="6" y="6" width="8" height="8" rx="1.5" fill="currentColor"/><rect x="11" y="11" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.55"/>',
  },
  'ungroup': {
    viewBox: '0 0 24 24',
    content: '<rect x="3" y="3" width="9" height="9" rx="1.5" fill="currentColor"/><rect x="13" y="13" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  },
```

- [ ] **Step 2: Commit**

```bash
git add src/vue/icons.ts
git commit -m "feat(icons): icônes group / ungroup

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 6: Barre flottante — boutons grouper / dégrouper

**Files:**
- Modify: `src/vue/components/SelectionToolbar.vue`

- [ ] **Step 1: Ajouter les boutons**

Dans `src/vue/components/SelectionToolbar.vue`, dans le `<div class="selection-toolbar" ...>`, **avant** le bouton « Dupliquer », ajouter :

```vue
    <button
      v-if="store.selectedIds.length >= 2"
      class="btn"
      title="Grouper la sélection"
      @click="store.groupSelection()"
    >
      <PiIcon icon="group" />
    </button>
    <button
      v-if="store.selectionHasGroup"
      class="btn"
      title="Dégrouper"
      @click="store.ungroupSelection()"
    >
      <PiIcon icon="ungroup" />
    </button>
```

(Le composant importe déjà `PiIcon` et `store`. Les boutons existants dupliquer/supprimer restent inchangés.)

- [ ] **Step 2: Vérifier la compilation et le build**

Run: `npx vue-tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS"`
Expected: uniquement les 4 erreurs pré-existantes. Aucune nouvelle.

Run: `npm run build`
Expected: build réussi (dist régénéré).

- [ ] **Step 3: Commit**

```bash
git add src/vue/components/SelectionToolbar.vue dist/pi-note.js dist/pi-note.umd.cjs dist/pi-note.css
git commit -m "feat(selection): boutons grouper / dégrouper dans la barre flottante

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 7: Vérification preview + documentation

**Files:**
- Modify: `.claude/docs/pinote.md`

- [ ] **Step 1: Vérifier le comportement en preview**

Run: `npm run dev`, outil **select**, puis vérifier :
1. Sélectionner ≥ 2 objets → le bouton **grouper** apparaît dans la barre ; cliquer → les objets deviennent un groupe (bbox unique, sélection = le groupe).
2. **Déplacer** le groupe (glisser dans sa bbox) → tous les enfants bougent ensemble.
3. Cliquer ailleurs puis **cliquer un objet du groupe** → c'est tout le groupe qui se sélectionne (pas l'enfant isolé).
4. Groupe sélectionné → le bouton **dégrouper** apparaît ; cliquer → les enfants redeviennent indépendants (et sont sélectionnés).
5. **Undo** après grouper → retour aux objets séparés ; après dégrouper → retour au groupe (une étape chacun).
6. **Persistance** : grouper, recharger la page → le groupe est toujours là et déplaçable en bloc.
7. **Dupliquer / supprimer** un groupe via la barre → agit sur le groupe entier (copie = nouveau groupe).
8. La gomme ne découpe pas un groupe (objets groupés non affectés par la gomme).
9. Sélectionner un seul groupe : le panneau Propriétés ne plante pas (champs éventuellement limités — normal).

Expected: tous les points OK. (Vérification manuelle — l'Engine n'est pas testable unitairement.)

- [ ] **Step 2: Documenter le modèle `Group`**

Dans `.claude/docs/pinote.md`, après la note « Barre flottante (Phase 3) », ajouter :

```
**Groupes (Phase 4) :** `src/shapes/Group.ts` — Composite implémentant `Adaptable`, possède `children: Adaptable[]` et propage `draw`/`translate`/`scale` + agrège `getBounds` (union) / `hitTest` / `intersectsRect` / `getSnap*` (concat). Sérialisé `{type:'group', options, children}` ; `ShapeFactory.fromJSON` reconnaît `type:'group'` et reconstruit récursivement ; ids `group-N` via `ShapeFactory.generateGroupId()`. `Engine.groupSelection()` (≥ 2 éléments → un `Group`, z-order = ordre dans `_shapes`, inséré à la place du 1er sélectionné) / `ungroupSelection()` (remplace le groupe par ses enfants à sa position) — annulables via l'historique `{type:'bulk',...}`. `selectionHasGroup()` pilote le bouton dégrouper. Sélection **premier niveau** : cliquer un enfant sélectionne le groupe. Limites Phase 4 : un groupe est rendu sur la couche de son 1er enfant (`Engine.draw` regroupe par `shape.layer`) ; la gomme ignore les groupes (comme les widgets). Barre flottante : boutons grouper (≥ 2) / dégrouper (groupe sélectionné), icônes `group`/`ungroup`.
```

- [ ] **Step 3: Commit**

```bash
git add .claude/docs/pinote.md
git commit -m "docs(selection): modèle Group + grouper/dégrouper (Phase 4)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Auto-revue (effectuée)

**1. Couverture de la spec (étape 4 + §1) :**
- `Group` Composite `Adaptable`, possession des enfants, `draw`/`translate`/`scale`/`getBounds`/`hitTest`/`intersectsRect`/`getSnap*`/`toJSON` → Task 1. ✓
- Dégroupage (réinsertion à la position du groupe, z-order préservé) → `ungroupSelection` Task 3. ✓
- IDs `group-N` via `ShapeFactory` ; `fromJSON` reconnaît `type:'group'` récursif → Task 2. ✓
- §6 boutons grouper (≥ 2) / dégrouper (groupe sélectionné) dans la barre → Tasks 5-6. ✓
- §8 undo de group/ungroup → entrée `{type:'bulk'}` + `_redoStack = []` (Task 3). ✓
- §1 « `_shapes` ne contient que des éléments de premier niveau » → groupSelection retire les enfants de `_shapes` et insère le groupe ; ungroup fait l'inverse. ✓

**2. Placeholders :** aucun. Tout le code (y compris SVG des icônes) est complet ; seul Task 7 step 1 est une vérification manuelle.

**3. Cohérence des types/noms :** `Group(children, {id, layer?, hidden?, createdAt?})` défini Task 1, utilisé Task 2 (`fromJSON`) et Task 3 (`groupSelection`). `ShapeFactory.generateGroupId()` (Task 2) appelé par `groupSelection` (Task 3). `selectionHasGroup()` (Engine, Task 3) ↔ `selectionHasGroup` ref (store, Task 4) ↔ `store.selectionHasGroup` (toolbar, Task 6). `groupSelection`/`ungroupSelection` cohérents Engine → store → toolbar. Entrée `{type:'bulk', before, after}` déjà gérée par `undo`/`redo` (Phase 3). Icônes `group`/`ungroup` (Task 5) ↔ `<PiIcon icon="group|ungroup" />` (Task 6).

## Hors-scope (phases suivantes)

- Étape 5 : redimensionnement (poignées de coin → `scale`) — `Group.scale` est déjà prêt.
- Étape 6 : panneau Navigation (groupes dépliables dans l'arbre).
- Étape 7 : drag-drop z-order + entrer/sortir d'un groupe (édition d'un enfant isolé).
- Étape 8 : couleur commune + éditeur de propriétés multi/groupe.
- Rendu d'un groupe réparti sur plusieurs couches (actuellement rendu sur la couche du 1er enfant).
