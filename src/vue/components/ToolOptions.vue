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
	<!-- Style de trait : choix segmenté -->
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

	<!-- Flèche : extrémités + style indenté (dépend d'une flèche active) -->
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
			class="to-sub"
		>
			<span class="ts-label">Style</span>
			<div class="to-row">
				<button class="btn btn-sm btn-toggle" :class="{ 'btn-active': opts.arrowStyle === 'filled' }" @click="setArrowStyle('filled')">plein</button>
				<button class="btn btn-sm btn-toggle" :class="{ 'btn-active': opts.arrowStyle === 'open' }" @click="setArrowStyle('open')">ouvert</button>
			</div>
		</div>
	</div>

	<!-- Lissage : interrupteur -->
	<div
		v-if="flags.bezier"
		class="ts-section"
	>
		<div class="to-switch-row">
			<button class="to-switch" :class="{ on: opts.bezier }" role="switch" :aria-checked="opts.bezier" @click="opts.bezier = !opts.bezier" />
			<span class="ts-label">Lissage</span>
		</div>
	</div>

	<!-- Secteur : interrupteur -->
	<div
		v-if="flags.sector"
		class="ts-section"
	>
		<div class="to-switch-row">
			<button class="to-switch" :class="{ on: opts.sector }" role="switch" :aria-checked="opts.sector" @click="opts.sector = !opts.sector" />
			<span class="ts-label">Secteur</span>
		</div>
	</div>

	<!-- Remplissage : interrupteur + opacité indentée (dépend du remplissage) -->
	<div
		v-if="flags.fill"
		class="ts-section"
	>
		<div class="to-switch-row">
			<button class="to-switch" :class="{ on: opts.fill }" role="switch" :aria-checked="opts.fill" @click="opts.fill = !opts.fill" />
			<span class="ts-label">Remplissage</span>
		</div>
		<div
			v-if="opts.fill"
			class="to-sub"
		>
			<div class="to-opacity-row">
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
	</div>
</template>
