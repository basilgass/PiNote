# Tiroir repensé en menu — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformer le tiroir `⋮` en menu : actions Fichier directes (Nouveau · Ouvrir · Enregistrer), dépliables Exporter et Zoom, puis sections Document · Calques · Navigation.

**Architecture:** `NoteSidebar` devient la coquille du menu : 3 entrées d'action (`.pn-menu-item`) qui ferment le tiroir, deux dépliables (Exporter inline, Zoom = `ZoomControls` réutilisé) et trois sections repliables (réutilisant le pattern `.sec`/`.sec-header` existant). `SidebarPanelCanvas` (Document) est allégé des actions remontées dans le menu (nouveau document, enregistrer/charger, export). Aucun nouveau store ni logique pure — recâblage d'appels existants.

**Tech Stack:** Vue 3 `<script setup>`, Pinia, CSS dans `src/styles/pi-note.css` (zéro `<style>`).

**Spec :** `.claude/docs/specs/2026-06-03-menu-tiroir-design.md`. Voir [[project_redesign_interface]].

**Faits établis :** `.pn-menu-item` est plein largeur, aligné à gauche (réutilisable pour les actions). `.sec`/`.sec-header`/`.chevron` (pattern repliable) existent. `ZoomControls.vue` (slider %, −/+, Tout afficher, 100 %, A4 ↕/↔) existe mais est orphelin. `store` expose déjà `newDocument`, `exportJSON`, `importJSON`, `exportPNG`, et le zoom via `ZoomControls`.

**Pas de test unitaire :** restructuration UI ; vérification en preview (comme phases 1/3/4).

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/vue/components/Sidebar/SidebarPanelCanvas.vue` | Contenu « Document » allégé (garde Pages/Titre/Fond/Snap/PDF) | Modifier |
| `src/vue/components/Sidebar/NoteSidebar.vue` | Coquille du menu (actions + Exporter/Zoom + sections) | Remplacer |
| `src/styles/pi-note.css` | `.menu-sep` + `.menu-export` | Modifier |

---

### Task 1 : Alléger `SidebarPanelCanvas.vue` (Document)

**Files:**
- Modify: `src/vue/components/Sidebar/SidebarPanelCanvas.vue`

Retire les actions remontées dans le menu : « Nouveau document », « Enregistrer / Charger », « Export ». Garde Pages (+ Nouvelle · Pages…), Titre, Fond, PDF, Snap.

- [ ] **Step 1 : Retirer le handler `confirmNewDocument`**

Supprimer dans le `<script setup>` :

```ts
function confirmNewDocument() {
  if (confirm('Nouveau document : toutes les pages seront supprimées. Continuer ?')) {
    store.newDocument()
  }
}
```

- [ ] **Step 2 : Retirer le ref `fileInput` et le handler `onFileLoad`**

Supprimer dans le `<script setup>` :

```ts
const fileInput = ref<HTMLInputElement | null>(null)

async function onFileLoad(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  await store.importJSON(file)
  input.value = ''
}
```

- [ ] **Step 3 : Retirer le bouton « Nouveau » de l'entête des pages**

Dans le `<template>`, supprimer ce bouton (laisse « + Nouvelle » et « Pages… ») :

```html
			<button
				class="btn btn-sm btn-danger"
				title="Nouveau document vierge"
				@click="confirmNewDocument()"
			>
				Nouveau
			</button>
```

- [ ] **Step 4 : Retirer le bloc « Enregistrer / Charger »**

Supprimer entièrement :

```html
		<!-- Enregistrer / Charger -->
		<div class="canvas-field export-field">
			<button
				class="btn btn-sm"
				title="Enregistrer en JSON"
				@click="store.exportJSON()"
			>
				Enregistrer
			</button>
			<button
				class="btn btn-sm"
				title="Charger un fichier .pinote.json"
				@click="fileInput?.click()"
			>
				Charger
			</button>
			<input
				ref="fileInput"
				type="file"
				accept=".json,.pinote.json"
				style="display:none"
				@change="onFileLoad"
			>
		</div>
```

- [ ] **Step 5 : Retirer le bloc « Export »**

Supprimer entièrement :

```html
		<!-- Export -->
		<div class="canvas-field export-field">
			<button
				class="btn btn-sm"
				title="Export résolution écran"
				@click="store.exportPNG('screen')"
			>
				PNG
			</button>
			<button
				class="btn btn-sm"
				title="A4 orientation automatique"
				@click="store.exportPNG('a4-auto')"
			>
				A4 auto
			</button>
			<button
				class="btn btn-sm"
				title="A4 portrait"
				@click="store.exportPNG('a4-portrait')"
			>
				A4 ↕
			</button>
			<button
				class="btn btn-sm"
				title="A4 paysage"
				@click="store.exportPNG('a4-landscape')"
			>
				A4 ↔
			</button>
		</div>
```

- [ ] **Step 6 : Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur (aucune référence résiduelle à `confirmNewDocument`, `onFileLoad`, `fileInput`).

- [ ] **Step 7 : Commit**

Run:
`git add src/vue/components/Sidebar/SidebarPanelCanvas.vue`
`git commit -m "refactor(menu): Document allégé (actions remontées au menu)"`

---

### Task 2 : Réécrire `NoteSidebar.vue` en menu + CSS

**Files:**
- Replace: `src/vue/components/Sidebar/NoteSidebar.vue`
- Modify: `src/styles/pi-note.css`

Actions Fichier (`.pn-menu-item`, ferment le tiroir) ; Exporter (déplié inline, chaque option exporte puis ferme) ; Zoom (`ZoomControls`, ne ferme pas) ; sections Document · Calques · Navigation (repli, ne ferment pas).

- [ ] **Step 1 : Remplacer le contenu de `NoteSidebar.vue`**

Le fichier complet est fourni au Step 2 (marqueurs `<<<VUE` / `VUE` à retirer).

- [ ] **Step 2 : Contenu exact du fichier**

<<<VUE
<script setup lang="ts">
import {ref} from 'vue'
import SidebarPanelNavigator from './SidebarPanelNavigator.vue'
import SidebarPanelCanvas from './SidebarPanelCanvas.vue'
import SidebarPanelLayers from './SidebarPanelLayers.vue'
import ZoomControls from '../ZoomControls.vue'
import PiIcon from '../PiIcon.vue'
import {useNoteStore} from "../../../store/useNoteStore"

const store = useNoteStore()

const openExport    = ref(false)
const openZoom      = ref(false)
const openDocument  = ref(false)
const openLayers    = ref(false)
const openNavigator = ref(false)

const fileInput = ref<HTMLInputElement | null>(null)

async function onFileLoad(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  await store.importJSON(file)
  input.value = ''
  store.sidebarOpen = false
}

function newDocument() {
  if (confirm('Nouveau document : toutes les pages seront supprimées. Continuer ?')) {
    store.newDocument()
    store.sidebarOpen = false
  }
}

function save() {
  store.exportJSON()
  store.sidebarOpen = false
}

function exportPNG(format: 'screen' | 'a4-auto' | 'a4-portrait' | 'a4-landscape') {
  store.exportPNG(format)
  store.sidebarOpen = false
}
</script>

<template>
	<div class="sidebar">
		<!-- Topbar -->
		<div class="sidebar-topbar">
			<span class="sidebar-title">PiNote</span>
			<div class="sidebar-topbar-panel">
				<button class="close-btn" title="Fermer le panneau" @click="store.sidebarOpen = false">
					<PiIcon icon="chevron-right" />
				</button>
			</div>
		</div>

		<!-- Actions Fichier -->
		<button class="pn-menu-item" @click="newDocument()"><span>Nouveau document</span></button>
		<button class="pn-menu-item" @click="fileInput?.click()"><span>Ouvrir…</span></button>
		<button class="pn-menu-item" @click="save()"><span>Enregistrer</span></button>
		<input ref="fileInput" type="file" accept=".json,.pinote.json" style="display:none" @change="onFileLoad">

		<!-- Exporter (déplié inline) -->
		<div class="sec">
			<button class="sec-header" @click="openExport = !openExport">
				<span class="sec-title">Exporter</span>
				<span class="chevron" :class="{ open: openExport }"><PiIcon icon="chevron-right" /></span>
			</button>
			<div v-show="openExport" class="menu-export">
				<button class="btn btn-sm" @click="exportPNG('screen')">PNG</button>
				<button class="btn btn-sm" @click="exportPNG('a4-auto')">A4 auto</button>
				<button class="btn btn-sm" @click="exportPNG('a4-portrait')">A4 ↕</button>
				<button class="btn btn-sm" @click="exportPNG('a4-landscape')">A4 ↔</button>
			</div>
		</div>

		<!-- Zoom (déplié, ne ferme pas) -->
		<div class="sec">
			<button class="sec-header" @click="openZoom = !openZoom">
				<span class="sec-title">Zoom</span>
				<span class="chevron" :class="{ open: openZoom }"><PiIcon icon="chevron-right" /></span>
			</button>
			<ZoomControls v-show="openZoom" />
		</div>

		<div class="menu-sep" />

		<!-- Document -->
		<div class="sec">
			<button class="sec-header" @click="openDocument = !openDocument">
				<span class="sec-title">Document</span>
				<span class="chevron" :class="{ open: openDocument }"><PiIcon icon="chevron-right" /></span>
			</button>
			<sidebar-panel-canvas v-show="openDocument" />
		</div>

		<!-- Calques -->
		<div class="sec">
			<button class="sec-header" @click="openLayers = !openLayers">
				<span class="sec-title">Calques</span>
				<span class="chevron" :class="{ open: openLayers }"><PiIcon icon="chevron-right" /></span>
			</button>
			<sidebar-panel-layers v-show="openLayers" />
		</div>

		<!-- Navigation -->
		<div class="sec sec-history">
			<div class="sec-header-row">
				<button class="sec-header-btn" @click="openNavigator = !openNavigator">
					<span class="sec-title">Navigation</span>
					<span class="chevron" :class="{ open: openNavigator }"><PiIcon icon="chevron-right" /></span>
				</button>
			</div>
			<sidebar-panel-navigator v-show="openNavigator" />
		</div>
	</div>
</template>
VUE

- [ ] **Step 3 : Ajouter le CSS du menu**

Dans `src/styles/pi-note.css`, à la suite du bloc `.sidebar-backdrop { … }` (ajouté en phase 4), insérer :

```css
/* Menu (tiroir) : séparateur de groupe + rangée d'export */
.menu-sep {
  height: 1px;
  background: var(--pn-border);
  margin: 6px 8px;
}
.menu-export {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 4px 12px 10px;
}
```

- [ ] **Step 4 : Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur.

- [ ] **Step 5 : Vérifier en preview**

Run: `npm run dev`
1. `⋮` ouvre le menu : en haut **Nouveau document · Ouvrir… · Enregistrer**, puis **Exporter ▸** et **Zoom ▸**, séparateur, puis **Document · Calques · Navigation**.
2. **Nouveau document** → confirmation → repart vierge, le tiroir se ferme.
3. **Ouvrir…** → sélecteur de fichier `.json` → charge, le tiroir se ferme.
4. **Enregistrer** → sauvegarde `.json`, le tiroir se ferme.
5. **Exporter** se déplie (PNG · A4 auto · A4 ↕ · A4 ↔) ; cliquer une option exporte et ferme le tiroir.
6. **Zoom** se déplie (slider %, −/+, Tout afficher, 100 %, A4 ↕/↔) ; ajuster le zoom **ne ferme pas** le tiroir, l'effet est visible sur le canvas à gauche.
7. **Document** ne contient plus Nouveau/Enregistrer/Charger/Export (garde Pages, Titre, Fond, Snap, PDF). **Calques** et **Navigation** fonctionnent.

- [ ] **Step 6 : Commit**

Run:
`git add src/vue/components/Sidebar/NoteSidebar.vue src/styles/pi-note.css`
`git commit -m "feat(menu): tiroir en menu (actions Fichier + Exporter + Zoom + sections)"`

---

### Task 3 : Vérification finale

**Files:** aucun (vérification)

- [ ] **Step 1 : Suite de tests verte**

Run: `npm run test`
Expected: PASS — aucune régression (88 tests).

- [ ] **Step 2 : Build de la librairie**

Run: `npm run build`
Expected: build `dist/pi-note.*` sans erreur.

- [ ] **Step 3 : Revue preview**

Dans `npm run dev` :
- [ ] Actions Fichier (Nouveau · Ouvrir · Enregistrer) opérationnelles et ferment le tiroir
- [ ] Exporter : les 4 variantes exportent ; Zoom : contrôle complet PC (slider/±/fit/100 %/A4)
- [ ] Document allégé ; Calques et Navigation OK
- [ ] Le tiroir s'ouvre/ferme (⋮ / backdrop / chevron) comme en phase 4

---

## Self-review

**Couverture spec :**
- Entrées d'action Nouveau · Ouvrir · Enregistrer (ferment le tiroir) → Task 2 (`newDocument`/`onFileLoad`/`save`).
- Exporter déplié (PNG · A4 auto/↕/↔), ferme après export → Task 2 (`exportPNG` + `menu-export`).
- Zoom déplié = `ZoomControls`, ne ferme pas → Task 2.
- Sections Document · Calques · Navigation (repli, ne ferment pas) → Task 2 ; Document allégé → Task 1.
- Réutilisation `ZoomControls`/`PagesDialog`/panneaux Calques/Navigation → Tasks 1-2 (inchangés).

**Cohérence des signatures :** `store.newDocument()`, `store.exportJSON()`, `store.importJSON(file)`, `store.exportPNG('screen'|'a4-auto'|'a4-portrait'|'a4-landscape')` (signatures existantes). `ZoomControls` importé depuis `../ZoomControls.vue` (chemin relatif depuis `components/Sidebar/`). Classes réutilisées : `.pn-menu-item`, `.sec`, `.sec-header`, `.sec-history`, `.sec-header-row`, `.sec-header-btn`, `.chevron`, `.btn .btn-sm` ; nouvelles : `.menu-sep`, `.menu-export`.

**Placeholders :** aucun — contenu exact de `NoteSidebar.vue` fourni (marqueurs à retirer) ; retraits de `SidebarPanelCanvas` cités au texte près.

**Portabilité :** zéro `<style>`, pilotage par le store (`sidebarOpen`, méthodes existantes), réutilisation maximale des composants et classes.

---

## Execution Handoff

Plan complet, sauvegardé dans `.claude/docs/plans/2026-06-03-menu-tiroir.md`.
