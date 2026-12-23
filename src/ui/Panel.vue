<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { askCoach, promptFor, ready } from '../core/coach.js'
import { cardsText } from '../core/cards.js'
const p = defineProps({ game: Object, meta: Object, level: String, tick: Number, tab: String })
const emit = defineEmits(['update:tab', 'close'])
const kind = ref(null), q = ref(''), busy = ref(false), box = ref()
const chat = reactive([])
let ctl
const TABS = [['coach', '教练'], ['log', '记录'], ['rules', '规则']]
const log = computed(() => { void p.tick; return p.game.log.slice(-80) })
const chips = computed(() => { void p.tick; return p.game.result ? ['复盘这一局', '我哪里能打得更好？'] : p.game.ui && (p.game.ui.ai || p.game.patience) ? ['这一步怎么走？', '分析一下局面', '这个玩法的窍门'] : ['分析一下局面', '这个玩法的窍门'] })
onMounted(async () => { kind.value = await ready() })
onBeforeUnmount(() => ctl?.abort())
const down = () => nextTick(() => box.value?.scrollTo({ top: 1e6 }))
watch(() => [p.tab, log.value.length], () => { if (p.tab === 'log') down() }, { immediate: true })

async function engine() {
  const g = p.game, ui = g.ui
  try {
    if (g.patience) { const h = await g.findHint(); return h?.tip || '' }
    if (!ui?.ai) return ''
    const a = await ui.ai(2)
    const b = ui.buttons?.find((x) => x.id === a.id)
    const lab = b ? (typeof b.label === 'function' ? b.label(a.cards || [], a.value) : b.label) : a.id
    return [lab, a.cards?.length ? `牌：${cardsText(a.cards)}` : '', a.tip || ''].filter(Boolean).join('；')
  } catch { return '' }
}
async function ask(text) {
  text = text.trim()
  if (!text || busy.value) return
  q.value = ''
  busy.value = true
  const past = chat.filter((m) => m.text && !m.err).map((m) => ({ ...m }))
  chat.push({ me: true, text })
  const m = reactive({ me: false, text: '' })
  chat.push(m)
  down()
  ctl = new AbortController()
  const g = p.game, r = g.result
  try {
    const u = g.ui, now = u && !r && u.title ? `\n现在轮到玩家：${u.title}${u.buttons?.length ? `（可选：${u.buttons.map((b) => (typeof b.label === 'function' ? b.label([], u.value) : b.label)).join('、')}）` : ''}` : ''
    const state = { text: `${g.describe()}${now}${r ? `\n本局已结束：${r.title}。${r.sub || ''}` : ''}`.slice(-6000), engine: r ? '' : await engine() }
    const out = await askCoach(promptFor(p.meta, state, p.level, text, past), { signal: ctl.signal, onText: (s) => { m.text = s; down() } })
    m.text = out.replace(/\*\*/g, '').trim()
  } catch (e) {
    if (ctl.signal.aborted) m.text ||= '已停止。'
    else { m.err = true; m.text = e?.message?.length < 60 && /[\u4e00-\u9fff]/.test(e.message) ? e.message : '教练暂时联系不上，稍后再试。' }
  } finally { busy.value = false; down() }
}
</script>

<template>
  <aside class="panel" aria-label="牌桌侧栏">
    <nav><button v-for="x in TABS" :key="x[0]" :aria-pressed="tab === x[0]" @click="emit('update:tab', x[0])">{{ x[1] }}</button><button class="ic" aria-label="收起" @click="emit('close')"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button></nav>
    <div ref="box" class="pbody">
      <template v-if="tab === 'coach'">
        <p v-if="kind === ''" class="dim">这里没有连上大模型，教练不能聊天。牌桌上的“提示”由本地引擎给出，照常可用。自己部署时设置 DEEPSEEK_API_KEY 就能打开教练。</p>
        <template v-else>
          <p v-if="!chat.length" class="dim">教练能看到你看得到的牌，看不到对手的暗牌。问一步怎么走，或让他复盘。</p>
          <div v-for="(m, i) in chat" :key="i" class="msg" :class="{ me: m.me, err: m.err }">{{ m.text || '想一想…' }}</div>
        </template>
      </template>
      <ol v-else-if="tab === 'log'" class="log"><li v-for="(x, i) in log" :key="i">{{ x }}</li><li v-if="!log.length" class="dim">还没有记录。</li></ol>
      <div v-else class="ruleText"><p><b>{{ meta.goal }}</b></p><ul><li v-for="r in meta.rules" :key="r">{{ r }}</li></ul></div>
    </div>
    <div v-if="tab === 'coach' && kind" class="askbar">
      <div class="quick"><button v-for="c in chips" :key="c" type="button" :disabled="busy" @click="ask(c)">{{ c }}</button></div>
      <div class="line"><input id="coach-q" v-model="q" maxlength="200" placeholder="问教练" aria-label="问教练" autocomplete="off" @keydown.enter="$event.isComposing || ask(q)" /><button v-if="busy" type="button" class="btn" @click="ctl.abort()">停</button><button v-else type="button" class="btn primary" :disabled="!q.trim()" @click="ask(q)">问</button></div>
    </div>
  </aside>
</template>
