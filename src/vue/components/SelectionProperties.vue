<script setup lang="ts">
import {computed} from 'vue'
import {useNoteStore} from '../../store/useNoteStore'
import {toolOptionFlags} from '@core/tool-options'
import type {ArrowStyle, LineStyle, ToolType} from '../../types'
import PiIcon from './PiIcon.vue'
import ColorSelector from './controls/ColorSelector.vue'
import WidthSelector from './controls/WidthSelector.vue'

const store = useNoteStore()

const common = computed(() => store.selectionCommon)
const single = computed(() => store.selectedSingleShape)

/** 'single' (objet non-groupe), 'group' (un seul groupe), 'multi' (≥2). */
const mode = computed<'single' | 'group' | 'multi'>(() => {
  if (single.value) return 'single'
  if (store.selectedIds.length === 1) return 'group'
  return 'multi'
})

/** Flags d'options affichables pour l'objet unique. */
const flags = computed(() => single.value ? toolOptionFlags(single.value.tool) : null)
const showArrowStyle = computed(() => !!(common.value.arrowStart || common.value.arrowEnd))

/** Outil de référence pour les presets de couleur/épaisseur (défaut neutre en multi). */
const refTool = computed<ToolType>(() => single.value?.tool ?? 'select')

function setColor(c: string) { store.updateSelectionProps({color: c}) }
function setWidth(w: number) { store.updateSelectionProps({width: w}) }
function setLineStyle(v: LineStyle) { store.updateSelectionProps({lineStyle: v}) }
function setArrowStyle(v: ArrowStyle) { store.updateSelectionProps({arrowStyle: v}) }
function toggle(key: 'arrowStart' | 'arrowEnd' | 'fill' | 'sector') {
  store.updateSelectionProps({[key]: !common.value[key]})
}
function setFillOpacity(v: number) { store.updateSelectionProps({fillOpacity: v}) }
</script>

<template>
  <div class="pn-sel-props">
    <!-- Grouper / Dégrouper (groupe ou multi) -->
    <div v-if="mode === 'group'" class="ts-section">
      <button class="btn btn-sm btn-toggle" @click="store.ungroupSelection()">
        <PiIcon icon="ungroup" /> Dégrouper
      </button>
    </div>
    <div v-else-if="mode === 'multi'" class="ts-section">
      <button class="btn btn-sm btn-toggle" @click="store.groupSelection()">
        <PiIcon icon="group" /> Grouper
      </button>
    </div>

    <!-- Couleur -->
    <div class="ts-section">
      <span class="ts-label">Couleur</span>
      <ColorSelector
        :model-value="common.color"
        :tool="refTool"
        @pick="setColor"
      />
    </div>

    <!-- Épaisseur -->
    <div class="ts-section">
      <span class="ts-label">Épaisseur</span>
      <WidthSelector
        :model-value="common.width"
        :tool="refTool"
        :color="common.color"
        :show-slider="true"
        @update:model-value="(w: number) => setWidth(w)"
      />
    </div>

    <!-- Style de trait -->
    <div class="ts-section">
      <span class="ts-label">Trait</span>
      <div class="to-row">
        <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.lineStyle === 'solid' }" @click="setLineStyle('solid')">plein</button>
        <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.lineStyle === 'dashed' }" @click="setLineStyle('dashed')">tirets</button>
        <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.lineStyle === 'dotted' }" @click="setLineStyle('dotted')">points</button>
      </div>
    </div>

    <!-- Flèches (objet unique seulement) -->
    <div v-if="mode === 'single' && flags?.arrows" class="ts-section">
      <span class="ts-label">Flèche</span>
      <div class="to-row">
        <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.arrowStart }" @click="toggle('arrowStart')"><PiIcon icon="arrow-left" /> départ</button>
        <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.arrowEnd }" @click="toggle('arrowEnd')">arrivée <PiIcon icon="arrow-right" /></button>
      </div>
      <div v-if="showArrowStyle" class="to-sub">
        <span class="ts-label">Style</span>
        <div class="to-row">
          <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.arrowStyle === 'filled' }" @click="setArrowStyle('filled')">plein</button>
          <button class="btn btn-sm btn-toggle" :class="{ 'btn-active': common.arrowStyle === 'open' }" @click="setArrowStyle('open')">ouvert</button>
        </div>
      </div>
    </div>

    <!-- Secteur (objet unique seulement) -->
    <div v-if="mode === 'single' && flags?.sector" class="ts-section">
      <div class="to-switch-row">
        <button class="to-switch" :class="{ on: common.sector }" role="switch" :aria-checked="common.sector" @click="toggle('sector')" />
        <span class="ts-label">Secteur</span>
      </div>
    </div>

    <!-- Remplissage (objet unique seulement) -->
    <div v-if="mode === 'single' && flags?.fill" class="ts-section">
      <div class="to-switch-row">
        <button class="to-switch" :class="{ on: common.fill }" role="switch" :aria-checked="common.fill" @click="toggle('fill')" />
        <span class="ts-label">Remplissage</span>
      </div>
      <div v-if="common.fill" class="to-sub">
        <div class="to-opacity-row">
          <input
            type="range" min="0.05" max="1" step="0.05"
            :value="common.fillOpacity ?? 0.3"
            class="to-slider"
            @input="setFillOpacity(parseFloat(($event.target as HTMLInputElement).value))"
          >
          <span class="to-opacity-val">{{ Math.round((common.fillOpacity ?? 0.3) * 100) }}%</span>
        </div>
      </div>
    </div>
  </div>
</template>
