# Phase 4 — Tiroir latéral (menu ⋮) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformer la sidebar permanente (en flux, qui pousse le canvas) en **tiroir latéral masqué par défaut**, ouvert par le bouton `⋮` du dock, avec les sections **Navigation · Calques · Document** (la section Propriétés est retirée).

**Architecture:** La sidebar passe d'un panneau in-flow (`flex` 220px) à un **overlay** ancré à droite qui glisse (`transform: translateX`), avec un **backdrop** cliquable pour fermer ; le canvas occupe alors toute la largeur en permanence. `NoteSidebar` est restructurée (réordonnée, Propriétés supprimée, Canvas renommé Document). L'ouverture/fermeture réutilise `store.sidebarOpen` (déjà câblé : `⋮` → `true`, fermeture → `false`).

**Tech Stack:** Vue 3 `<script setup>`, Pinia, CSS dans `src/styles/pi-note.css` (zéro `<style>`).

**Spec :** `.claude/docs/specs/2026-06-02-redesign-interface-design.md` §6. Voir [[project_redesign_interface]].

**Rappels d'état :** `⋮` du dock fait déjà `store.sidebarOpen = true` (phase 1) ; le bouton de fermeture fait `false`. Le mini-panneau a été retiré en phase 1. `SidebarPanelCanvas` (pages, titre, fond, PDF, snap, zoom/fit, export, charger/enregistrer, nouveau document, tout effacer) devient « Document ». `SidebarPanelProperties.vue` cesse d'être monté ici (suppression du fichier → phase 5).

**Pas de test unitaire :** phase UI (CSS + template). Tout se vérifie en preview, comme les phases 1/3.

---

## Structure des fichiers

| Fichier | Rôle | Action |
|---|---|---|
| `src/vue/components/Sidebar/NoteSidebar.vue` | Sections Navigation · Calques · Document (Propriétés retirée) | Remplacer |
| `src/store/useNoteStore.ts` | `sidebarOpen` masqué par défaut (`false`) | Modifier |
| `src/vue/NoteCanvas.vue` | Backdrop du tiroir (ferme au tap hors tiroir) | Modifier |
| `src/styles/pi-note.css` | `.sidebar-wrapper` en tiroir glissant + `.sidebar-backdrop` | Modifier |

---

### Task 1 : Restructurer `NoteSidebar.vue`

**Files:**
- Replace: `src/vue/components/Sidebar/NoteSidebar.vue`

Ordre cible : **Navigation · Calques · Document**. Section Propriétés retirée (avec son import, son ref `openProps` et le watch d'auto-ouverture). « Canvas » renommé « Document » (le composant `SidebarPanelCanvas` reste).

- [ ] **Step 1 : Remplacer le contenu du fichier**

Écrire dans `src/vue/components/Sidebar/NoteSidebar.vue` :

- `<script setup>` : importer `ref`, `SidebarPanelNavigator`, `SidebarPanelCanvas`, `SidebarPanelLayers`, `PiIcon`, `useNoteStore`. Déclarer `const store = useNoteStore()` et trois refs `openNavigator`, `openLayers`, `openDocument` (toutes `ref(false)`). **Ne plus** importer `watch` ni `SidebarPanelProperties` ; **supprimer** `openProps` et le `watch(() => store.selectedShapeId, …)`.
- `<template>` : conserver la topbar (titre `PiNote` + bouton de fermeture `@click="store.sidebarOpen = false"`). Puis trois sections `.sec` dans l'ordre :
  1. **Navigation** (`.sec .sec-history`, header via `.sec-header-row` / `.sec-header-btn`, `openNavigator`, `<sidebar-panel-navigator v-show="openNavigator" />`).
  2. **Calques** (`.sec`, `.sec-header`, `openLayers`, `<sidebar-panel-layers v-show="openLayers" />`).
  3. **Document** (`.sec`, `.sec-header`, `openDocument`, libellé `Document`, `<sidebar-panel-canvas v-show="openDocument" />`).
- **Supprimer** entièrement la section `.sec.sec-props` (Propriétés).

Le fichier complet à écrire est fourni au Step 2 ci-dessous (copier tel quel).

- [ ] **Step 2 : Contenu exact du fichier**

Remplacer tout `src/vue/components/Sidebar/NoteSidebar.vue` par :

<<<VUE
<script setup lang="ts">
import {ref} from 'vue'
import SidebarPanelNavigator from './SidebarPanelNavigator.vue'
import SidebarPanelCanvas from './SidebarPanelCanvas.vue'
import SidebarPanelLayers from './SidebarPanelLayers.vue'
import PiIcon from '../PiIcon.vue'
import {useNoteStore} from "../../../store/useNoteStore"

const store = useNoteStore()

const openNavigator = ref(false)
const openLayers    = ref(false)
const openDocument  = ref(false)
</script>

<template>
	<div class="sidebar">
		<!-- Topbar -->
		<div class="sidebar-topbar">
			<span class="sidebar-title">PiNote</span>
			<div class="sidebar-topbar-panel">
				<button
					class="close-btn"
					title="Fermer le panneau"
					@click="store.sidebarOpen = false"
				>
					<PiIcon icon="chevron-right" />
				</button>
			</div>
		</div>

		<!-- 1. Navigation -->
		<div class="sec sec-history">
			<div class="sec-header-row">
				<button class="sec-header-btn" @click="openNavigator = !openNavigator">
					<span class="sec-title">Navigation</span>
					<span class="chevron" :class="{ open: openNavigator }"><PiIcon icon="chevron-right" /></span>
				</button>
			</div>
			<sidebar-panel-navigator v-show="openNavigator" />
		</div>

		<!-- 2. Calques -->
		<div class="sec">
			<button class="sec-header" @click="openLayers = !openLayers">
				<span class="sec-title">Calques</span>
				<span class="chevron" :class="{ open: openLayers }"><PiIcon icon="chevron-right" /></span>
			</button>
			<sidebar-panel-layers v-show="openLayers" />
		</div>

		<!-- 3. Document -->
		<div class="sec">
			<button class="sec-header" @click="openDocument = !openDocument">
				<span class="sec-title">Document</span>
				<span class="chevron" :class="{ open: openDocument }"><PiIcon icon="chevron-right" /></span>
			</button>
			<sidebar-panel-canvas v-show="openDocument" />
		</div>
	</div>
</template>
VUE

(Remplacer les marqueurs `<<<VUE` / `VUE` par le contenu réel du fichier — ils ne servent qu'à délimiter le bloc dans ce plan.)

- [ ] **Step 3 : Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur ; aucun import résiduel de `SidebarPanelProperties` ou `watch` dans le fichier.

- [ ] **Step 4 : Commit**

Run:
`git add src/vue/components/Sidebar/NoteSidebar.vue`
`git commit -m "feat(drawer): sidebar restructurée (Navigation · Calques · Document)"`

---

### Task 2 : Convertir la sidebar en tiroir (overlay glissant + backdrop)

**Files:**
- Modify: `src/store/useNoteStore.ts`
- Modify: `src/vue/NoteCanvas.vue`
- Modify: `src/styles/pi-note.css`

Masqué par défaut ; overlay ancré à droite qui glisse ; backdrop cliquable. Le canvas occupe toute la largeur en permanence.

- [ ] **Step 1 : Masquer le tiroir par défaut (store)**

Dans `src/store/useNoteStore.ts`, remplacer :

`  const sidebarOpen = ref(true)`

par :

`  const sidebarOpen = ref(false)`

- [ ] **Step 2 : Ajouter le backdrop dans `NoteCanvas.vue`**

Dans `src/vue/NoteCanvas.vue`, remplacer le bloc de montage de la sidebar :

```
		<!-- Sidebar -->
		<div
			class="sidebar-wrapper"
			:class="{ closed: !store.sidebarOpen }"
		>
			<note-sidebar />
		</div>
```

par :

```
		<!-- Tiroir latéral (menu ⋮) -->
		<div
			v-if="store.sidebarOpen"
			class="sidebar-backdrop"
			@click="store.sidebarOpen = false"
		/>
		<div
			class="sidebar-wrapper"
			:class="{ closed: !store.sidebarOpen }"
		>
			<note-sidebar />
		</div>
```

- [ ] **Step 3 : Restyler `.sidebar-wrapper` en tiroir glissant + backdrop (CSS)**

Dans `src/styles/pi-note.css`, remplacer ce bloc :

```
.sidebar-wrapper {
  width: 220px;
  flex-shrink: 0;
  height: 100%;
  overflow: hidden;
  transition: width 0.25s ease;
  border-left: 1px solid var(--pn-border);
  box-shadow: -4px 0 16px rgba(0, 0, 0, 0.05);
}
.sidebar-wrapper.closed {
  width: 0;
  border-left: none;
  box-shadow: none;
}
```

par :

```
.sidebar-wrapper {
  position: absolute;
  top: 0;
  right: 0;
  height: 100%;
  width: 220px;
  z-index: 1100;
  overflow: hidden;
  transform: translateX(0);
  transition: transform 0.25s ease;
  border-left: 1px solid var(--pn-border);
  box-shadow: -4px 0 16px rgba(0, 0, 0, 0.12);
}
.sidebar-wrapper.closed {
  transform: translateX(100%);
  box-shadow: none;
}

.sidebar-backdrop {
  position: absolute;
  inset: 0;
  z-index: 1050;
  background: rgba(0, 0, 0, 0.28);
}
```

- [ ] **Step 4 : Vérifier la compilation**

Run: `npm run build`
Expected: build sans erreur.

- [ ] **Step 5 : Vérifier en preview**

Run: `npm run dev`
1. Au chargement : pas de sidebar visible, le canvas occupe toute la largeur (dock + ruban seuls).
2. Taper `⋮` du dock → le tiroir glisse depuis la droite, par-dessus le canvas, avec un fond assombri.
3. Taper le fond assombri (hors tiroir) → le tiroir se referme.
4. Taper le bouton de fermeture (chevron) → se referme.
5. Sections **Navigation · Calques · Document** repliables ; **plus de section Propriétés**.
6. Sélectionner un objet : la barre flottante gère ses propriétés (le tiroir n'apparaît pas tout seul).

- [ ] **Step 6 : Commit**

Run:
`git add src/store/useNoteStore.ts src/vue/NoteCanvas.vue src/styles/pi-note.css`
`git commit -m "feat(drawer): sidebar en tiroir latéral overlay (masqué par défaut + backdrop)"`

---

### Task 3 : Vérification finale

**Files:** aucun (vérification)

- [ ] **Step 1 : Suite de tests verte**

Run: `npm run test`
Expected: PASS — aucune régression (88 tests).

- [ ] **Step 2 : Build de la librairie**

Run: `npm run build`
Expected: build `dist/pi-note.*` sans erreur.

- [ ] **Step 3 : Revue preview du critère de phase (spec §Découpage, ligne « 4 »)**

Critère : « ouvrir / fermer le tiroir, naviguer, régler le document ». Dans `npm run dev` :
- [ ] `⋮` ouvre le tiroir ; backdrop + chevron le ferment
- [ ] Navigation : naviguer dans les objets
- [ ] Calques : visibilité des calques
- [ ] Document : pages, titre, fond, snap, **zoom / fit**, export, enregistrer/charger, nouveau document, tout effacer
- [ ] Plus de section Propriétés ; le canvas reste pleine largeur

---

## Self-review

**Couverture spec (§6) :**
- Sidebar → tiroir masqué par défaut, ouvert par `⋮` → Task 2 (store `false`, CSS overlay) + câblage `⋮` (phase 1).
- Sections repliables Navigation · Calques · Document → Task 1.
- Document = ancien panneau Canvas (zoom/fit inclus) → Task 1 (renommage, `SidebarPanelCanvas` conservé).
- Suppression section Propriétés → Task 1 (retrait section + import + watch).
- undo/redo hors topbar → déjà fait phase 1.

**Cohérence :** `store.sidebarOpen` (existant) pilote le tiroir ; `.sidebar-wrapper.closed` (classe existante, re-stylée) reste bindée dans `NoteCanvas`. Backdrop conditionné par `store.sidebarOpen`, z-index 1050 (sous le tiroir 1100, au-dessus du dock 1000). `SidebarPanelCanvas`/`SidebarPanelNavigator`/`SidebarPanelLayers` réutilisés tels quels.

**Placeholders :** aucun — le contenu exact de `NoteSidebar.vue` est fourni (Step 2 Task 1, marqueurs `<<<VUE`/`VUE` à retirer) ; éditions CSS/store/NoteCanvas exactes.

**Portabilité :** zéro `<style>`, pilotage par le store, réutilisation des composants de panneau existants. `SidebarPanelProperties.vue` non supprimé ici (fichier retiré en phase 5).

---

## Execution Handoff

Plan complet, sauvegardé dans `.claude/docs/plans/2026-06-03-redesign-phase4-tiroir.md`.
