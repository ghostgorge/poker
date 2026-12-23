import { Game } from '../core/engine.js'
import { cardsText, low, makeDeck } from '../core/cards.js'
import { seating, stack } from '../core/layout.js'

// 分数运算，避免浮点误差
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a))
const F = (n, d = 1) => { const g = gcd(n, d) || 1; return d < 0 ? { n: -n / g, d: -d / g } : { n: n / g, d: d / g } }
const OPS = { '+': (a, b) => F(a.n * b.d + b.n * a.d, a.d * b.d), '−': (a, b) => F(a.n * b.d - b.n * a.d, a.d * b.d), '×': (a, b) => F(a.n * b.n, a.d * b.d), '÷': (a, b) => (b.n ? F(a.n * b.d, a.d * b.n) : null) }
const show = (f) => (f.d === 1 ? `${f.n}` : `${f.n}/${f.d}`)
const wrap = (t, op, right) => (t.op && ((op === '×' || op === '÷') ? '+−'.includes(t.op) || (right && op === '÷') : op === '−' && right && '+−'.includes(t.op)) ? `(${t.t})` : t.t)
const join = (a, op, b) => `${wrap(a, op, false)} ${op} ${wrap(b, op, true)}`

export function solve24(nums, limit = 1) {
  const out = new Set()
  const go = (xs) => {
    if (out.size >= limit) return
    if (xs.length === 1) { if (xs[0].v.d === 1 && xs[0].v.n === 24) out.add(xs[0].t); return }
    for (let i = 0; i < xs.length; i++) for (let j = 0; j < xs.length; j++) {
      if (i === j) continue
      const rest = xs.filter((_, k) => k !== i && k !== j)
      for (const op in OPS) {
        if ((op === '+' || op === '×') && i > j) continue
        const v = OPS[op](xs[i].v, xs[j].v)
        if (v) go([...rest, { v, op, t: join(xs[i], op, xs[j]) }])
        if (out.size >= limit) return
      }
    }
  }
  go(nums.map((n) => ({ v: F(n), t: `${n}` })))
  return [...out]
}

export class TwentyFour extends Game {
  async main() {
    this.makeSeats(1 + +(this.opt.rivals ?? 1))
    this.total = +(this.opt.count || 10)
    for (;;) await this.match()
  }
  info() { this.hud = [{ k: '第', v: `${this.q}/${this.total} 题` }, { k: '用时', v: `${this.sec} 秒` }]; this.seats.forEach((s) => (s.info = `${s.score} 题`)) }
  async match() {
    this.seats.forEach((s) => { s.score = 0; s.won = [] })
    const max = [10, 10, 13][this.level]
    let deck = this.rng.shuffle(makeDeck({ keep: (c) => low(c) <= max }))
    this.used = []
    for (this.q = 1; this.q <= this.total; this.q++) {
      let four
      do { if (deck.length < 4) deck = this.rng.shuffle(makeDeck({ keep: (c) => low(c) <= max && !this.seats.some((s) => s.won.includes(c)) })); four = deck.splice(-4) } while (!(this.answers = solve24(four.map(low), 12)).length || (this.level === 0 && this.answers.length < 6))
      this.deck = deck
      await this.problem(four)
    }
    const best = Math.max(...this.seats.map((s) => s.score)), me = this.seats[0].score
    const solo = this.seats.length === 1
    const win = solo ? me >= this.total * 0.6 : me === best
    await this.finish({ title: solo ? `答对 ${me} / ${this.total} 题` : win ? '你算得最快' : `${this.seats.find((s) => s.score === best).name}算得更快`, tone: win ? 'win' : 'lose', sub: `共 ${this.total} 题`, head: ['玩家', '抢到'], rows: this.seats.map((s) => [s.name, `${s.score} 题`]), score: me, next: '再来一轮' })
  }
  reset() { this.toks = this.cards.map((c, i) => ({ id: `t${i}`, v: F(low(c)), t: `${low(c)}`, c })); this.pickA = null; this.op = null; this.hist = []; this.solvedText = '' }
  async problem(four) {
    this.cards = four
    this.sec = 0
    this.by = -1
    this.reset()
    this.hush()
    this.info()
    this.sfx('deal')
    this.tick()
    await this.sleep(500)
    // 题越难（解法越少）电脑想得越久
    const hard = 1 + Math.max(0, 6 - this.answers.length) * 0.16
    const base = [55, 30, 14][this.level]
    const limit = [150, 100, 60][this.level]
    const plan = this.seats.slice(1).map((s) => ({ i: s.i, t: base * hard * (0.6 + this.rng.next() * 1.1) }))
    if (this.headless) { const w = plan.length ? plan.sort((a, b) => a.t - b.t)[0].i : 0; this.by = w; this.seats[w].score++; return }
    const w = await this.hold((ok) => {
      const t = setInterval(() => {
        if (this.dead) return clearInterval(t)
        this.sec++
        this.info()
        const r = plan.find((p) => this.sec >= p.t)
        if (r || this.sec >= limit) { clearInterval(t); this.ui = null; ok(r ? r.i : -1) } else this.tick()
      }, 1000)
      this.answer = (x) => { clearInterval(t); this.ui = null; ok(x) }
      this.stage()
    })
    this.by = w
    if (w > 0) { this.seats[w].score++; this.say(w, '我算出来了！', 'happy'); this.sfx('lose') } else if (w === 0) { this.seats[0].score++; this.sfx('win') }
    if (w !== 0) this.solvedText = `${this.answers[0]} = 24`
    if (w >= 0) this.seats[w].won.push(...four)
    else this.used.push(...four)
    this.shown = true
    this.note(`第 ${this.q} 题 ${four.map(low).join(' ')}：${w === 0 ? `你算出 ${this.solvedText}` : w > 0 ? `${this.seats[w].name}抢先，${this.answers[0]}` : `没人算出，${this.answers[0]}`}`)
    this.onResult({ tone: w === 0 ? 'win' : 'lose', silent: true })
    this.info()
    await this.ask({ who: 0, title: w === 0 ? `答对了，用时 ${this.sec} 秒` : w > 0 ? `${this.seats[w].name}抢先一步：${this.answers[0]} = 24` : `参考答案：${this.answers[0]} = 24`, buttons: [{ id: 'next', label: this.q < this.total ? '下一题' : '看结果', kind: 'primary' }], ai: () => ({ id: 'next' }) })
    this.shown = false
  }
  /** 计算界面：点数字 → 点运算符 → 点数字 */
  stage() {
    const op = (o) => ({ id: `op${o}`, label: o, kind: this.op === o ? 'on' : 'op', act: () => { if (!this.pickA) return this.flash('先点一个数字'); this.op = this.op === o ? null : o; this.sfx('tick'); this.stage() } })
    this.ui = {
      who: 0, title: this.pickA ? (this.op ? `${this.pickA.t} ${this.op} ?` : '选一个运算符') : '点数字 → 点运算 → 点数字，合成 24', keep: true, resolve: () => {}, noAuto: true,
      buttons: [...Object.keys(OPS).map(op), { id: 'undo', label: '撤销', act: () => { if (this.hist.length) { this.toks = this.hist.pop(); this.pickA = this.op = null; this.sfx('pass'); this.stage() } } }, { id: 'skip', label: '看答案', act: () => this.answer(-1) }],
    }
    this.tick()
  }
  press(id) { const b = this.ui?.buttons.find((x) => x.id === id); if (b?.act) b.act(); else super.press(id) }
  tapTok(id) {
    if (!this.ui?.keep) return
    const t = this.toks.find((x) => x.id === id)
    this.sfx('tick')
    if (!this.pickA || !this.op) { this.pickA = this.pickA === t ? null : t; return this.stage() }
    if (t === this.pickA) return this.flash('要和另一个数字运算')
    const a = this.pickA, v = OPS[this.op](a.v, t.v)
    if (!v) return this.flash('除数不能是 0')
    this.hist.push(this.toks)
    const m = { id: `m${this.hist.length}`, v, op: this.op, t: join(a, this.op, t), cards: [...(a.cards || [a.c]), ...(t.cards || [t.c])], at: t.id }
    this.toks = this.toks.map((x) => (x === t ? m : x)).filter((x) => x !== a)
    this.pickA = this.toks.length > 1 ? m : null
    this.op = null
    if (this.toks.length === 1) { if (v.d === 1 && v.n === 24) { this.solvedText = `${m.t} = 24`; return this.answer(0) } this.flash(`得到 ${show(v)}，不是 24。点“撤销”再试`) }
    this.stage()
  }
  async hint() {
    if (!this.ui?.keep) return
    const a = this.answers[0]
    const inner = a.match(/\(([^()]+)\)/)?.[1] || a.split(' ').slice(0, 3).join(' ')
    this.flash(this.toks.length < 4 ? '先撤销回四张牌，再看提示' : `可以先算 ${inner}`)
  }
  async setAuto() { this.flash('24 点得自己算') }
  scene(L) {
    const cards = [], boxes = [], seat = seating(this.seats.length, L)
    const T = this.toks || [], cy = L.H * (L.portrait ? 0.42 : 0.44)
    const two = L.portrait && T.length > 2
    const s = L.portrait ? Math.min(1.5, (L.W * 0.36) / L.cw) : Math.min(1.35, (L.H * 0.34) / L.ch)
    const w = L.cw * s, h = L.ch * s, g = L.small ? 14 : 22
    const pos = (k) => two ? { x: L.W / 2 + (k % 2 ? g / 2 : -w - g / 2), y: cy + (k < 2 ? -h - g / 2 : g / 2) } : { x: L.W / 2 + (k - (T.length - 1) / 2) * (w + g) - w / 2, y: cy - h / 2 }
    T.forEach((t, k) => {
      const p = pos(k)
      for (const [j, c] of (t.cards || [t.c]).entries()) cards.push({ c, x: p.x, y: p.y, up: true, z: 20 + j, s, rot: 0, fade: !!t.cards && j < t.cards.length, sel: false, hl: this.pickA === t && !t.cards, hot: !t.cards && !!this.ui?.keep })
      boxes.push({ id: t.id, kind: 'num', x: p.x, y: p.y, w, h, text: t.cards ? show(t.v) : '', sub: t.cards ? t.t : '', ghost: !t.cards, sel: this.pickA === t, tap: () => this.tapTok(t.id) })
    })
    if (this.solvedText) boxes.push({ id: 'ans', kind: 'tag', hot: true, big: true, x: L.W / 2, y: cy + (two ? h + g : h / 2) + 26, text: this.solvedText })
    this.seats.forEach((x, i) => cards.push(...stack(x.won || [], i ? seat[i].x - L.cw * 0.25 : L.W - L.cw * 0.6 - 10, i ? seat[i].y + 40 : L.H - L.ch * 0.65, { s: 0.42, dy: 0.7, up: false })))
    cards.push(...stack((this.deck || []).slice(-10), 12, 12, { s: 0.42, dy: 0.7 }), ...stack(this.used || [], -L.cw * 2, L.H, { s: 0.4, fade: true }))
    return { cards, boxes, seats: seat, barY: L.H - (L.small ? 74 : 92), center: true }
  }
  describe() { return `24 点。四张牌：${cardsText(this.cards)}，点数 ${this.cards.map(low).join('、')}。\n${this.log.slice(-6).join('\n')}` }
}
