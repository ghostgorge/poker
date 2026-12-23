<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { LEVELS } from '../core/engine.js'
import { baseLayout } from '../core/layout.js'
import { mk } from '../ai/bridge-bid.js'
import { CardLayer } from './cardlayer.js'
import { avatar } from './avatar.js'
import { sfx } from './sound.js'
import { calm, record, set } from './store.js'
import Dialog from './Dialog.vue'
import Panel from './Panel.vue'

const p = defineProps({ meta: Object, level: Number, options: Object })
const emit = defineEmits(['exit', 'again', 'settings'])
const felt = ref(), cardsEl = ref()
const t = ref(0) // 每次重绘 +1，模板据此读取 game 的最新状态
const toast = ref(''), leaving = ref(false), panel = ref(''), error = ref(''), shock = ref(false), leaves = ref(0), bidLv = ref(0), live = ref('')
const Cls = p.meta.cls
const g = new Cls({
  level: p.level, options: p.options, speed: set.speed * (calm() ? 1.5 : 1), sfx, onTick: queue,
  onResult: (r) => { if (!r.silent) record(p.meta.id, p.level, r.tone) },
})
let layer, L = baseLayout(800, 600), scene = { cards: [], boxes: [], seats: [] }, raf = 0, snap = true, cursor = null
let toastK = 0, toastT, boomN = 0, resultSeen = null

function queue() { if (!raf) raf = requestAnimationFrame(draw) }
function draw() {
  raf = 0
  if (!layer || g.dead || !g.seats.length) return
  try { scene = g.scene(L) } catch (e) { console.error(e); return }
  if (cursor) for (const e of scene.cards) if (e.c.id === cursor) e.hl = true
  layer.render(scene, L, { four: set.four, snap })
  snap = false
  if (g.toast && g.toast.k !== toastK) { toastK = g.toast.k; toast.value = live.value = g.toast.text; clearTimeout(toastT); toastT = setTimeout(() => (toast.value = ''), 1500 + toast.value.length * 70) }
  if ((g.boom || 0) > boomN) { boomN = g.boom; shock.value = false; nextTick(() => { shock.value = true; setTimeout(() => (shock.value = false), 650) }) }
  if (g.result !== resultSeen) { resultSeen = g.result; if (resultSeen) { toast.value = ''; live.value = `${resultSeen.title}。${resultSeen.sub || ''}`; if (resultSeen.tone === 'win' && !resultSeen.inline && !calm()) { leaves.value++; setTimeout(() => leaves.value--, 4200) } } }
  if (!g.ui?.bidding) bidLv.value = 0
  t.value++
}
const v = computed(() => { void t.value; return { ui: g.ui, seats: g.seats, sc: scene, hud: g.hud, res: g.result, auto: g.auto, think: g.thinking, me: g.seats[0] || {} } })
const lab = (b) => (typeof b.label === 'function' ? b.label(g.selected(), g.ui?.value) : b.label)
const can = (b) => (b.act ? true : g.canPress(b))
const barStyle = computed(() => ({ bottom: `${Math.max(6, L.H - (v.value.sc.barY ?? L.H - 60) - 22)}px` }))
const boxes = computed(() => v.value.sc.boxes || [])
const seats = computed(() => (v.value.sc.seats || []).map((s, i) => ({ ...s, i, s: v.value.seats[i], edge: s.x < 110 ? 'el' : s.x > L.W - 110 ? 'er' : '' })).filter((x) => x.i && x.s))
const bets = computed(() => {
  const { sc, seats: S } = v.value
  if (!sc.chips) return []
  const mine = new Set((S[0]?.hand || []).map((c) => c.id)), cw = sc.cw || L.cw
  let x0 = L.W / 2, y0 = L.H - 60
  for (const e of sc.cards) if (mine.has(e.c.id)) { x0 = Math.max(x0, e.x + cw + 42); y0 = e.y + 22 }
  return (sc.seats || []).map((s, i) => ({ i, x: i ? s.px : Math.min(x0, L.W - 38), y: i ? s.py : y0, n: S[i]?.bet })).filter((x) => x.n > 0 && x.x !== undefined)
})
const bid = computed(() => { const b = v.value.ui?.bidding; if (!b) return null; const min = b.min, lo = Math.ceil(min / 5); return { ...b, lo, lv: Math.max(lo, bidLv.value || lo), strains: ['♣', '♦', '♥', '♠', 'NT'] } })
const callVal = (l, s) => mk(l, s)
const say = (value) => { sfx('tick'); g.ui?.resolve({ id: 'call', value }) }
const slide = (n) => { const u = g.ui; if (!u?.slider) return; u.value = Math.max(u.slider.min, Math.min(u.slider.max, n)); u.hl = null; draw() }
function press(b) { sfx('tick'); g.press(b.id) }

// —— 指针：点选、滑动多选、接龙拖放 ——
let ptr = null
const pos = (e) => { const r = felt.value.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
function down(e) {
  if (e.button || ptr || e.target.closest('button,input,label,.actions,.banner,.sheet')) return
  const [x, y] = pos(e)
  const h = layer.hit(x, y)
  ptr = { id: e.pointerId, x, y, h }
  cursor = null
  if (g.patience) {
    if (h) ptr.cs = g.grab(h.c.id)
    else ptr.box = scene.boxes.find((b) => b.tap && b.w && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)
  } else if (h && g.ui?.pick && h.hot && (g.ui.pick.max ?? 99) > 2) {
    ptr.sweep = { from: h.c.id, base: new Set(g.sel), on: !g.sel.has(h.c.id), order: scene.cards.filter((c) => c.hot).map((c) => c.c.id) }
  }
  try { felt.value.setPointerCapture(e.pointerId) } catch { /* 合成事件 */ }
}
function move(e) {
  if (!ptr || e.pointerId !== ptr.id) return
  const [x, y] = pos(e)
  if (ptr.cs && (ptr.drag || Math.hypot(x - ptr.x, y - ptr.y) > 6)) { ptr.drag = true; layer.drag(ptr.cs.map((c) => c.id), x - ptr.x, y - ptr.y); return }
  const s = ptr.sweep
  if (s) {
    const h = layer.hit(x, y, (c) => c.hot)
    if (!h || (h.c.id === s.from && !s.moved) || h.c.id === s.at) return
    s.moved = true
    s.at = h.c.id
    const [a, b] = [s.order.indexOf(s.from), s.order.indexOf(h.c.id)].sort((m, n) => m - n)
    g.sel = new Set(s.base)
    for (let i = a; i <= b; i++) { if (!s.on) g.sel.delete(s.order[i]); else if (g.sel.size < (g.ui?.pick?.max ?? 99)) g.sel.add(s.order[i]) }
    g.ui?.onSel?.(g.selected())
    sfx('tick')
    queue()
  }
}
function up(e) {
  if (!ptr || e.pointerId !== ptr.id) return
  const q = ptr
  ptr = null
  const [x, y] = pos(e)
  if (q.drag) {
    const f = scene.cards.find((c) => c.c.id === q.cs[0].id), cw = scene.cw * f.s
    layer.release(q.cs.map((c) => c.id))
    if (e.type === 'pointercancel' || !g.drop(q.cs, f.x + cw / 2 + x - q.x, f.y + cw * 0.5 + y - q.y)) sfx('pass')
    draw()
    return
  }
  if (e.type === 'pointercancel' || q.sweep?.moved) return
  if (q.box) return q.box.tap()
  if (!q.h) return
  const id = q.h.c.id
  if (g.ui?.tapMap?.[id]) return g.press(g.ui.tapMap[id])
  if (!g.tapCard(id) && g.patience) layer.nudge(id)
}

function keys(e) {
  if (e.target.closest('input,textarea,[role=dialog]') || e.metaKey || e.ctrlKey || e.altKey) return
  const k = e.key
  const hot = scene.cards.filter((c) => c.hot && !c.fade)
  if (k === 'ArrowLeft' || k === 'ArrowRight') {
    if (!hot.length) return
    const i = hot.findIndex((c) => c.c.id === cursor)
    cursor = hot[(i < 0 ? (k === 'ArrowRight' ? 0 : hot.length - 1) : i + (k === 'ArrowRight' ? 1 : -1) + hot.length) % hot.length].c.id
    draw()
  } else if (k === ' ' && cursor) { if (g.ui?.tapMap?.[cursor]) g.press(g.ui.tapMap[cursor]); else g.tapCard(cursor); draw() }
  else if (k === 'Enter' && !e.target.closest('button')) { if (g.result) g.nextRound(); else { const b = g.ui?.buttons?.find((x) => x.kind === 'primary') ; if (b) press(b) } }
  else if (k === 'h' || k === 'H') hint()
  else if (k === 'z' || k === 'Z') g.ui?.buttons?.find((x) => x.id === 'undo')?.act?.()
  else if (k === 'Escape' && panel.value) panel.value = ''
  else return
  e.preventDefault()
}
const hint = () => g.hint()
const toggleAuto = () => g.setAuto(!g.auto)
const busy = () => !g.result && (g.patience ? g.moves > 0 : g.seats.length > 0)
const leave = () => { if (busy()) leaving.value = true; else emit('exit') }
const next = () => { sfx('tick'); g.nextRound?.() }

function fit() {
  const r = felt.value.getBoundingClientRect()
  if (r.width < 10) return
  L = baseLayout(r.width, r.height)
  snap = true
  draw()
}
let ro
onMounted(() => {
  layer = new CardLayer(cardsEl.value)
  ro = new ResizeObserver(fit)
  ro.observe(felt.value)
  fit()
  addEventListener('keydown', keys)
  if (import.meta.env.DEV) { window.__g = g; Object.defineProperty(window, '__L', { get: () => L, configurable: true }) }
  g.run().catch((e) => { console.error(e); error.value = '这一局出了点问题。' })
})
onBeforeUnmount(() => { g.kill(); cancelAnimationFrame(raf); clearTimeout(toastT); ro.disconnect(); removeEventListener('keydown', keys) })
watch(() => [set.speed, set.four], () => { g.speed = set.speed * (calm() ? 1.5 : 1); draw() })
const canHint = computed(() => { const u = v.value.ui; return !!u && (g.patience || !!u.ai || p.meta.id === 'twentyfour') && !v.value.auto })
const canAuto = computed(() => !g.patience && p.meta.id !== 'twentyfour' && p.meta.fam !== 'house')
const solo = computed(() => g.patience)
</script>

<template>
  <div class="table" :class="{ docked: panel, shock }">
    <header class="top">
      <button class="ic" aria-label="回大厅" @click="leave"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button>
      <div class="ttl"><b>{{ meta.name }}</b><small>{{ LEVELS[level] }}</small></div>
      <ul class="hud">
        <li v-if="!solo && (v.me.info || v.me.badge)" class="you">你 <b>{{ v.me.info }}</b><em v-if="v.me.badge">{{ v.me.badge }}</em></li>
        <li v-for="h in v.hud" :key="h.k" :class="{ hot: h.hot }">{{ h.k }} <b>{{ h.v }}</b></li>
      </ul>
      <button v-if="!solo" class="tb" :disabled="!canHint" @click="hint">提示</button>
      <button v-if="canAuto" class="tb" :aria-pressed="v.auto" @click="toggleAuto">{{ v.auto ? '接管' : '托管' }}</button>
      <button class="tb" :aria-pressed="!!panel" @click="panel = panel ? '' : 'coach'">教练</button>
      <button class="ic" aria-label="牌桌设置" @click="emit('settings')"><svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2.2" /><circle cx="8" cy="17" r="2.2" /></svg></button>
    </header>

    <div ref="felt" class="felt" :class="{ calm: solo }" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up">
      <svg class="mark" viewBox="0 0 200 200" aria-hidden="true"><path d="M100 178C158 134 170 72 100 22 30 72 42 134 100 178z" /><path d="M100 186V60M100 150l34-30M100 150l-34-30M100 118l30-28M100 118L70 90M100 88l20-20M100 88L80 68" /></svg>

      <template v-for="b in boxes" :key="b.id">
        <div v-if="b.kind === 'slot'" class="slot" :class="{ hl: b.hl }" :style="{ left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, fontSize: `${b.w * 0.42}px` }">{{ b.text }}</div>
        <div v-else-if="b.kind === 'zone'" class="zone" :class="{ hot: b.hot }" :style="{ left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` }">{{ b.text }}</div>
      </template>

      <div ref="cardsEl" class="cards" aria-hidden="true" />

      <template v-for="b in boxes" :key="`o${b.id}`">
        <div v-if="b.kind === 'pot' || b.kind === 'tag' || b.kind === 'bet'" class="tag" :class="[b.kind, { hot: b.hot, big: b.big }]" :style="{ left: `${b.x}px`, top: `${b.y}px` }">{{ b.text }}</div>
        <ol v-else-if="b.kind === 'road'" class="road" :style="{ left: `${b.x}px`, top: `${b.y}px` }" aria-label="历史结果"><li v-for="(r, i) in b.data" :key="i" :class="r">{{ { p: '闲', b: '庄', t: '和' }[r] }}</li></ol>
        <div v-else-if="b.kind === 'auction'" class="auction" :style="{ left: `${b.x}px`, top: `${b.y}px` }"><b v-for="h in b.head" :key="h">{{ h }}</b><span v-for="(c, i) in b.data" :key="i" :class="{ red: /[♥♦]/.test(c), pass: c === '不叫' }">{{ c || '·' }}</span></div>
        <button v-else-if="b.kind === 'num'" class="num" :class="{ ghost: b.ghost, sel: b.sel }" :style="{ left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` }" :aria-label="b.text || '牌'" @click="b.tap()"><b>{{ b.text }}</b><small>{{ b.sub }}</small></button>
      </template>

      <div v-for="s in seats" :key="s.i" class="seat" :class="[s.dir, s.edge, { on: v.think === s.i, out: s.s.dim || s.s.out }]" :style="{ left: `${s.x}px`, top: `${s.y}px`, '--x': `${s.x}px`, '--rx': `${L.W - s.x}px` }">
        <i class="ring" /><span class="face" v-html="avatar(s.s.face, s.s.mood)" />
        <span class="pill">{{ s.s.name }}<b v-if="s.s.info">{{ s.s.info }}</b></span>
        <em v-if="s.s.badge" class="badge">{{ s.s.badge }}</em>
        <Transition name="pop"><span v-if="s.s.bubble" :key="s.s.bubble" class="bubble">{{ s.s.bubble }}</span></Transition>
      </div>
      <div v-for="b in bets" :key="`b${b.i}`" class="tag bet" :style="{ left: `${b.x}px`, top: `${b.y}px` }">{{ b.n }}</div>

      <Transition name="pop"><div v-if="v.me.bubble && !v.ui && !v.res" :key="v.me.bubble" class="mine" :style="barStyle">{{ v.me.bubble }}</div></Transition>

      <div v-if="v.auto && !v.res" class="actions" :style="barStyle"><p class="say">托管中，电脑正在替你出牌</p><div class="row"><button class="btn primary" @click="toggleAuto">我来打</button></div></div>
      <div v-else-if="v.ui && !v.res" class="actions" :class="{ tool: v.sc.tool }" :style="barStyle">
        <p v-if="v.ui.title" class="say">{{ v.ui.title }}</p>
        <div v-if="v.ui.slider" class="slider">
          <button v-for="m in v.ui.slider.marks || []" :key="m[0]" class="mk" @click="slide(m[1])">{{ m[0] }}</button>
          <button class="mk" aria-label="减少" @click="slide(+v.ui.value - v.ui.slider.step)">−</button>
          <input id="amount" type="range" :min="v.ui.slider.min" :max="v.ui.slider.max" :step="v.ui.slider.step" :value="v.ui.value" :aria-label="v.ui.title" @input="slide(+$event.target.value)" />
          <button class="mk" aria-label="增加" @click="slide(+v.ui.value + v.ui.slider.step)">+</button>
        </div>
        <div v-if="bid" class="bidding">
          <div class="row"><button v-for="n in 7" :key="n" class="btn sq" :class="{ on: bid.lv === n }" :disabled="n < bid.lo" @click="bidLv = n">{{ n }}</button></div>
          <div class="row"><button v-for="(s, k) in bid.strains" :key="s" class="btn call" :class="{ red: k === 1 || k === 2 }" :disabled="callVal(bid.lv, k) < bid.min" @click="say(callVal(bid.lv, k))">{{ bid.lv }}{{ s }}</button></div>
          <div class="row"><button v-if="bid.canX" class="btn" @click="say('X')">加倍</button><button v-if="bid.canXX" class="btn" @click="say('XX')">再加倍</button><button class="btn primary" @click="say(0)">不叫</button></div>
        </div>
        <div class="row"><button v-for="b in v.ui.buttons" :key="b.id" class="btn" :class="[b.kind, { off: !can(b), tip: v.ui.hl === b.id }]" :aria-disabled="!can(b)" @click="press(b)">{{ lab(b) }}</button></div>
      </div>

      <div v-if="v.res?.inline" class="banner" :class="v.res.tone" :style="barStyle"><div><b>{{ v.res.title }}</b><span>{{ v.res.sub }}</span></div><button class="btn primary" @click="next">{{ v.res.next || '下一局' }}</button></div>
      <div v-else-if="v.res" class="sheet">
        <section class="result" :class="v.res.tone" role="dialog" aria-label="本局结果">
          <h2>{{ v.res.title }}</h2><p v-if="v.res.sub">{{ v.res.sub }}</p>
          <table v-if="v.res.rows"><thead><tr><th v-for="h in v.res.head" :key="h">{{ h }}</th></tr></thead><tbody><tr v-for="(r, i) in v.res.rows" :key="i" :class="{ me: r[0] === '你' || r[0] === '我方' || r[1] === '你' }"><td v-for="(c, j) in r" :key="j">{{ c }}</td></tr></tbody></table>
          <div class="row"><button class="btn" @click="emit('exit')">回大厅</button><button class="btn" @click="emit('again')">换难度</button><button class="btn primary" @click="next">{{ v.res.next || '再来一局' }}</button></div>
        </section>
      </div>
      <div v-if="error" class="sheet"><section class="result lose" role="alert"><h2>{{ error }}</h2><p>可以回大厅重新开一局。</p><div class="row"><button class="btn primary" @click="emit('exit')">回大厅</button></div></section></div>

      <Transition name="drop"><div v-if="toast" class="toast">{{ toast }}</div></Transition>
      <div v-if="leaves" class="leaves" aria-hidden="true"><i v-for="n in 26" :key="n" :style="{ left: `${(n * 37) % 100}%`, animationDelay: `${(n * 13) % 90 / 100}s`, '--d': `${((n * 29) % 60) - 30}vw`, '--g': `${(n * 71) % 360}deg`, color: ['#e2432f', '#f2c14e', '#f6dcb8', '#5fb39b'][n % 4] }" /></div>
    </div>

    <Panel v-if="panel" v-model:tab="panel" :game="g" :meta="meta" :level="LEVELS[level]" :tick="t" @close="panel = ''" />
    <div class="sr" aria-live="polite">{{ live }}</div>

    <Dialog v-if="leaving" label="离开牌桌" @close="leaving = false">
      <div class="ask"><h2>离开这局？</h2><p>当前这局不会保存。</p><div class="row"><button class="btn" @click="leaving = false">继续玩</button><button class="btn primary" @click="emit('exit')">离开</button></div></div>
    </Dialog>
  </div>
</template>
