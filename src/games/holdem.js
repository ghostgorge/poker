import { cardsText, makeDeck } from '../core/cards.js'
import { fan, seating, stack } from '../core/layout.js'
import { bestFive, equity, nameOf, omahaScore, preflop, score } from '../ai/poker-eval.js'
import { BettingGame } from './betting.js'

export class Holdem extends BettingGame {
  holes = 2
  omaha = false
  async main() {
    this.setup(+(this.opt.players || 6))
    for (;;) await this.hand()
  }
  rank(s) { return this.omaha ? omahaScore(s.hand, this.board) : score([...s.hand, ...this.board]) }
  hudNow() { this.hud = [{ k: '盲注', v: `${this.bb / 2}/${this.bb}` }, { k: '阶段', v: this.stage }] }
  async hand() {
    const n = this.seats.length
    this.newHand()
    this.board = []
    this.raises = 0
    this.collected = 0
    this.hi = null
    this.stage = '翻牌前'
    this.hudNow()
    this.button = (this.button + 1) % n
    this.seats[this.button].badge = '庄位'
    this.all = makeDeck()
    this.deck = this.rng.shuffle(this.all.slice())
    const sb = n === 2 ? this.button : (this.button + 1) % n, bb = (sb + 1) % n
    this.post(sb, this.bb / 2)
    this.post(bb, this.bb)
    this.seats[sb].bubble = '小盲'
    this.seats[bb].bubble = '大盲'
    this.infos()
    this.tick()
    await this.sleep(300)
    for (let k = 0; k < this.holes; k++) for (let j = 0; j < n; j++) { this.seats[(sb + j) % n].hand.push(this.deck.pop()); if (!this.headless) { this.sfx('tick'); this.tick(); await this.sleep(70) } }
    this.note(`你的底牌 ${cardsText(this.seats[0].hand)}`)
    await this.sleep(350)
    let go = await this.street((bb + 1) % n, this.bb)
    for (const [name, k] of [['翻牌', 3], ['转牌', 1], ['河牌', 1]]) {
      if (!go) break
      this.stage = name
      this.raises = 0
      this.hudNow()
      this.board.push(...this.deck.splice(-k))
      this.sfx('flip')
      this.note(`${name}：${cardsText(this.board)}`)
      this.tick()
      const free = this.live().filter((s) => !s.allin).length
      if (free < 2) { for (const s of this.live()) s.up = true; this.tick() }
      await this.sleep(free < 2 ? 1300 : 700)
      if (free >= 2) go = await this.street((this.button + 1) % n)
    }
    await this.showdown()
  }
  async showdown() {
    const live = this.live()
    if (live.length === 1) return this.endHand(this.payout(() => 1), '其余玩家都弃牌了')
    this.stage = '摊牌'
    this.hudNow()
    for (const s of live) s.up = true
    const val = {}
    for (const s of live) { val[s.i] = this.rank(s); s.bubble = nameOf(val[s.i]); this.note(`${s.name}亮牌 ${cardsText(s.hand)}：${nameOf(val[s.i])}`) }
    this.sfx('flip')
    this.tick()
    await this.sleep(1400)
    const win = this.payout((i) => val[i])
    const w = live.filter((s) => this.pots[this.pots.length - 1].to.includes(s.i) || this.pots[0].to.includes(s.i))[0]
    this.hi = new Set(bestFive(w.hand, this.board, this.omaha).map((c) => c.id))
    await this.endHand(win, nameOf(val[w.i]))
  }
  unseenBy(i) { const k = new Set([...this.seats[i].hand, ...this.board].map((c) => c.id)); return this.all.filter((c) => !k.has(c.id)) }
  equityOf(i, lv, iters, budget) {
    const foes = this.live().filter((s) => s.i !== i)
    // 困难：按对手的下注强度收窄他的起手范围
    const K = this.rangeK ?? 1.1
    const opp = foes.map((s) => (lv < 2 ? 0 : K * (s.aggr >= 2 ? 0.55 : s.aggr >= 1 ? 0.48 : s.aggr > 0 ? 0.4 : 0.15)))
    return equity({ hole: this.seats[i].hand, board: this.board, opp, deck: this.unseenBy(i), omaha: this.omaha }, this.rng, iters, budget)
  }
  /** 强听牌（同花听 / 两头顺听） */
  drawing(i) {
    if (this.board.length < 3 || this.board.length > 4) return 0
    const cs = [...this.seats[i].hand, ...this.board]
    for (const s of 'SHCD') if (cs.filter((c) => c.s === s).length === 4) return 1
    const m = new Set(cs.map((c) => c.r))
    for (let r = 2; r <= 10; r++) if ([0, 1, 2, 3].every((k) => m.has(r + k))) return 0.8
    return 0
  }
  decide(i, c) {
    const s = this.seats[i]
    return this.choose(i, this.betSpec(i, c), (lv) => {
      const n = this.seats.length, late = (this.button - i + n) % n <= 1
      const it = this.headless ? this.simIt ?? 100 : this.omaha ? 220 : 500
      let e = this.equityOf(i, lv, it, 90)
      if (lv < 2) e += (this.rng.next() - 0.5) * (lv ? 0.14 : 0.3)
      if (lv > 0 && !this.board.length && !this.omaha) {
        // 翻牌前收紧入局
        const p = preflop(s.hand), bar = (lv === 2 ? 0.47 : 0.45) - (late ? 0.07 : 0) + (c.cur > this.bb ? 0.09 : 0) - (c.foes <= 2 ? 0.1 : 0)
        const heat = c.cur / this.bb
        if (p < bar) return s.human ? this.tipped(c.call ? { id: 'fold' } : { id: 'call' }, e, c) : c.call && !(c.call <= this.bb / 2 && p > bar - 0.1) ? { id: 'fold' } : { id: 'call' }
        if (p > 0.72 && heat < 12) return this.tipped(c.noRaise || c.hi <= c.cur ? { id: 'call' } : { id: 'raise', value: Math.min(c.hi, Math.max(c.lo, c.cur * 3)) }, e, c)
        if (heat <= 1 && p > 0.55 && !c.noRaise) return this.tipped({ id: 'raise', value: Math.min(c.hi, Math.max(c.lo, this.bb * 3)) }, e, c)
        if (heat > 8 && p < 0.7) return this.tipped({ id: 'fold' }, e, c)
      }
      return this.tipped(this.betPolicy(i, c, e, lv, { late, draw: this.drawing(i) }), e, c)
    })
  }
  tipped(a, e, c) {
    const odds = c.call / (this.pot + c.call || 1)
    const verb = { fold: '弃牌', call: c.call ? '跟注' : '过牌', raise: `加到 ${Math.round(a.value)}` }[a.id]
    return { ...a, tip: `胜率约 ${Math.round(e * 100)}%${c.call ? `，跟注需要 ${Math.round(odds * 100)}%` : ''}。建议${verb}` }
  }
  scene(L) {
    const cards = [], boxes = []
    const n = this.seats.length
    const seat = seating(n, L, { max: 1240 })
    const cx = L.W / 2, cy = L.portrait ? Math.min(L.H * 0.58, L.H - 262 - L.ch / 2) : L.H * 0.4
    const w = L.cw
    const me = this.seats[0]
    const bs = L.portrait ? 0.98 : 0.88, gap = Math.min(w * bs * 1.08, (L.W - 24 - w) / 4)
    this.board.forEach((c, k) => cards.push({ c, x: cx + (k - 2) * gap - (w * bs) / 2, y: cy - (L.ch * bs) / 2, up: true, z: 40 + k, s: bs, rot: 0, hl: this.hi?.has(c.id), dim: this.hi && !this.hi.has(c.id) }))
    const hy = L.H - L.ch - (L.small ? 12 : 20)
    this.seats.forEach((s, i) => {
      if (i === 0) {
        const f = fan(L, s.hand, { y: hy, z: 200, step: s.hand.length > 2 ? 0.72 : 1.08, dim: s.folded })
        for (const e of f) if (this.hi) { e.hl = this.hi.has(e.c.id); e.dim = !e.hl }
        cards.push(...f)
        return
      }
      const p = seat[i]
      const sc = s.up ? (L.small ? 0.62 : 0.66) : L.small ? 0.42 : 0.48
      const f = fan(L, s.hand, { cx: Math.max(s.up ? w * sc * 0.9 : 0, Math.min(L.W - (s.up ? w * sc * 0.9 : 0), p.x)), y: p.y + (L.small ? 24 : 32), up: s.up, s: sc, z: s.up ? 120 : 20, step: 0.55, minStep: 8, maxW: w * 1.6, dim: s.folded })
      for (const e of f) { e.fade = s.folded; if (this.hi && s.up) { e.hl = this.hi.has(e.c.id); e.dim = !e.hl } }
      cards.push(...f)
    })
    cards.push(...stack((this.deck || []).slice(0, 6), cx - w / 2, -L.ch * 1.3, { s: 0.6, fade: true }))
    if (this.collected || this.pot) boxes.push({ id: 'pot', kind: 'pot', x: cx, y: L.H < 420 ? cy + L.ch / 2 + 12 : cy - L.ch / 2 - (L.small ? 24 : 30), text: `底池 ${this.pot || 0}` })
    if (me.hand.length && this.board.length >= 3 && !me.folded && !this.hi) boxes.push({ id: 'rank', kind: 'tag', x: Math.max(44, cards.find((e) => e.c === me.hand[0]).x - 48), y: hy + 22, text: nameOf(this.rank(me)) })
    return { cards, boxes, seats: seat, barY: hy - (L.small ? 44 : 52), chips: true }
  }
  describe() {
    const me = this.seats[0]
    return [`${this.omaha ? '奥马哈（必须用 2 张底牌 + 3 张公共牌）' : '无限注德州扑克'}，盲注 ${this.bb / 2}/${this.bb}，阶段：${this.stage}`, `你的底牌：${cardsText(me.hand)}，剩余筹码 ${me.chips}${me.folded ? '（已弃牌）' : ''}`, `公共牌：${cardsText(this.board) || '未发'}`, `底池：${this.pot}`, `你的位置：${me.badge || `庄位后第 ${(0 - this.button + this.seats.length) % this.seats.length} 位`}`, '其他人：' + this.seats.slice(1).map((s) => `${s.name}${s.badge ? '（庄位）' : ''} ${s.folded ? '已弃牌' : `筹码 ${s.chips}，本轮下注 ${s.bet}`}${s.up ? ` 亮牌 ${cardsText(s.hand)}` : ''}`).join('；'), '行动记录：', ...this.log.slice(-24)].join('\n')
  }
}
export class Omaha extends Holdem {
  holes = 4
  omaha = true
}
