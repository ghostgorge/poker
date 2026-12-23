<script setup>
import { computed } from 'vue'
import { parseCards } from '../core/cards.js'
import { faceSvg } from './cardface.js'
import { set } from './store.js'
const p = defineProps({ cards: String, spread: { type: Number, default: 13 } })
const list = computed(() => { const cs = parseCards(p.cards), n = cs.length; return cs.map((c, i) => ({ svg: faceSvg(c, false, set.four), k: i - (n - 1) / 2, a: (i - (n - 1) / 2) * Math.min(p.spread, 52 / n) })) })
</script>

<template>
  <span class="minifan" aria-hidden="true"><span v-for="(c, i) in list" :key="i" class="mc" :style="{ '--a': `${c.a}deg`, '--k': c.k }" v-html="c.svg" /></span>
</template>
