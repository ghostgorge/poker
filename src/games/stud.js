import { cardsText, makeDeck } from '../core/cards.js'
import { fan, seating, stack } from '../core/layout.js'
import { bestFive, equity, nameOf, score } from '../ai/poker-eval.js'
import { BettingGame } from './betting.js'

/** 五张梭哈：一暗四明，牌面最大者先说话 */
export class Stud extends BettingGame {
  async main() {
    this.setup(+(this.opt.players || 5))
    for (;;) await this.hand()
  }
  hudNow() { this.hud = [{ k: '底注', v: 10 }, { k: '轮次', v: `第 ${Math.max(0, this.street_)} 张` }] }
  ups(s) { return s.hand.slice(1) }
  async hand() {
    const n = this.seats.length
    this.newHand()
    this.collected = 0
    this.hi = null
    this.street_ = 1
    this.button = (this.button + 1) % n
    this.all = makeDeck()
    this.deck = this.rng.shuffle(this.all.slice())
    for (const s of this.seats) this.post(s.i, 10)
    for (const s of this.seats) s.bet = 0
    this.collected = this.pot
    this.infos()
    this.hudNow()
    this.tick()
    await this.sleep(350)
    const dealRound = async () => { for (let k = 1; k <= n; k++) { const s = this.seats[(this.button + k) % n]; if (!s.folded) { s.hand.push(this.deck.pop()); this.sfx('tick'); this.tick(); await this.sleep(90) } } }
    await dealRound()
    let go = true
    for (let k = 2; k <= 5 && go; k++) {
      this.street_ = k
      this.raises = 0
      this.hudNow()
      await dealRound()
      this.note(`第 ${k} 张后牌面：${this.live().map((s) => `${s.name} ${cardsText(this.ups(s))}`).join('；')}`)
      await this.sleep(400)
      if (this.live().filter((s) => !s.allin).length < 2) continue
      const top = this.live().reduce((a, b) => (this.faceVal(b) > this.faceVal(a) ? b : a))
      top.bubble = '牌面最大，先说话'
      this.tick()
      await this.sleep(400)
      go = await this.street(top.i)
    }
    const live = this.live()
    if (live.length === 1) return this.endHand(this.payout(() => 1), '其余玩家都弃牌了')
    const val = {}
    for (const s of live) { s.up = true; val[s.i] = score(s.hand); s.bubble = nameOf(val[s.i]); this.note(`${s.name}亮牌 ${cardsText(s.hand)}：${nameOf(val[s.i])}`) }
    this.sfx('flip')
    this.tick()
    await this.sleep(1400)
    const win = this.payout((i) => val[i])
    const w = this.seats[this.pots[0].to[0]]
    this.hi = new Set(bestFive(w.hand, []).map((c) => c.id))
    await this.endHand(win, nameOf(val[w.i]))
  }
  faceVal(s) { return score(this.ups(s)) }
  decide(i, c) {
    return this.choose(i, this.betSpec(i, c), (lv) => {
      const s = this.seats[i]
      const seen = new Set([...s.hand, ...this.seats.flatMap((x) => (x === s ? [] : this.ups(x)))].map((x) => x.id))
      const foes = this.live().filter((x) => x !== s)
      let e = equity({ hole: s.hand, five: 5, upcards: foes.map((x) => this.ups(x)), lean: lv === 2 ? foes.map((x) => Math.min(0.8, 0.1 + x.aggr * 0.35)) : null, deck: this.all.filter((x) => !seen.has(x.id)) }, this.rng, this.headless ? this.simIt ?? 60 : 500, 80)
      if (lv === 0) e += (this.rng.next() - 0.5) * 0.3
      if (lv === 2) e -= Math.min(0.12, foes.reduce((a, x) => a + x.aggr, 0) * 0.025)
      const a = this.betPolicy(i, c, e, lv, {})
      const verb = { fold: '弃牌', call: c.call ? '跟注' : '过牌', raise: `加到 ${Math.round(a.value)}` }[a.id]
      return { ...a, tip: `胜率约 ${Math.round(e * 100)}%。建议${verb}` }
    })
  }
  scene(L) {
    const cards = [], n = this.seats.length, seat = seating(n, L, { max: 1240 })
    const hy = L.H - L.ch - (L.small ? 12 : 20)
    this.seats.forEach((s, i) => {
      const p = seat[i]
      const sc = i ? (L.small ? 0.56 : 0.66) : 1
      const w = L.cw * sc
      const x = i ? Math.max(w * 1.5, Math.min(L.W - w * 1.5, p.x)) : L.W / 2
      const f = fan(L, s.hand, { cx: x, y: i ? p.y + (L.small ? 26 : 38) : hy, s: sc, z: i ? 40 : 200, step: i ? 0.5 : 0.8, maxW: i ? w * 3.1 : L.W - 24, minStep: 8, dim: s.folded })
      f.forEach((e, k) => { if (k === 0 && i && !s.up) e.up = false; if (k === 0 && !i) e.y -= 10; e.fade = s.folded && i > 0; if (this.hi) { e.hl = this.hi.has(e.c.id); e.dim = !e.hl } })
      cards.push(...f)
    })
    cards.push(...stack((this.deck || []).slice(0, 5), L.W / 2 - L.cw / 2, -L.ch * 1.3, { s: 0.6, fade: true }))
    const boxes = this.pot ? [{ id: 'pot', kind: 'pot', x: L.W / 2, y: L.H * (L.portrait ? 0.5 : 0.46), text: `底池 ${this.pot}` }] : []
    return { cards, boxes, seats: seat, barY: hy - (L.small ? 48 : 58), chips: true }
  }
  describe() {
    return ['五张梭哈：每人第一张是暗牌，其余明牌', `你的牌：${cardsText(this.seats[0].hand)}（第一张是暗牌），筹码 ${this.seats[0].chips}`, `底池 ${this.pot}`, ...this.seats.slice(1).map((s) => `${s.name}：${s.folded ? '已弃牌' : `明牌 ${cardsText(this.ups(s))}，筹码 ${s.chips}`}`), '记录：', ...this.log.slice(-20)].join('\n')
  }
}
