<script setup lang="ts">
import {ref, watch, watchEffect} from 'vue'
import PagesDialog from '../PagesDialog.vue'
import PiIcon from '../PiIcon.vue'
import {usePdfStore} from "../../../store/usePdfStore"
import {BackgroundMode} from "../../../types"
import {getConfig} from "../../../config/PiNoteConfig"
import {useNoteStore} from "../../../store/useNoteStore"

const store = useNoteStore()
const pdfStore = usePdfStore()

// ── Référence PDF ─────────────────────────────────────────────────────────────
const pdfFileInput = ref<HTMLInputElement | null>(null)

const currentPage = ref(store.pages.find(p => p.id === store.currentPageId))
watchEffect(() => {
  currentPage.value = store.pages.find(p => p.id === store.currentPageId)
})

// Noms de fichiers PDF mémorisés côté client (non persistés, reconstruits à l'import)
const pdfNames = ref<Record<string, string>>({})

async function onPdfImport(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = ''

  const { pdfId, pageCount } = await pdfStore.importPdf(file)
  pdfNames.value[pdfId] = file.name
  store.appendPdfPages(pdfId, pageCount, 'Page')
}

function detachPdf() {
  if (!currentPage.value) return
  store.setPdfReference(currentPage.value.id, undefined, undefined)
  pdfStore.clearReference()
}

// ── Pages ────────────────────────────────────────────────────────────────────
const showPagesDialog = ref(false)

const COLOR_PRESETS = getConfig().colorPresets

// ── Snap (sous-option de la grille) ──────────────────────────────────────────
const snapEnabled = ref(store.snapGrid.enabled)
const snapSize    = ref(store.snapGrid.size)

watch(() => store.snapGrid, (sg) => {
  snapEnabled.value = sg.enabled
  snapSize.value    = sg.size
}, { deep: true })

function toggleSnapGrid() {
  snapEnabled.value = !snapEnabled.value
  store.setSnapGrid({ enabled: snapEnabled.value, size: snapSize.value })
}

// ── Fond ──────────────────────────────────────────────────────────────────────
function patchBackground(patch: Record<string, unknown>, section: 'grid' | 'ruled' | 'hex') {
  store.setBackground({ ...store.backgroundState, [section]: { ...store.backgroundState[section], ...patch } })
}

/** Active un fond ; recliquer le fond actif le retire (retour à 'none'). Quitter la grille coupe le snap. */
function toggleBg(mode: BackgroundMode) {
  const next = store.backgroundState.mode === mode ? 'none' : mode
  store.setBackground({ ...store.backgroundState, mode: next })
  if (next !== 'grid' && store.snapGrid.enabled) {
    store.setSnapGrid({ enabled: false, size: store.snapGrid.size })
  }
}
</script>

<template>
	<div class="canvas-body">
		<!-- Titre -->
		<div class="canvas-field">
			<span class="sec-label">Titre</span>
			<input
				class="title-input"
				type="text"
				placeholder="Sans titre"
				:value="store.title"
				@input="store.setTitle(($event.target as HTMLInputElement).value)"
			>
		</div>

		<!-- Actions page -->
		<button class="pn-menu-item" @click="store.createPage()"><span>+ Nouvelle page</span></button>
		<button
			class="pn-menu-item"
			:disabled="pdfStore.isRendering"
			@click="pdfFileInput?.click()"
		>
			<span>{{ pdfStore.isRendering ? 'Importation du PDF…' : '+ Importer un PDF' }}</span>
		</button>
		<input
			ref="pdfFileInput"
			type="file"
			accept="application/pdf"
			style="display:none"
			@change="onPdfImport"
		>
		<button class="pn-menu-item" @click="showPagesDialog = true"><span>Pages…</span></button>

		<PagesDialog
			:open="showPagesDialog"
			@close="showPagesDialog = false"
		/>

		<!-- PDF attaché (contextuel) -->
		<div
			v-if="currentPage?.pdfId"
			class="canvas-field"
		>
			<span class="sec-label">PDF</span>
			<span
				class="opt-val"
				style="font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1"
			>
				{{ pdfNames[currentPage.pdfId] ?? currentPage.pdfId }}
				<template v-if="currentPage.pdfPageIndex !== undefined">(p.&nbsp;{{ currentPage.pdfPageIndex + 1 }})</template>
			</span>
			<button
				class="btn btn-sm btn-danger"
				title="Détacher le PDF de cette page"
				@click="detachPdf"
			>
				Détacher
			</button>
		</div>

		<!-- Fond : 3 toggles (grille / hex / lignes) -->
		<div class="canvas-field">
			<span class="sec-label">Fond</span>
			<div class="bg-modes">
				<button
					class="bg-mode-btn"
					:class="{ active: store.backgroundState.mode === 'grid' }"
					title="Grille"
					@click="toggleBg('grid')"
				>
					<PiIcon icon="bg-grid" />
				</button>
				<button
					class="bg-mode-btn"
					:class="{ active: store.backgroundState.mode === 'hex' }"
					title="Hexagones"
					@click="toggleBg('hex')"
				>
					<PiIcon icon="bg-hex" />
				</button>
				<button
					class="bg-mode-btn"
					:class="{ active: store.backgroundState.mode === 'ruled' }"
					title="Lignes"
					@click="toggleBg('ruled')"
				>
					<PiIcon icon="bg-line" />
				</button>
			</div>
		</div>

		<!-- Sous-options de la grille -->
		<div
			v-if="store.backgroundState.mode === 'grid'"
			class="bg-sub"
		>
			<div class="canvas-field">
				<span class="sec-label">Cellule</span>
				<input
					type="range"
					min="20"
					max="200"
					step="5"
					class="opt-slider"
					:value="store.backgroundState.grid?.size ?? 80"
					@input="patchBackground({ size: +($event.target as HTMLInputElement).value }, 'grid')"
				>
				<span class="opt-val">{{ store.backgroundState.grid?.size ?? 80 }}px</span>
			</div>
			<div class="canvas-field">
				<span class="sec-label">Trait</span>
				<input
					type="range"
					min="0.5"
					max="3"
					step="0.5"
					class="opt-slider"
					:value="store.backgroundState.grid?.lineWidth ?? 1"
					@input="patchBackground({ lineWidth: +($event.target as HTMLInputElement).value }, 'grid')"
				>
				<span class="opt-val">{{ store.backgroundState.grid?.lineWidth ?? 1 }}</span>
			</div>
			<div class="canvas-field">
				<span class="sec-label">Couleur</span>
				<div class="color-row">
					<button
						v-for="p in COLOR_PRESETS"
						:key="p.value"
						class="color-swatch"
						:style="{ background: p.value }"
						:class="{ active: (store.backgroundState.grid?.color ?? '#777777') === p.value }"
						:title="p.label"
						@click="patchBackground({ color: p.value }, 'grid')"
					/>
					<input
						type="color"
						class="color-pick"
						:value="store.backgroundState.grid?.color ?? '#777777'"
						@input="patchBackground({ color: ($event.target as HTMLInputElement).value }, 'grid')"
					>
				</div>
			</div>
			<div class="canvas-field">
				<span class="sec-label">Snap</span>
				<button
					class="btn btn-sm btn-opt snap-toggle"
					:class="{ 'btn-active': snapEnabled }"
					title="Aimanter à la grille"
					@click="toggleSnapGrid"
				>
					Aimanter
				</button>
			</div>
		</div>

		<!-- Sous-options des lignes -->
		<div
			v-else-if="store.backgroundState.mode === 'ruled'"
			class="bg-sub"
		>
			<div class="canvas-field">
				<span class="sec-label">Lignes</span>
				<input
					type="range"
					min="10"
					max="100"
					step="5"
					class="opt-slider"
					:value="store.backgroundState.ruled?.spacing ?? 40"
					@input="patchBackground({ spacing: +($event.target as HTMLInputElement).value }, 'ruled')"
				>
				<span class="opt-val">{{ store.backgroundState.ruled?.spacing ?? 40 }}px</span>
			</div>
			<div class="canvas-field">
				<span class="sec-label">Trait</span>
				<input
					type="range"
					min="0.5"
					max="3"
					step="0.5"
					class="opt-slider"
					:value="store.backgroundState.ruled?.lineWidth ?? 1"
					@input="patchBackground({ lineWidth: +($event.target as HTMLInputElement).value }, 'ruled')"
				>
				<span class="opt-val">{{ store.backgroundState.ruled?.lineWidth ?? 1 }}</span>
			</div>
			<div class="canvas-field">
				<span class="sec-label">Couleur</span>
				<div class="color-row">
					<button
						v-for="p in COLOR_PRESETS"
						:key="p.value"
						class="color-swatch"
						:style="{ background: p.value }"
						:class="{ active: (store.backgroundState.ruled?.color ?? '#777777') === p.value }"
						:title="p.label"
						@click="patchBackground({ color: p.value }, 'ruled')"
					/>
					<input
						type="color"
						class="color-pick"
						:value="store.backgroundState.ruled?.color ?? '#777777'"
						@input="patchBackground({ color: ($event.target as HTMLInputElement).value }, 'ruled')"
					>
				</div>
			</div>
		</div>

		<!-- Sous-options hexagones -->
		<div
			v-else-if="store.backgroundState.mode === 'hex'"
			class="bg-sub"
		>
			<div class="canvas-field">
				<span class="sec-label">Orient.</span>
				<div class="origin-row">
					<button
						class="btn btn-sm btn-opt"
						:class="{ 'btn-active': (store.backgroundState.hex?.orientation ?? 'pointy') === 'pointy' }"
						@click="patchBackground({ orientation: 'pointy' }, 'hex')"
					>
						sommet
					</button>
					<button
						class="btn btn-sm btn-opt"
						:class="{ 'btn-active': (store.backgroundState.hex?.orientation ?? 'pointy') === 'flat' }"
						@click="patchBackground({ orientation: 'flat' }, 'hex')"
					>
						arête
					</button>
				</div>
			</div>
			<div class="canvas-field">
				<span class="sec-label">Côté</span>
				<input
					type="range"
					min="10"
					max="150"
					step="5"
					class="opt-slider"
					:value="store.backgroundState.hex?.size ?? 40"
					@input="patchBackground({ size: +($event.target as HTMLInputElement).value }, 'hex')"
				>
				<span class="opt-val">{{ store.backgroundState.hex?.size ?? 40 }}px</span>
			</div>
			<div class="canvas-field">
				<span class="sec-label">Trait</span>
				<input
					type="range"
					min="0.5"
					max="3"
					step="0.5"
					class="opt-slider"
					:value="store.backgroundState.hex?.lineWidth ?? 1"
					@input="patchBackground({ lineWidth: +($event.target as HTMLInputElement).value }, 'hex')"
				>
				<span class="opt-val">{{ store.backgroundState.hex?.lineWidth ?? 1 }}</span>
			</div>
			<div class="canvas-field">
				<span class="sec-label">Couleur</span>
				<div class="color-row">
					<button
						v-for="p in COLOR_PRESETS"
						:key="p.value"
						class="color-swatch"
						:style="{ background: p.value }"
						:class="{ active: (store.backgroundState.hex?.color ?? '#777777') === p.value }"
						:title="p.label"
						@click="patchBackground({ color: p.value }, 'hex')"
					/>
					<input
						type="color"
						class="color-pick"
						:value="store.backgroundState.hex?.color ?? '#777777'"
						@input="patchBackground({ color: ($event.target as HTMLInputElement).value }, 'hex')"
					>
				</div>
			</div>
		</div>
	</div>
</template>
