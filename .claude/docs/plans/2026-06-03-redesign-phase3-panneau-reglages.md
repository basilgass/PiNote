# Phase 3 — Panneau de réglages de l'outil (re-tap) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-toucher l'outil déjà actif ouvre un petit panneau **au-dessus du dock** avec **épaisseur** + **calque** (la couleur est couverte par le ruban). Re-toucher à nouveau, choisir un autre outil, ou dessiner le referme.

**Architecture:** Le re-tap d'un outil actif était jusqu'ici un cycle de mode dans `selectTool` ; les modes étant désormais choisis via le popover ▾ (`setToolMode`), on réaffecte le re-tap à la bascule d'un état store `toolSettingsOpen`. Un composant `ToolSettingsPanel` (réutilisant `WidthSelector` + `LayerSelector`) se monte en tête du dock. La fermeture « toucher ailleurs » passe par `onPointerDown` du canvas.

**Tech Stack:** Vue 3 `<script setup>`, Pinia, Vitest, CSS dans `src/styles/pi-note.css` (zéro `<style>`).

**Spec :** `.claude/docs/specs/2026-06-02-redesign-interface-design.md` §4. Voir [[project_redesign_interface]].

**Rappel d'état :** les bottom-sheets `width`/`layer` de `NoteTools` ont déjà été retirés en phase 1. `WidthSelector` (presets par outil + slider) et `LayerSelector` (`MAIN`/`LAYER`/`T`) existent et sont réutilisés tels quels. Le dessin lit `store.tool.width` et `store.tool.layer`.

**Décision de conception :** le re-tap **ne cycle plus le mode** d'une forme multi-mode (les modes restent accessibles via le sélecteur ▾ avec ses boutons de mode inline). Le re-tap ouvre désormais le panneau de réglages. Les outils **sans réglages** (`select`, `move`) n'ouvrent pas de panneau.

**Hors-scope (déféré phase 5) :** nettoyage du champ `color` de `ToolMemory`, section Propriétés, CSS mort.

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/core/dock-tools.ts` | Ajout `toolHasSettings(tool)` (outils éligibles au panneau) | **Modifier** |
| `tests/core/dock-tools.test.ts` | Tests de `toolHasSettings` | **Modifier** |
| `src/store/useNoteStore.ts` | `toolSettingsOpen` + re-tap → bascule (retrait du cycle de mode / import `ShapeFactory`) | **Modifier** |
| `src/vue/components/ToolSettingsPanel.vue` | Panneau : épaisseur (`WidthSelector`) + calque (`LayerSelector`) | **Créer** |
| `src/vue/NoteTools.vue` | Monte le panneau en tête du dock (au-dessus du ruban) | **Modifier** |
| `src/vue/NoteCanvas.vue` | Ferme le panneau au `pointerdown` du canvas | **Modifier** |
| `src/styles/pi-note.css` | Styles du panneau | **Modifier** |

---

### Task 1 : `toolHasSettings` dans `dock-tools`

**Files:**
- Modify: `src/core/dock-tools.ts`
- Modify: `tests/core/dock-tools.test.ts`

- [ ] **Step 1: Écrire le test qui échoue**

Dans `tests/core/dock-tools.test.ts`, modifier la ligne d'import et ajouter un `describe` à la fin du fichier.

Remplacer la ligne d'import :

```ts
import {SHAPE_TOOLS, isShapeTool, dockToolsFor} from '../../src/core/dock-tools'
```

par :

```ts
import {SHAPE_TOOLS, isShapeTool, dockToolsFor, toolHasSettings} from '../../src/core/dock-tools'
```

Puis ajouter, après le dernier `})` du fichier :

```ts
describe('toolHasSettings', () => {
  it('vrai pour les outils ayant épaisseur/calque', () => {
    expect(toolHasSettings('pen')).toBe(true)
    expect(toolHasSettings('highlighter')).toBe(true)
    expect(toolHasSettings('eraser')).toBe(true)
    expect(toolHasSettings('line')).toBe(true)
    expect(toolHasSettings('text')).toBe(true)
  })

  it('faux pour les outils méta sans réglages (sélection, déplacer)', () => {
    expect(toolHasSettings('select')).toBe(false)
    expect(toolHasSettings('move')).toBe(false)
  })
})
```

- [ ] **Step 2: Lancer le test pour vérifier qu'il échoue**

Run: `npx vitest run tests/core/dock-tools.test.ts`
Expected: FAIL — `toolHasSettings is not a function` / import non résolu.

- [ ] **Step 3: Écrire l'implémentation**

Dans `src/core/dock-tools.ts`, ajouter à la fin du fichier :

```ts
/** Outils sans réglages d'épaisseur/calque : le re-tap n'ouvre pas le panneau. */
const NO_SETTINGS_TOOLS: ToolType[] = ['select', 'move']

/** Vrai si l'outil possède des réglages (épaisseur / calque) à exposer au re-tap. */
export function toolHasSettings(tool: ToolType): boolean {
  return !NO_SETTINGS_TOOLS.includes(tool)
}
```

- [ ] **Step 4: Lancer le test pour vérifier qu'il passe**

Run: `npx vitest run tests/core/dock-tools.test.ts`
Expected: PASS (6 tests : 4 existants + 2 nouveaux).

- [ ] **Step 5: Commit**

```bash
git add src/core/dock-tools.ts tests/core/dock-tools.test.ts
git commit -m "feat(dock): toolHasSettings (éligibilité au panneau de réglages)"
```

---

### Task 2 : Store — `toolSettingsOpen` + re-tap

**Files:**
- Modify: `src/store/useNoteStore.ts`

> Vérifié en preview (store non instanciable en Node). Retire le cycle de mode au re-tap (donc l'usage de `ShapeFactory` → import supprimé).

- [ ] **Step 1: Retirer l'import `ShapeFactory` (devenu inutile)**

Supprimer la ligne :

```ts
import {ShapeFactory} from '@core/ShapeFactory'
```

- [ ] **Step 2: Ajouter `toolHasSettings` à l'import dock-tools**

Remplacer :

```ts
import {isShapeTool} from '@core/dock-tools'
```

par :

```ts
import {isShapeTool, toolHasSettings} from '@core/dock-tools'
```

- [ ] **Step 3: Déclarer l'état `toolSettingsOpen`**

Juste après `const lastShapeTool = ref<ToolType>('line')` :

```ts
  const lastShapeTool = ref<ToolType>('line')

  /** Panneau de réglages de l'outil (épaisseur / calque), ouvert par re-tap de l'outil actif. */
  const toolSettingsOpen = ref(false)
```

- [ ] **Step 4: Réaffecter le re-tap dans `selectTool`**

Remplacer ce bloc :

```ts
    if (newTool === tool.tool) {
      const modes = ShapeFactory.getModes(newTool)
      if (modes.length > 1) {
        const cur = tool.toolModes[newTool] ?? modes[0].id
        const idx = modes.findIndex(m => m.id === cur)
        tool.toolModes = { ...tool.toolModes, [newTool]: modes[(idx + 1) % modes.length].id }
        toolSelectCount.value++
        return
      }
    }

    toolMemory[tool.tool].width = tool.width
```

par :

```ts
    if (newTool === tool.tool) {
      // Re-tap de l'outil actif : bascule le panneau de réglages (épaisseur / calque).
      if (toolHasSettings(newTool)) toolSettingsOpen.value = !toolSettingsOpen.value
      return
    }

    toolSettingsOpen.value = false   // changement d'outil : referme le panneau
    toolMemory[tool.tool].width = tool.width
```

- [ ] **Step 5: Exposer `toolSettingsOpen`**

Remplacer la ligne du `return` :

```ts
    lastShapeTool, setToolMode,
```

par :

```ts
    lastShapeTool, setToolMode, toolSettingsOpen,
```

- [ ] **Step 6: Vérifier compilation + non-régression**

Run: `npm run build && npx vitest run`
Expected: build sans erreur (aucun `ShapeFactory` résiduel) ; 78 tests passent.

- [ ] **Step 7: Commit**

```bash
git add src/store/useNoteStore.ts
git commit -m "feat(tools): re-tap de l'outil actif ouvre le panneau de réglages (store)"
```

---

### Task 3 : Composant `ToolSettingsPanel.vue`

**Files:**
- Create: `src/vue/components/ToolSettingsPanel.vue`
- Modify: `src/styles/pi-note.css`

> Réutilise `WidthSelector` (presets par outil + slider) et `LayerSelector` (`MAIN`/`LAYER`/`T`). L'épaisseur passe par `store.setToolWidth` (mémorisée par outil) ; le calque écrit directement `store.tool.layer` (valeur unique, lue au dessin).

- [ ] **Step 1: Créer le composant**

Créer `src/vue/components/ToolSettingsPanel.vue` :

```vue
<script setup lang="ts">
import {useNoteStore} from '../../store/useNoteStore'
import WidthSelector from './controls/WidthSelector.vue'
import LayerSelector from './controls/LayerSelector.vue'
import type {LayerName} from '../../types'

const store = useNoteStore()

function onWidth(v: number | undefined) {
  if (v === undefined) return
  store.setToolWidth(v)
}

function onLayer(v: LayerName | null | undefined) {
  store.tool.layer = v ?? null
}
</script>

<template>
	<div class="tool-settings">
		<div class="ts-section">
			<span class="ts-label">Épaisseur</span>
			<WidthSelector
				:model-value="store.tool.width"
				:tool="store.tool.tool"
				:color="store.tool.color"
				:show-slider="true"
				@update:model-value="onWidth"
			/>
		</div>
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

- [ ] **Step 2: Ajouter les styles du panneau**

Dans `src/styles/pi-note.css`, à la fin du fichier, ajouter :

```css
/* === Panneau de réglages de l'outil (re-tap, en tête du dock) === */
.tool-settings {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 8px;
  margin-bottom: 2px;
  border-bottom: 1px solid var(--pn-border);
}
.ts-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ts-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--pn-text-muted);
}
```

- [ ] **Step 3: Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur.

- [ ] **Step 4: Commit**

```bash
git add src/vue/components/ToolSettingsPanel.vue src/styles/pi-note.css
git commit -m "feat(tools): composant ToolSettingsPanel (épaisseur + calque)"
```

---

### Task 4 : Monter le panneau dans le dock

**Files:**
- Modify: `src/vue/NoteTools.vue`

> Monté comme **premier enfant** de `.note-tools` (au-dessus du ruban). Le dock étant ancré en bas (`bottom: 12px`), le panneau s'ajoute vers le haut sans déplacer la rangée d'outils.

- [ ] **Step 1: Importer le panneau**

Après `import ColorRibbon from '@pi-vue/components/ColorRibbon.vue'` :

```ts
import ColorRibbon from '@pi-vue/components/ColorRibbon.vue'
import ToolSettingsPanel from '@pi-vue/components/ToolSettingsPanel.vue'
```

- [ ] **Step 2: Insérer le panneau en tête du dock**

Remplacer :

```html
	<div class="note-tools">
		<ColorRibbon />
		<div class="nt-row">
```

par :

```html
	<div class="note-tools">
		<ToolSettingsPanel v-if="store.toolSettingsOpen" />
		<ColorRibbon />
		<div class="nt-row">
```

- [ ] **Step 3: Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur.

- [ ] **Step 4: Vérifier en preview**

Run: `npm run dev`
1. Sélectionner le crayon, le re-toucher → le panneau apparaît au-dessus du ruban (épaisseur + calque) ; la rangée d'outils ne bouge pas.
2. Régler l'épaisseur (presets + slider) et le calque → un trait suivant reflète les réglages.
3. Re-toucher le crayon → le panneau se referme.
4. Re-toucher `sélection` ou `déplacer` → aucun panneau (outils sans réglages).
5. Changer d'outil pendant que le panneau est ouvert → il se referme.

- [ ] **Step 5: Commit**

```bash
git add src/vue/NoteTools.vue
git commit -m "feat(tools): panneau de réglages monté en tête du dock"
```

---

### Task 5 : Fermer le panneau au dessin (canvas)

**Files:**
- Modify: `src/vue/NoteCanvas.vue` (`onPointerDown`, ~ligne 204)

> « Toucher ailleurs le referme » : un `pointerdown` sur le canvas ferme le panneau, sans empêcher le tracé (la fermeture se fait en début de handler, le dessin se poursuit).

- [ ] **Step 1: Fermer le panneau en début de `onPointerDown`**

Dans `src/vue/NoteCanvas.vue`, au tout début de `onPointerDown`, juste après la ligne `dbg(...)` :

```ts
function onPointerDown(event: PointerEvent) {
  dbg(`DOWN pid=${event.pointerId} type=${event.pointerType} w×h=${event.width}×${event.height} prim=${event.isPrimary} btn=${event.button} shift=${event.shiftKey}`)
  if (store.toolSettingsOpen) store.toolSettingsOpen = false
```

- [ ] **Step 2: Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur.

- [ ] **Step 3: Vérifier en preview**

Run: `npm run dev`
- Ouvrir le panneau (re-tap crayon), puis dessiner sur le canvas → le panneau se referme et le trait est bien tracé.

- [ ] **Step 4: Commit**

```bash
git add src/vue/NoteCanvas.vue
git commit -m "feat(tools): le dessin referme le panneau de réglages"
```

---

### Task 6 : Vérification finale de la phase

**Files:** aucun (vérification)

- [ ] **Step 1: Suite de tests verte**

Run: `npm run test`
Expected: PASS — dont les 2 nouveaux tests `toolHasSettings` ; aucune régression.

- [ ] **Step 2: Build de la librairie**

Run: `npm run build`
Expected: build `dist/pi-note.*` sans erreur.

- [ ] **Step 3: Revue preview du critère de phase (spec §Découpage, ligne « 3 »)**

Critère : « re-toucher l'outil actif, régler épaisseur et calque ». Dans `npm run dev` :
- [ ] Re-tap d'un outil de dessin → panneau épaisseur + calque au-dessus du dock
- [ ] Réglage épaisseur (presets + slider) appliqué au tracé suivant
- [ ] Réglage calque (M / L / T) appliqué au tracé suivant
- [ ] Re-tap, changement d'outil, ou dessin → referme le panneau
- [ ] `sélection` / `déplacer` : re-tap sans panneau
- [ ] Les modes des formes restent accessibles via le sélecteur ▾ (le re-tap ne cycle plus)

---

## Self-review

**Couverture spec (§4) :**
- Re-tap de l'outil actif ouvre un panneau au-dessus du dock → Task 2 (`toolSettingsOpen`) + Task 4 (montage).
- Contenu épaisseur + calque (couleur exclue, couverte par le ruban) → Task 3.
- Re-tap à nouveau ou toucher ailleurs referme → Task 2 (toggle / changement d'outil) + Task 5 (dessin).
- Remplace les bottom-sheets `width`/`layer` → déjà retirés en phase 1 ; le panneau est leur nouveau foyer.
- Détail visuel du slider à régler en preview → `WidthSelector` `:show-slider="true"` (Task 3).

**Cohérence des types/signatures :** `toolHasSettings(tool)` défini Task 1, utilisé Task 2. `toolSettingsOpen` (ref) exposé Task 2, lu Task 4 (`v-if`) et écrit Task 5. `WidthSelector` émet `update:modelValue:number` → `store.setToolWidth` ; `LayerSelector` émet `update:modelValue:LayerName|null` → `store.tool.layer`. Suppression du cycle de mode cohérente avec `setToolMode`/`pickMode` (inchangés) qui gèrent les modes.

**Placeholders :** aucun — chaque étape fournit le code complet ou l'édition exacte.

**Portabilité :** zéro `<style>` (CSS dans `pi-note.css`), réutilisation de `WidthSelector`/`LayerSelector`, priorité au store (pas de prop drilling), panneau piloté par un état store unique.

---

## Execution Handoff

Plan complet, sauvegardé dans `.claude/docs/plans/2026-06-03-redesign-phase3-panneau-reglages.md`.
