<script setup>
import { computed, ref } from 'vue'
import { FAMILIES, GAMES, gameOf } from '../games/index.js'
import { LEVELS } from '../core/engine.js'
import MiniFan from './MiniFan.vue'
import { last, played } from './store.js'
const emit = defineEmits(['open', 'settings'])
const FILTER = [
  ['all', '全部', () => true], ['one', '一个人安静玩', (g) => g.fam === 'patience' || g.fam === 'house' || g.id === 'twentyfour'], ['two', '一对一', (g) => /^(2|1–)/.test(g.n)],
  ['team', '有搭档', (g) => g.n.includes('搭档') || g.id === 'scopa'], ['quick', '五分钟内', (g) => g.min <= 5],
]
const f = ref('all')
const groups = computed(() => { const ok = FILTER.find((x) => x[0] === f.value)[2]; return FAMILIES.map((x) => ({ ...x, games: GAMES.filter((g) => g.fam === x.id && ok(g)) })).filter((x) => x.games.length) })
const recent = computed(() => last.id && gameOf(last.id))
const luck = () => emit('open', GAMES[Math.floor(Math.random() * GAMES.length)].id)
const rec = (id) => { const [n, w] = played(id); return n ? `${n} 局 ${w} 胜` : '' }
</script>

<template>
  <div class="lobby">
    <header class="hero">
      <div class="heroText">
        <h1>叶子戏</h1>
        <p>一副牌，二十六种玩法。电脑对手有三档难度，从不偷看你的牌。</p>
        <div class="heroBtns">
          <button v-if="recent" class="btn primary" @click="emit('open', recent.id)">继续{{ recent.name }}（{{ LEVELS[last.level ?? 1] }}）</button>
          <button v-else class="btn primary" @click="emit('open', 'doudizhu')">来一局斗地主</button>
          <button class="btn" @click="luck">随便挑一种</button>
          <button class="btn ghost" @click="emit('settings')">牌桌设置</button>
          <claude-share class="share" />
        </div>
      </div>
      <MiniFan class="heroFan" cards="J17 S13 H12 C11 D14 J16" :spread="12" />
    </header>
    <nav class="filters" aria-label="筛选玩法">
      <button v-for="x in FILTER" :key="x[0]" :aria-pressed="f === x[0]" @click="f = x[0]">{{ x[1] }}</button>
    </nav>
    <main class="wall">
      <template v-for="g in groups" :key="g.id">
        <div class="cell fam" :style="{ '--h': g.hue }"><h2>{{ g.name }}</h2><p>{{ g.tip }}</p></div>
        <button v-for="x in g.games" :key="x.id" class="cell game" :style="{ '--h': g.hue }" @click="emit('open', x.id)">
          <strong>{{ x.name }}</strong><span class="bl">{{ x.blurb }}</span><span class="meta">{{ x.n }}<br />{{ rec(x.id) || `约 ${x.min} 分钟` }}</span>
          <MiniFan :cards="x.cover" />
        </button>
      </template>
    </main>
  </div>
</template>
