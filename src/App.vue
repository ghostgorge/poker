<script setup>
import { computed, ref, watch } from 'vue'
import Lobby from './ui/Lobby.vue'
import Setup from './ui/Setup.vue'
import Table from './ui/Table.vue'
import Settings from './ui/Settings.vue'
import { gameOf } from './games/index.js'
import { CLOTH, last, set } from './ui/store.js'

const now = ref(null) // 正在玩：{ meta, level, options, key }
const setup = ref(null)
const settings = ref(false)
let key = 0
const cloth = computed(() => ({ '--c1': CLOTH[set.cloth]?.[1], '--c2': CLOTH[set.cloth]?.[2] }))
function open(id) { setup.value = gameOf(id) }
function start({ level, options }) {
  const meta = setup.value
  last.id = meta.id
  last.level = level
  ;(last.opts ||= {})[meta.id] = { ...options }
  ;(last.lv ||= {})[meta.id] = level
  now.value = { meta, level, options, key: ++key }
  setup.value = null
  scrollTo(0, 0)
}
watch(cloth, (c) => { for (const k in c) document.documentElement.style.setProperty(k, c[k]) }, { immediate: true })
</script>

<template>
  <Lobby v-if="!now" @open="open" @settings="settings = true" />
  <Table v-else :key="now.key" :meta="now.meta" :level="now.level" :options="now.options" @exit="now = null" @again="open(now.meta.id)" @settings="settings = true" />
  <Setup v-if="setup" :meta="setup" @start="start" @close="setup = null" />
  <Settings v-if="settings" @close="settings = false" />
</template>
