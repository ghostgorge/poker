import { Game } from '../core/engine.js'
import { bySuit, cardText, cardsText, makeDeck, without, SUIT_NAME } from '../core/cards.js'
import { fan, stack, seating } from '../core/layout.js'
import { enc, legalOf, mcCard, winnerOf } from '../ai/trick-ai.js'

/** 四人吃墩类公共流程 */
export class TrickGame extends Game {
  kind = 'trump'
  trump = -1
  trick = []
  open = new Set() // 摊明的手牌（桥牌明手）
  policy = null
  points = null

  deal() {
    this.all = makeDeck()
    this.rng.shuffle(this.all)
    this.trick = []
    this.log = []
    this.gone = new Array(52).fill(0)
    this.voids = [0, 1, 2, 3].map(() => [false, false, false, false])
    this.broken = false
    this.firstTrick = true
    this.open = new Set()
    this.reveal = false
    this.known = {}
    for (const s of this.seats) { s.hand = this.all.slice(s.i * 13, s.i * 13 + 13).sort(bySuit); s.won = []; s.tricks = 0; s.pts = 0; s.badge = '' }
    this.hush()
    this.sfx('deal')
  }
  state(i) {
    return { kind: this.kind, H: { [i]: this.seats[i].hand.map(enc) }, trick: this.trick.map((t) => ({ p: t.i, x: enc(t.c) })), trump: this.trump, broken: this.broken, first: this.firstTrick, gone: this.gone, nil: this.nil, drawer: this.drawer }
  }
  legal(i) {
    const ok = new Set(legalOf(this.state(i), i))
    return this.seats[i].hand.filter((c) => ok.has(enc(c)))
  }
  pickCard(i, lv) {
    const st = this.state(i)
    const L = legalOf(st, i)
    let x
    if (lv === 0 && this.rng.chance(0.45)) x = this.rng.pick(L)
    else if (lv < 2) x = this.policy(st, i)
    else {
      const seen = new Set([...this.seats[i].hand.map(enc)])
      const known = {}
      for (const k in this.known) if (+k !== i) known[k] = this.known[k].map(enc).filter((x) => !this.gone[x])
      for (const k of this.open) if (k !== i) known[k] = this.seats[k].hand.map(enc)
      if (this.sees) for (const k of this.sees(i)) known[k] = this.seats[k].hand.map(enc)
      const unseen = []
      for (let y = 0; y < 52; y++) if (!this.gone[y] && !seen.has(y)) unseen.push(y)
      x = mcCard({ ...st, me: i, unseen, known, left: this.seats.map((s) => s.hand.length), voids: this.voids, policy: this.policy, points: this.points, payoff: this.payoff(i) }, this.rng, this.headless ? this.simBudget ?? 12 : 170)
    }
    return this.seats[i].hand.find((c) => enc(c) === x)
  }
  controller(i) { return i }
  async playTrick(leader) {
    for (let k = 0; k < 4; k++) {
      const i = (leader + k) % 4
      const L = this.legal(i)
      const who = this.controller(i)
      this.turn = i
      const act = await this.choose(who, {
        title: i !== who ? `替${this.seats[i].name}（明手）出牌` : k === 0 ? '轮到你领出' : '轮到你出牌',
        pick: { ids: new Set(L.map((c) => c.id)), max: 1, cards: this.seats[i].hand }, quick: 'play', delay: 560,
        buttons: [{ id: 'play', label: '出牌', kind: 'primary', why: () => '先选一张亮起的牌' }],
      }, (lv) => ({ id: 'play', cards: [this.pickCard(i, lv)] }))
      const c = act.cards[0]
      const s = this.seats[i]
      s.hand = without(s.hand, [c])
      if (this.trick.length && c.s !== this.trick[0].c.s) this.voids[i][{ C: 0, D: 1, H: 2, S: 3 }[this.trick[0].c.s]] = true
      this.trick.push({ i, c })
      this.gone[enc(c)] = 1
      this.onCard?.(i, c)
      this.note(`${s.name}出 ${cardText(c)}`)
      this.sfx('play')
      this.tick()
    }
    const w = winnerOf(this.trick.map((t) => ({ p: t.i, x: enc(t.c) })), this.trump).p
    this.win = w
    this.tick()
    await this.sleep(820)
    const s = this.seats[w]
    s.won.push(...this.trick.map((t) => t.c))
    s.tricks++
    if (this.points) for (const t of this.trick) s.pts += this.points(enc(t.c))
    this.note(`${s.name}赢下这墩（${this.trick.map((t) => cardText(t.c)).join(' ')}）`)
    this.trick = []
    this.win = -1
    this.firstTrick = false
    this.hush()
    this.onTrick?.(w)
    this.sfx('sweep')
    this.tick()
    await this.sleep(260)
    return w
  }
  scene(L) {
    const cards = []
    const seat = seating(4, L)
    const mine = this.seats[0]?.hand || []
    const top = L.H - L.ch - (L.small ? 10 : 16)
    const ids = this.ui?.pick?.ids
    const rows = L.portrait && mine.length > 9 ? 2 : 1
    const f = fan(L, mine, { y: top, rows, z: 200, hot: ids, sel: this.sel, dim: this.ui?.pick && ids ? new Set(mine.filter((c) => !ids.has(c.id)).map((c) => c.id)) : undefined, maxW: Math.min(L.W - L.pad * 2, L.cw * 9.4), step: 0.66, arc: rows === 1 && !L.small ? 7 : 0, tilt: 5 })
    if (this.turn !== 0 && this.ui) for (const e of f) e.dim = false
    cards.push(...f)
    const handTop = mine.length ? Math.min(...f.map((h) => h.y)) : top
    for (let i = 1; i < 4; i++) {
      const p = seat[i], h = this.seats[i]?.hand || []
      const y = p.y + (L.small ? 30 : 40)
      const show = this.open.has(i) || this.reveal
      if (show && p.dir === 'top') cards.push(...fan(L, h, { cx: p.x, y: y + (L.small ? 4 : 6), s: L.small ? 0.8 : 0.76, z: 60, maxW: L.W - 24, minStep: 14, step: 0.6, hot: ids, sel: this.sel, dim: this.open.has(i) && ids && this.turn === i ? new Set(h.filter((c) => !ids.has(c.id)).map((c) => c.id)) : undefined }))
      else if (show) {
        // 侧边明牌按花色分行
        const by = ['S', 'H', 'C', 'D'].map((s) => h.filter((c) => c.s === s)).filter((x) => x.length)
        by.forEach((g, k) => cards.push(...fan(L, g, { align: p.dir, x: p.dir === 'left' ? 6 : L.W - 6, y: y + k * L.ch * 0.36, s: 0.6, z: 60 + k * 14, maxW: L.W * 0.3, minStep: 9, step: 0.42, hot: ids, sel: this.sel })))
      } else cards.push(...fan(L, h, { cx: p.x, y, up: false, s: L.small ? 0.4 : 0.42, maxW: L.small ? 60 : 96, minStep: 2, z: 20 }))
    }
    // 中央一墩
    const dummyTop = [...this.open].includes(2) || (this.reveal && this.seats[2])
    const cx = L.W / 2, hi = seat[2].y + (L.small ? 84 : 110) + (dummyTop ? L.ch * 0.42 + (L.small ? 4 : 16) : 0)
    const cy = (hi + handTop - (L.small ? 40 : 52)) / 2
    const dx = L.cw * 0.82, dy = Math.min(L.ch * 0.42, (handTop - hi) * 0.24)
    const off = [[0, dy, 2], [dx, 0, 7], [0, -dy, -3], [-dx, 0, -6]]
    this.trick.forEach((t, k) => {
      const [ox, oy, r] = off[t.i]
      cards.push({ c: t.c, x: cx + ox - L.cw / 2, y: cy + oy - L.ch / 2, up: true, z: 100 + k, s: 0.96, rot: r, hl: this.win === t.i })
    })
    // 赢得的墩收到各家面前
    this.seats.forEach((s, i) => {
      const p = seat[i]
      const x = i === 0 ? L.W - 40 : p.x, y = i === 0 ? L.H + 20 : p.y - 20
      cards.push(...stack(s.won || [], x - L.cw / 2, y - L.ch / 2, { up: false, s: 0.3, fade: true }))
    })
    const extra = this.extra?.(L, seat, { handTop, cy }) || {}
    if (extra.cards) cards.push(...extra.cards)
    return { cards, boxes: extra.boxes || [], seats: seat, barY: handTop - (L.small ? 26 : 32) }
  }
  describe() {
    return [
      `你的手牌：${cardsText(this.seats[0].hand)}`,
      ...[...this.open].map((i) => `明手（${this.seats[i].name}）：${cardsText(this.seats[i].hand)}`),
      `将牌：${this.trump >= 0 ? SUIT_NAME[['C', 'D', 'H', 'S'][this.trump]] : '无'}`,
      `本墩已出：${this.trick.map((t) => `${this.seats[t.i].name} ${cardText(t.c)}`).join('，') || '（还没人出）'}`,
      ...this.seats.map((s) => `${s.name}：${s.tricks} 墩${this.points ? `，${s.pts} 分` : ''}${s.bid !== undefined ? `，叫 ${s.bid}` : ''}`),
      '最近：', ...this.log.slice(-16),
    ].join('\n')
  }
}
