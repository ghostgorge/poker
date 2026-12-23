<script setup>
import { reactive, ref } from 'vue'
import Dialog from './Dialog.vue'
import MiniFan from './MiniFan.vue'
import { defaults, FAMILIES } from '../games/index.js'
import { LEVELS } from '../core/engine.js'
import { last, stats } from './store.js'
const p = defineProps({ meta: Object })
const emit = defineEmits(['start', 'close'])
const level = ref(last.lv?.[p.meta.id] ?? 1)
const options = reactive({ ...defaults(p.meta), ...last.opts?.[p.meta.id] })
const hue = FAMILIES.find((f) => f.id === p.meta.fam).hue
const rec = (k) => { const s = stats[p.meta.id]?.[k]; return s?.[0] ? `${s[0]} 局 ${s[1]} 胜` : '还没玩过' }
</script>

<template>
  <Dialog wide :label="`${meta.name} 开局设置`" @close="emit('close')">
    <div class="setup">
      <div class="cover" :style="{ '--h': hue }"><h2>{{ meta.name }}</h2><p>{{ meta.goal }}</p><MiniFan :cards="meta.cover" :spread="15" /></div>
      <form class="cfg" @submit.prevent="emit('start', { level, options: { ...options } })">
        <fieldset class="levels">
          <legend>难度</legend>
          <label v-for="(n, k) in LEVELS" :key="k" :class="{ on: level === k }">
            <input v-model="level" type="radio" name="level" :value="k" />
            <b>{{ n }}</b><span>{{ meta.levels[k] }}</span><small>{{ rec(k) }}</small>
          </label>
        </fieldset>
        <fieldset v-for="o in meta.opts || []" :key="o.id" class="seg">
          <legend>{{ o.name }}</legend>
          <label v-for="v in o.vals" :key="v[0]" :class="{ on: options[o.id] === v[0] }"><input v-model="options[o.id]" type="radio" :name="o.id" :value="v[0]" />{{ v[1] }}</label>
        </fieldset>
        <button class="btn primary big" type="submit">开始</button>
      </form>
      <div class="rules"><h3>怎么玩</h3><ul><li v-for="r in meta.rules" :key="r">{{ r }}</li></ul></div>
    </div>
  </Dialog>
</template>
