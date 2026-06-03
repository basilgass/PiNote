# Options de tracé par outil — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Exposer dans le panneau de réglages de l'outil (re-tap) les options de tracé applicables (style de trait, flèches + style, lissage, secteur, remplissage + opacité), mémorisées **par outil** et appliquées aux **nouveaux tracés**.

**Architecture:** Une carte d'options par outil (`toolOptionsMemory`) dans le store sert de source unique, lue par un composant réutilisable `ToolOptions.vue` (sections conditionnelles selon l'outil) et par la création de shape. Un helper pur `tool-options.ts` fournit les défauts et les capacités par outil (testable). Les options se threadent via `ShapeStartConfig` (déjà compatible pour flèches/fill/lineStyle ; ajout de `sector`) et via `engine.bezier`.

**Tech Stack:** Vue 3 `<script setup>`, Pinia, Vitest, CSS dans `src/styles/pi-note.css` (zéro `<style>`).

**Spec :** `.claude/docs/specs/2026-06-03-options-outil-design.md`. Voir [[project_redesign_interface]].

**Faits établis (exploration) :** `AbstractShape` lit `arrowStart/arrowEnd/arrowStyle/lineStyle/fill/fillOpacity` depuis les options à la construction. `beginDraw(config)` appelle `ShapeFactory.create(config)` (config complet). `vector` = `Segment` avec `arrowEnd` défaut `true`. `closed` (polygone) est piloté par `finalize()` au dessin → **hors-scope**. `engine.bezier` (public) est appliqué au `Stroke` dans `beginDraw`.

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/tool-options.ts` | `ToolOptions`, `defaultToolOptions`, `toolOptionFlags`, `hasToolOptions` | **Créer** |
| `tests/core/tool-options.test.ts` | Tests unitaires | **Créer** |
| `src/store/useNoteStore.ts` | `toolOptionsMemory` (par outil) + exposition | **Modifier** |
| `src/vue/components/ToolOptions.vue` | UI des sections conditionnelles, liée à l'outil courant | **Créer** |
| `src/vue/components/ToolSettingsPanel.vue` | Monte `<ToolOptions />` sous épaisseur/calque | **Modifier** |
| `src/core/ShapeFactory.ts` | `ShapeStartConfig.sector` + injection dans l'`ArcConfig` | **Modifier** |
| `src/vue/NoteCanvas.vue` | `startNewShape` transmet les options + règle `engine.bezier` | **Modifier** |
| `src/styles/pi-note.css` | Styles des sections d'options | **Modifier** |

---

### Task 1 : Helper pur `tool-options.ts`

**Files:**
- Create: `src/core/tool-options.ts`
- Test: `tests/core/tool-options.test.ts`

- [ ] **Step 1: Écrire le test qui échoue**

Créer `tests/core/tool-options.test.ts` :

```ts
import {describe, it, expect} from 'vitest'
import {defaultToolOptions, toolOptionFlags, hasToolOptions} from '../../src/core/tool-options'

describe('defaultToolOptions', () => {
  it('vecteur : flèche à l\'arrivée par défaut', () => {
    expect(defaultToolOptions('vector').arrowEnd).toBe(true)
  })
  it('autres outils : pas de flèche par défaut', () => {
    expect(defaultToolOptions('segment').arrowEnd).toBe(false)
    expect(defaultToolOptions('pen').arrowEnd).toBe(false)
  })
  it('défauts neutres', () => {
    const o = defaultToolOptions('pen')
    expect(o.lineStyle).toBe('solid')
    expect(o.arrowStyle).toBe('filled')
    expect(o.bezier).toBe(true)
    expect(o.fill).toBe(false)
    expect(o.fillOpacity).toBe(0.3)
    expect(o.sector).toBe(false)
  })
})

describe('toolOptionFlags', () => {
  it('segment : style de trait + flèches', () => {
    expect(toolOptionFlags('segment')).toEqual({lineStyle: true, arrows: true, bezier: false, fill: false, sector: false})
  })
  it('droite : style de trait seul (pas de flèches)', () => {
    expect(toolOptionFlags('line')).toEqual({lineStyle: true, arrows: false, bezier: false, fill: false, sector: false})
  })
  it('arc : flèches + remplissage + secteur', () => {
    expect(toolOptionFlags('arc')).toEqual({lineStyle: false, arrows: true, bezier: false, fill: true, sector: true})
  })
  it('crayon : lissage seul', () => {
    expect(toolOptionFlags('pen')).toEqual({lineStyle: false, arrows: false, bezier: true, fill: false, sector: false})
  })
  it('cercle/rectangle/polygone : remplissage', () => {
    expect(toolOptionFlags('circle').fill).toBe(true)
    expect(toolOptionFlags('rectangle').fill).toBe(true)
    expect(toolOptionFlags('polygon').fill).toBe(true)
  })
})

describe('hasToolOptions', () => {
  it('vrai si au moins une section', () => {
    expect(hasToolOptions('segment')).toBe(true)
    expect(hasToolOptions('arc')).toBe(true)
  })
  it('faux pour les outils sans option (surligneur, texte, sélection)', () => {
    expect(hasToolOptions('highlighter')).toBe(false)
    expect(hasToolOptions('text')).toBe(false)
    expect(hasToolOptions('select')).toBe(false)
  })
})
```

- [ ] **Step 2: Lancer le test pour vérifier qu'il échoue**

Run: `npx vitest run tests/core/tool-options.test.ts`
Expected: FAIL — `Cannot find module '../../src/core/tool-options'`.

- [ ] **Step 3: Écrire l'implémentation**

Créer `src/core/tool-options.ts` :

```ts
import type {ArrowStyle, LineStyle, ToolType} from '../types'

/** Options de tracé mémorisées par outil, appliquées aux nouveaux tracés. */
export interface ToolOptions {
  lineStyle: LineStyle
  arrowStart: boolean
  arrowEnd: boolean
  arrowStyle: ArrowStyle
  bezier: boolean
  fill: boolean
  fillOpacity: number
  sector: boolean
}

/** Défauts par outil. Neutres, sauf le vecteur (flèche à l'arrivée). */
export function defaultToolOptions(tool: ToolType): ToolOptions {
  return {
    lineStyle: 'solid',
    arrowStart: false,
    arrowEnd: tool === 'vector',
    arrowStyle: 'filled',
    bezier: true,
    fill: false,
    fillOpacity: 0.3,
    sector: false,
  }
}

/** Sections d'options à afficher pour un outil. */
export interface ToolOptionFlags {
  lineStyle: boolean
  arrows: boolean
  bezier: boolean
  fill: boolean
  sector: boolean
}

const FLAGS: Partial<Record<ToolType, Partial<ToolOptionFlags>>> = {
  pen:       {bezier: true},
  line:      {lineStyle: true},
  segment:   {lineStyle: true, arrows: true},
  vector:    {lineStyle: true, arrows: true},
  circle:    {fill: true},
  rectangle: {fill: true},
  polygon:   {fill: true},
  arc:       {arrows: true, fill: true, sector: true},
}

/** Quelles sections d'options afficher pour cet outil. */
export function toolOptionFlags(tool: ToolType): ToolOptionFlags {
  const f = FLAGS[tool] ?? {}
  return {
    lineStyle: !!f.lineStyle,
    arrows: !!f.arrows,
    bezier: !!f.bezier,
    fill: !!f.fill,
    sector: !!f.sector,
  }
}

/** Vrai si l'outil a au moins une option (en plus de épaisseur / calque). */
export function hasToolOptions(tool: ToolType): boolean {
  const f = toolOptionFlags(tool)
  return f.lineStyle || f.arrows || f.bezier || f.fill || f.sector
}
```

- [ ] **Step 4: Lancer le test pour vérifier qu'il passe**

Run: `npx vitest run tests/core/tool-options.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/tool-options.ts tests/core/tool-options.test.ts
git commit -m "feat(tools): helper pur tool-options (défauts + capacités par outil)"
```

---

### Task 2 : Store — `toolOptionsMemory`

**Files:**
- Modify: `src/store/useNoteStore.ts`

> Vérifié en preview (store non instanciable en Node). La carte est construite à partir des clés de `toolMemory` (qui énumère tous les outils), chaque entrée via `defaultToolOptions`.

- [ ] **Step 1: Importer le helper**

Après `import {pushRecentColor} from '@core/recent-colors'` :

```ts
import {pushRecentColor} from '@core/recent-colors'
import {defaultToolOptions, type ToolOptions} from '@core/tool-options'
```

- [ ] **Step 2: Déclarer `toolOptionsMemory`**

Juste après la fermeture de la définition de `toolMemory` (la ligne `})` qui suit `graph: { color: '#333333', width: 2 },`) :

```ts
  /** Options de tracé mémorisées par outil (style trait, flèches, lissage, remplissage, secteur). */
  const toolOptionsMemory = reactive(
    Object.fromEntries(
      (Object.keys(toolMemory) as ToolType[]).map(t => [t, defaultToolOptions(t)])
    ) as Record<ToolType, ToolOptions>
  )
```

- [ ] **Step 3: Exposer `toolOptionsMemory`**

Dans le `return`, sur la ligne `lastShapeTool, setToolMode, toolSettingsOpen,` :

```ts
    lastShapeTool, setToolMode, toolSettingsOpen, toolOptionsMemory,
```

- [ ] **Step 4: Vérifier compilation + non-régression**

Run: `npm run build && npx vitest run`
Expected: build sans erreur ; tous les tests passent.

- [ ] **Step 5: Commit**

```bash
git add src/store/useNoteStore.ts
git commit -m "feat(tools): toolOptionsMemory (options de tracé par outil)"
```

---

### Task 3 : Composant `ToolOptions.vue`

**Files:**
- Create: `src/vue/components/ToolOptions.vue`
- Modify: `src/styles/pi-note.css`

> Lié à `store.toolOptionsMemory[store.tool.tool]` (mutation directe, réactive). Sections conditionnelles via `toolOptionFlags`. Réutilise les classes génériques `.btn .btn-sm .btn-toggle` / `.btn-active` et `.ts-section` / `.ts-label`.

- [ ] **Step 1: Créer le composant**

Créer `src/vue/components/ToolOptions.vue` :

```vue
<script setup lang="ts">
import {computed} from 'vue'
import {useNoteStore} from '../../store/useNoteStore'
import {toolOptionFlags} from '@core/tool-options'
import type {ArrowStyle, LineStyle} from '../../types'
import PiIcon from './PiIcon.vue'

const store = useNoteStore()

const opts = computed(() => store.toolOptionsMemory[store.tool.tool])
const flags = computed(() => toolOptionFlags(store.tool.tool))
const showArrowStyle = computed(() => opts.value.arrowStart || opts.value.arrowEnd)

function setLineStyle(v: LineStyle) { opts.value.lineStyle = v }
function setArrowStyle(v: ArrowStyle) { opts.value.arrowStyle = v }
</script>

<template>
	<div
		v-if="flags.lineStyle"
		class="ts-section"
	>
		<span class="ts-label">Trait</span>
		<div class="to-row">
			<button class="btn btn-sm btn-toggle" :class="{ 'btn-active': opts.lineStyle === 'solid' }" @click="setLineStyle('solid')">plein</button>
			<button class="btn btn-sm btn-toggle" :class="{ 'btn-active': opts.lineStyle === 'dashed' }" @click="setLineStyle('dashed')">tirets</button>
			<button class="btn btn-sm btn-toggle" :class="{ 'btn-active': opts.lineStyle === 'dotted' }" @click="setLineStyle('dotted')">points</button>
		</div>
	</div>

	<div
		v-if="flags.arrows"
		class="ts-section"
	>
		<span class="ts-label">Flèche</span>
		<div class="to-row">
			<button class="btn btn-sm btn-toggle" :class="{ 'btn-active': opts.arrowStart }" @click="opts.arrowStart = !opts.arrowStart"><PiIcon icon="arrow-left" /> départ</button>
			<button class="btn btn-sm btn-toggle" :class="{ 'btn-active': opts.arrowEnd }" @click="opts.arrowEnd = !opts.arrowEnd">arrivée <PiIcon icon="arrow-right" /></button>
		</div>
		<div
			v-if="showArrowStyle"
			class="to-row"
		>
			<button class="btn btn-sm btn-toggle" :class="{ 'btn-active': opts.arrowStyle === 'filled' }" @click="setArrowStyle('filled')">plein</button>
			<button class="btn btn-sm btn-toggle" :class="{ 'btn-active': opts.arrowStyle === 'open' }" @click="setArrowStyle('open')">ouvert</button>
		</div>
	</div>

	<div
		v-if="flags.bezier"
		class="ts-section to-inline"
	>
		<span class="ts-label">Lissage</span>
		<button class="btn btn-sm btn-toggle" :class="{ 'btn-active': opts.bezier }" @click="opts.bezier = !opts.bezier">{{ opts.bezier ? 'oui' : 'non' }}</button>
	</div>

	<div
		v-if="flags.sector"
		class="ts-section to-inline"
	>
		<span class="ts-label">Secteur</span>
		<button class="btn btn-sm btn-toggle" :class="{ 'btn-active': opts.sector }" @click="opts.sector = !opts.sector">{{ opts.sector ? 'oui' : 'non' }}</button>
	</div>

	<div
		v-if="flags.fill"
		class="ts-section"
	>
		<div class="to-inline">
			<span class="ts-label">Remplissage</span>
			<button class="btn btn-sm btn-toggle" :class="{ 'btn-active': opts.fill }" @click="opts.fill = !opts.fill">{{ opts.fill ? 'oui' : 'non' }}</button>
		</div>
		<div
			v-if="opts.fill"
			class="to-opacity-row"
		>
			<input
				type="range"
				min="0.05"
				max="1"
				step="0.05"
				:value="opts.fillOpacity"
				class="to-slider"
				@input="opts.fillOpacity = parseFloat(($event.target as HTMLInputElement).value)"
			>
			<span class="to-opacity-val">{{ Math.round(opts.fillOpacity * 100) }}%</span>
		</div>
	</div>
</template>
```

- [ ] **Step 2: Ajouter les styles**

Dans `src/styles/pi-note.css`, à la suite du bloc `.ts-label { ... }` (panneau de réglages) :

```css
/* Options de tracé (ToolOptions, dans le panneau de réglages) */
.to-row { display: flex; gap: 6px; flex-wrap: wrap; }
.to-inline { flex-direction: row; align-items: center; justify-content: space-between; }
.to-opacity-row { display: flex; align-items: center; gap: 8px; }
.to-slider { flex: 1; accent-color: var(--pn-primary); }
.to-opacity-val { font-size: 11px; color: var(--pn-text-muted); min-width: 30px; text-align: right; }
```

- [ ] **Step 3: Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur.

- [ ] **Step 4: Commit**

```bash
git add src/vue/components/ToolOptions.vue src/styles/pi-note.css
git commit -m "feat(tools): composant ToolOptions (sections conditionnelles par outil)"
```

---

### Task 4 : Monter `ToolOptions` dans le panneau

**Files:**
- Modify: `src/vue/components/ToolSettingsPanel.vue`

> Monté sous les sections épaisseur et calque, masqué si l'outil n'a pas d'option.

- [ ] **Step 1: Importer le composant et le helper**

Dans `src/vue/components/ToolSettingsPanel.vue`, ajouter aux imports :

```ts
import LayerSelector from './controls/LayerSelector.vue'
import ToolOptions from './ToolOptions.vue'
import {hasToolOptions} from '@core/tool-options'
import type {LayerName} from '../../types'

const store = useNoteStore()
```

- [ ] **Step 2: Monter `<ToolOptions />` sous le calque**

Remplacer la fin du template :

```html
		<div class="ts-section">
			<span class="ts-label">Calque</span>
			<LayerSelector
				:model-value="store.tool.layer"
				@update:model-value="onLayer"
			/>
		</div>
	</div>
</template>
```

par :

```html
		<div class="ts-section">
			<span class="ts-label">Calque</span>
			<LayerSelector
				:model-value="store.tool.layer"
				@update:model-value="onLayer"
			/>
		</div>
		<ToolOptions v-if="hasToolOptions(store.tool.tool)" />
	</div>
</template>
```

- [ ] **Step 3: Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur.

- [ ] **Step 4: Vérifier en preview**

Run: `npm run dev`
1. Re-tap du **vecteur** → le panneau montre Trait + Flèche (arrivée active par défaut) en plus de épaisseur/calque.
2. Re-tap du **rectangle** → section Remplissage (toggle + slider d'opacité quand activé).
3. Re-tap de l'**arc** → Secteur + Flèche + Remplissage.
4. Re-tap du **surligneur** / **texte** → pas de section d'options (épaisseur/calque seuls).

- [ ] **Step 5: Commit**

```bash
git add src/vue/components/ToolSettingsPanel.vue
git commit -m "feat(tools): options de tracé dans le panneau de réglages"
```

---

### Task 5 : Appliquer les options aux nouveaux tracés

**Files:**
- Modify: `src/core/ShapeFactory.ts` (`ShapeStartConfig` + cas `arc`)
- Modify: `src/vue/NoteCanvas.vue` (`startNewShape`)

> `arrowStart/arrowEnd/arrowStyle/lineStyle/fill/fillOpacity` passent déjà par `ShapeStartConfig` → `options` → constructeur. Ajout de `sector` (injecté dans l'`ArcConfig` dégénéré). `bezier` via `engine.bezier`.

- [ ] **Step 1: Ajouter `sector` à `ShapeStartConfig`**

Dans `src/core/ShapeFactory.ts`, dans l'interface `ShapeStartConfig`, après `fillOpacity?: number` :

```ts
    fill?: boolean
    fillOpacity?: number
    sector?: boolean
    toolMode?: string
```

- [ ] **Step 2: Injecter `sector` dans le cas `arc`**

Dans `ShapeFactory.create`, remplacer le cas `arc` :

```ts
            case "arc":
                return new Arc(
                    (values as ArcConfig) ?? { cx: x, cy: y, radius: 0, startAngle: 0, endAngle: 0, sector: config.sector ?? false },
                    options
                )
```

- [ ] **Step 3: Transmettre les options dans `startNewShape`**

Dans `src/vue/NoteCanvas.vue`, remplacer `startNewShape` :

```ts
function startNewShape(pointerId: number) {
  if (!engine.value) return
  const resolved = resolveToolForPointer(pointerId)
  const opts = store.toolOptionsMemory[resolved.tool]
  engine.value.bezier = opts.bezier
  engine.value.beginDraw({
    layer: store.tool.layer,
    color: store.tool.color ?? 'black',
    width: resolved.width,
    tool: resolved.tool,
    createdAt: Date.now(),
    x: 0,
    y: 0,
    toolMode: store.tool.toolModes[resolved.tool],
    arrowStart: opts.arrowStart,
    arrowEnd: opts.arrowEnd,
    arrowStyle: opts.arrowStyle,
    lineStyle: opts.lineStyle,
    fill: opts.fill,
    fillOpacity: opts.fillOpacity,
    sector: opts.sector,
  })
}
```

- [ ] **Step 4: Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur.

- [ ] **Step 5: Vérifier en preview**

Run: `npm run dev`
1. Régler le **vecteur** sans flèche → tracer : pas de flèche. Avec flèche arrivée → tracer : flèche.
2. **Segment** en tirets → tracer : trait en tirets.
3. **Rectangle** rempli (opacité 50 %) → tracer : rectangle rempli translucide.
4. **Arc** en secteur → tracer : secteur. **Crayon** lissage non → tracer : tracé non lissé.

- [ ] **Step 6: Commit**

```bash
git add src/core/ShapeFactory.ts src/vue/NoteCanvas.vue
git commit -m "feat(tools): applique les options d'outil aux nouveaux tracés"
```

---

### Task 6 : Vérification finale

**Files:** aucun (vérification)

- [ ] **Step 1: Suite de tests verte**

Run: `npm run test`
Expected: PASS — dont `tests/core/tool-options.test.ts` ; aucune régression.

- [ ] **Step 2: Build de la librairie**

Run: `npm run build`
Expected: build `dist/pi-note.*` sans erreur.

- [ ] **Step 3: Revue preview**

Dans `npm run dev` :
- [ ] Chaque outil montre ses sections attendues (cf. tableau spec) ; surligneur/texte/graphe : aucune
- [ ] Les réglages sont **mémorisés par outil** (changer d'outil et revenir conserve les options)
- [ ] Les options s'appliquent aux **nouveaux tracés** (flèches, tirets, remplissage + opacité, secteur, lissage)
- [ ] Le panneau se ferme toujours par re-tap / changement d'outil / dessin (régression phase 3)

---

## Self-review

**Couverture spec :**
- Mémoire par outil → Task 2 (`toolOptionsMemory`).
- Périmètre / mapping par outil → Task 1 (`toolOptionFlags`) + Task 3 (UI).
- Défauts (vecteur flèche, reste neutre) → Task 1 (`defaultToolOptions`).
- Composant réutilisable `ToolOptions.vue` → Task 3.
- Application aux nouveaux tracés (`sector` dans `ShapeStartConfig`, `bezier` via engine, reste via options) → Task 5.
- `closed` retiré (piloté par `finalize`) → absent du modèle (Task 1) et du threading (Task 5).
- `ShapeProperties.vue` non touché → conforme.

**Cohérence des types/signatures :** `ToolOptions`/`defaultToolOptions`/`toolOptionFlags`/`hasToolOptions` définis Task 1, consommés Tasks 2-5. `toolOptionsMemory` exposé Task 2, lu par `ToolOptions.vue` (Task 3) et `startNewShape` (Task 5). `ShapeStartConfig.sector` ajouté Task 5 (cas arc) et passé par `startNewShape`. `engine.bezier` (public, existant) réglé Task 5. Classes CSS réutilisées (`.btn-toggle`, `.btn-active`, `.ts-section`, `.ts-label`) confirmées présentes ; nouvelles `.to-*` ajoutées Task 3.

**Placeholders :** aucun — code complet ou édition exacte à chaque étape.

**Portabilité :** zéro `<style>` (CSS dans `pi-note.css`), priorité au store (mutation de `toolOptionsMemory`), composant `ToolOptions` réutilisable (phase 5), réutilisation des classes de boutons génériques.

---

## Execution Handoff

Plan complet, sauvegardé dans `.claude/docs/plans/2026-06-03-options-outil.md`.
