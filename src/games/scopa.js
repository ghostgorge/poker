import { Game } from '../core/engine.js'
import { cardText, cardsText, combinations, low, makeDeck, without } from '../core/cards.js'
import { fan, seating, stack } from '../core/layout.js'

export const sv = (c) => (c.r >= 11 && c.r <= 13 ? c.r - 3 : low(c)) // J Q K = 8 9 10
const PRI = { 7: 21, 6: 18, 1: 16, 5: 15, 4: 14, 3: 13, 2: 12, 8: 10, 9: 10, 10: 10 }
export function captures(card, table) {
  const v = sv(card)
  const same = table.filter((c) => sv(c) === v)
  if (same.length) return same.map((c) => [c])
  const out = []
  const small = table.filter((c) => sv(c) < v)
  for (let k = 2; k <= small.length; k++) for (const cs of combinations(small, k)) if (cs.reduce((a, c) => a + sv(c), 0) === v) out.push(cs)
  return out
}
const primiera = (cs) => { let s = 0; for (const u of 'SHCD') { const b = Math.max(0, ...cs.filter((c) => c.s === u).map((c) => PRI[sv(c)])); s += b } return s }

/** 捕获类公共布局 */
export class FishingGame extends Game {
  table = []
  sceneBase(L, extra = {}) {
    const cards = [], boxes = []
    const n = this.seats.length, seat = seating(n, L)
    const hy = L.H - L.ch - (L.small ? 12 : 20)
    const ids = this.ui?.pick?.ids
    cards.push(...fan(L, this.seats[0].hand, { y: hy, z: 200, step: 1.06, hot: ids, sel: this.sel }))
    for (let i = 1; i < n; i++) cards.push(...fan(L, this.seats[i].hand, { cx: seat[i].x, y: seat[i].y + (L.small ? 28 : 40), up: false, s: 0.5, step: 0.5, minStep: 6, z: 20 }))
    const items = extra.items || this.table.map((c) => ({ id: c.id, cards: [c] }))
    const per = Math.max(3, Math.min(items.length <= 4 ? 4 : L.portrait ? 5 : 7, Math.floor((L.W - 20) / (L.cw * 0.9))))
    const sc = items.length > per * 2 ? 0.78 : items.length > per ? 0.9 : 1
    const gx = L.cw * sc + (L.small ? 8 : 14), gy = L.ch * sc + (L.small ? 10 : 14)
    const rows = Math.max(1, Math.ceil(items.length / per))
    const cy = L.H * (L.portrait ? 0.4 : 0.4)
    items.forEach((it, k) => {
      const r = Math.floor(k / per), inRow = Math.min(per, items.length - r * per)
      const x = L.W / 2 + ((k % per) - (inRow - 1) / 2) * gx - (L.cw * sc) / 2
      const y = cy + (r - (rows - 1) / 2) * gy - (L.ch * sc) / 2
      it.cards.forEach((c, j) => cards.push({ c, x: x + j * 9 * sc, y: y - j * 12 * sc, up: true, z: 40 + k * 6 + j, s: sc, rot: 0, hot: !!ids?.has(c.id), sel: this.sel.has(c.id), hl: !!this.mark?.has(c.id) }))
      if (it.val) boxes.push({ id: `v${it.id}`, kind: 'tag', hot: it.owner === 0, x: x + (L.cw * sc) / 2 + 6, y: y + L.ch * sc + 2, text: `叠 ${it.val}${it.owner === 0 ? '（你）' : ''}` })
    })
    this.seats.forEach((s, i) => { cards.push(...stack(s.won || [], i ? seat[i].x - L.cw * 0.2 + (L.small ? 34 : 66) : L.W - L.cw * 0.5 - 12, i ? seat[i].y - (L.small ? 20 : 22) : L.H - L.ch * 0.6, { s: 0.36, dy: 0.7, z: 5 })) })
    cards.push(...stack(this.deck || [], 12, L.portrait ? L.H * 0.62 : L.H * 0.4, { s: 0.5, dy: 0.5 }))
    if (this.flying) cards.push({ c: this.flying.c, x: L.W / 2 - L.cw / 2, y: cy + (rows * gy) / 2, up: true, z: 190, s: 1, rot: 0, hl: true })
    return { cards, boxes, seats: seat, barY: hy - (L.small ? 40 : 46) }
  }
}

export class Scopa extends FishingGame {
  async main() {
    this.makeSeats(+(this.opt.players || 2))
    this.target = +(this.opt.target || 11)
    this.tot = [0, 0]
    let first = this.rng.int(this.seats.length)
    for (;;) { await this.round(first); first = (first + 1) % this.seats.length }
  }
  team = (i) => i % 2
  info() {
    this.hud = [{ k: '牌库', v: this.deck.length }, { k: '比分', v: `${this.tot[0]} : ${this.tot[1]}` }, { k: '终点', v: this.target }]
    this.seats.forEach((s) => (s.info = `吃 ${s.won.length} 张${s.scopa ? ` · 扫 ${s.scopa}` : ''}`))
  }
  async round(first) {
    const n = this.seats.length
    this.log = []
    this.all = makeDeck({ keep: (c) => c.r <= 7 || c.r >= 11 })
    this.deck = this.rng.shuffle(this.all.slice())
    this.table = this.deck.splice(-4)
    for (const s of this.seats) { s.hand = []; s.won = []; s.scopa = 0; s.bubble = '' }
    let last = -1
    while (this.deck.length) {
      for (const s of this.seats) s.hand = this.deck.splice(-3)
      this.sfx('deal')
      this.info()
      this.tick()
      await this.sleep(700)
      for (let t = 0; t < 3 * n; t++) {
        const i = (first + t) % n
        const isLast = !this.deck.length && t === 3 * n - 1
        if (await this.turn(i, isLast)) last = i
      }
    }
    if (this.table.length && last >= 0) { this.seats[last].won.push(...this.table); this.note(`剩余 ${cardsText(this.table)} 归 ${this.seats[last].name}`); this.table = []; this.info(); this.tick(); await this.sleep(700) }
    await this.tally()
  }
  async turn(i, isLast) {
    const s = this.seats[i]
    const spec = {
      title: '选一张手牌：能吃就必须吃', pick: { ids: new Set(s.hand.map((c) => c.id)), max: 1, cards: s.hand }, quick: 'play', delay: 750,
      buttons: [{ id: 'play', kind: 'primary', label: (cs) => { if (!cs.length) return '出牌'; const o = captures(cs[0], this.table); return o.length ? (o.length > 1 ? `吃牌（${o.length} 种吃法）` : `吃 ${cardsText(o[0])}`) : '放到桌上' } }],
      onSel: (cs) => { this.mark = cs.length ? new Set(captures(cs[0], this.table).flat().map((c) => c.id)) : null },
    }
    const a = await this.choose(i, spec, (lv) => { const m = this.think(i, lv, isLast); return { id: 'play', cards: [m.card], take: m.take, tip: m.take ? `建议用 ${cardText(m.card)} 吃 ${cardsText(m.take)}` : `建议放下 ${cardText(m.card)}` } })
    const c = a.cards[0]
    this.mark = null
    const opts = captures(c, this.table)
    let take = a.take && opts.find((o) => o.length === a.take.length && o.every((x) => a.take.includes(x)))
    if (!take && opts.length) {
      take = opts[0]
      if (opts.length > 1 && s.human && !this.headless && !this.auto) {
        const b = await this.ask({ who: i, title: `${cardText(c)} 有几种吃法`, buttons: opts.slice(0, 6).map((o, k) => ({ id: `${k}`, label: cardsText(o), kind: k ? '' : 'primary', needs: false })), ai: () => ({ id: '0' }) })
        take = opts[+b.id]
      }
    }
    s.hand = without(s.hand, [c])
    this.flying = take ? { c } : null
    if (!take) { this.table.push(c); this.note(`${s.name}放下 ${cardText(c)}`); this.sfx('play'); this.tick(); await this.sleep(350); return false }
    this.mark = new Set(take.map((x) => x.id))
    this.sfx('play')
    this.tick()
    await this.sleep(750)
    this.table = without(this.table, take)
    s.won.push(c, ...take)
    this.flying = null
    this.mark = null
    this.note(`${s.name}用 ${cardText(c)} 吃 ${cardsText(take)}`)
    if (!this.table.length && !isLast) { s.scopa++; s.bubble = 'Scopa！扫光'; this.sfx('bomb'); this.boom = (this.boom || 0) + 1 } else this.sfx('sweep')
    this.info()
    this.tick()
    await this.sleep(500)
    s.bubble = ''
    return true
  }
  think(i, lv, isLast) {
    const s = this.seats[i], moves = []
    for (const c of s.hand) { const o = captures(c, this.table); if (o.length) for (const t of o) moves.push({ card: c, take: t }); else moves.push({ card: c, take: null }) }
    if (lv === 0 && this.rng.chance(0.55)) return this.rng.pick(moves)
    const seen = new Set([...s.hand, ...this.table, ...this.seats.flatMap((x) => x.won)])
    const unseen = this.all.filter((c) => !seen.has(c))
    const worth = (cs) => cs.reduce((a, c) => a + 0.25 + (c.s === 'D' ? 0.35 : 0) + (c.s === 'D' && c.r === 7 ? 3 : 0) + (sv(c) === 7 ? 0.9 : sv(c) === 6 ? 0.45 : sv(c) === 1 ? 0.25 : 0), 0)
    const cnt = {}
    for (const c of unseen) cnt[sv(c)] = (cnt[sv(c)] || 0) + 1
    const hasP = (v) => 1 - (1 - (cnt[v] || 0) / Math.max(1, unseen.length)) ** 3
    for (const m of moves) {
      const after = m.take ? without(this.table, m.take) : [...this.table, m.card]
      m.v = m.take ? worth([m.card, ...m.take]) : -worth([m.card]) * 0.6
      if (m.take && !after.length && !isLast) m.v += 3
      // 留给下家的机会
      const sum = after.reduce((a, c) => a + sv(c), 0)
      if (after.length && sum <= 10 && lv >= 1) m.v -= 3 * (lv === 2 ? hasP(sum) : 0.35)
      if (lv === 2) {
        let risk = 0
        for (let v = 1; v <= 10; v++) { const o = captures({ s: 'X', r: v === 1 ? 14 : v >= 8 ? v + 3 : v }, after); if (o.length) risk = Math.max(risk, hasP(v) * Math.max(...o.map(worth))) }
        m.v -= risk * 0.75
      }
    }
    return moves.sort((a, b) => b.v - a.v)[0]
  }
  async tally() {
    const T = [0, 1].map((t) => this.seats.filter((s) => s.i % 2 === t).flatMap((s) => s.won))
    const sw = [0, 1].map((t) => this.seats.filter((s) => s.i % 2 === t).reduce((a, s) => a + s.scopa, 0))
    const cmp = (f) => { const a = f(T[0]), b = f(T[1]); return a > b ? [1, 0, a, b] : b > a ? [0, 1, a, b] : [0, 0, a, b] }
    const rows = [['吃牌最多', ...cmp((x) => x.length)], ['方块最多', ...cmp((x) => x.filter((c) => c.s === 'D').length)], ['方块 7', ...cmp((x) => +x.some((c) => c.s === 'D' && c.r === 7))], ['最佳组合', ...cmp(primiera)]]
    const d = [0, 1].map((k) => rows.reduce((a, r) => a + r[1 + k], 0) + sw[k])
    this.tot = [this.tot[0] + d[0], this.tot[1] + d[1]]
    this.info()
    const over = Math.max(...this.tot) >= this.target && this.tot[0] !== this.tot[1]
    const win = over ? this.tot[0] > this.tot[1] : d[0] > d[1]
    const who = this.seats.length === 4 ? ['我方', '对方'] : ['你', this.seats[1].name]
    await this.finish({
      title: over ? (win ? `率先到 ${this.target} 分，你赢了` : `${who[1]}先到 ${this.target} 分`) : d[0] === d[1] ? '这局打平' : `${win ? who[0] : who[1]}这局占优`, tone: d[0] === d[1] && !over ? 'draw' : win ? 'win' : 'lose', score: d[0] - d[1],
      sub: `总分 ${this.tot[0]} : ${this.tot[1]}`, head: ['项目', ...who], rows: [...rows.map((r) => [r[0], `${r[3]}${r[1] ? ' ✓' : ''}`, `${r[4]}${r[2] ? ' ✓' : ''}`]), ['扫光', `+${sw[0]}`, `+${sw[1]}`], ['本局', d[0], d[1]]], next: over ? '再来一场' : '下一局',
    })
    if (over) this.tot = [0, 0]
  }
  scene(L) { return this.sceneBase(L) }
  describe() { return ['斯科帕（J=8 Q=9 K=10）', `你的手牌 ${cardsText(this.seats[0].hand)}`, `桌面 ${cardsText(this.table) || '空'}`, `比分 ${this.tot.join(':')}，牌库剩 ${this.deck.length}`, ...this.log.slice(-14)].join('\n') }
}
