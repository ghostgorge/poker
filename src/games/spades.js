import { trumpPolicy } from '../ai/trick-ai.js'
import { TrickGame } from './trick.js'

const sideScore = (a, b, ta, tb) => {
  // a/b 为两名队友叫的墩数，0 = 零墩
  let s = 0, need = 0, got = 0
  for (const [bid, t] of [[a, ta], [b, tb]]) { if (bid === 0) s += t === 0 ? 100 : -100; need += bid; got += bid === 0 && t === 0 ? 0 : t }
  let bags = 0
  if (need) { if (got >= need) { bags = got - need; s += need * 10 + bags } else s -= need * 10 }
  return { s, bags }
}
export class Spades extends TrickGame {
  kind = 'spades'
  trump = 3
  policy = trumpPolicy
  payoff = (me) => (t) => {
    const T = this.seats.map((s, i) => s.tricks + t[i]), b = this.seats.map((s) => s.bid)
    const f = (x) => { const r = sideScore(b[x], b[x + 2], T[x], T[x + 2]); return r.s - r.bags * 8 }
    return f(me % 2) - f(1 - (me % 2))
  }
  async main() {
    this.makeSeats(4)
    this.target = +(this.opt.target || 200)
    this.pt = [0, 0]
    this.bags = [0, 0]
    let d = this.rng.int(4)
    for (;;) { await this.round(d); d = (d + 1) % 4 }
  }
  info() {
    this.hud = [{ k: '我方', v: this.pt[0] }, { k: '对方', v: this.pt[1] }, { k: '终点', v: this.target }]
    this.seats.forEach((s) => (s.info = s.bid === undefined ? (s.i === 2 ? '队友' : '') : `${s.tricks}/${s.bid || '零'} 墩`))
  }
  estimate(i, lv) {
    const h = this.seats[i].hand
    let t = 0
    const sp = h.filter((c) => c.s === 'S').sort((a, b) => b.r - a.r)
    sp.forEach((c, k) => (t += c.r === 14 ? 1 : c.r === 13 ? 0.95 : c.r === 12 && sp.length >= 3 ? 0.75 : k >= 3 ? 0.85 : 0.2))
    for (const s of 'HCD') {
      const g = h.filter((c) => c.s === s), r = g.map((c) => c.r)
      if (r.includes(14)) t += g.length > 6 ? 0.6 : 0.95
      if (r.includes(13)) t += g.length === 1 ? 0.2 : g.length > 5 ? 0.35 : 0.65
      if (r.includes(12) && g.length >= 3 && g.length < 6) t += 0.2
      if (g.length <= 1 && sp.length >= 2 && sp.length < 5) t += g.length ? 0.35 : 0.8
    }
    if (lv === 0) t += (this.rng.next() - 0.5) * 3
    const nil = lv > 0 && t < 0.9 && !sp.some((c) => c.r >= 11) && sp.length <= 3 && !['H', 'C', 'D'].some((s) => { const g = h.filter((c) => c.s === s); return g.length && Math.min(...g.map((c) => c.r)) > 7 })
    return nil ? 0 : Math.max(1, Math.min(9, Math.round(t - 0.25)))
  }
  async round(d) {
    this.deal()
    this.seats.forEach((s) => (s.bid = undefined))
    this.nil = [false, false, false, false]
    this.info()
    this.tick()
    await this.sleep(1000)
    for (let k = 0; k < 4; k++) {
      const i = (d + 1 + k) % 4
      const a = await this.choose(i, {
        title: '估一估你自己能赢几墩（零墩成功 +100）', slider: { min: 0, max: 13, step: 1, value: this.estimate(i, 1), fmt: (v) => (v ? `${v} 墩` : '零墩') },
        buttons: [{ id: 'bid', label: (_, v) => `叫 ${v ? v + ' 墩' : '零墩'}`, kind: 'primary', needs: false }],
      }, (lv) => ({ id: 'bid', value: this.estimate(i, lv) }))
      this.seats[i].bid = +a.value
      this.nil[i] = +a.value === 0
      this.say(i, +a.value ? `${a.value} 墩` : '零墩！')
      this.note(`${this.seats[i].name}叫 ${a.value} 墩`)
      this.info()
      await this.sleep(300)
    }
    await this.sleep(500)
    this.hush()
    let i = (d + 1) % 4
    while (this.seats[0].hand.length) i = await this.playTrick(i)
    const S = this.seats, r = [0, 1].map((x) => sideScore(S[x].bid, S[x + 2].bid, S[x].tricks, S[x + 2].tricks))
    const lines = r.map((x, k) => { this.bags[k] += x.bags; let pen = 0; if (this.bags[k] >= 10) { this.bags[k] -= 10; pen = -100 } this.pt[k] += x.s + pen; return { ...x, pen } })
    this.seats.forEach((s) => (s.score = this.pt[s.i % 2]))
    this.info()
    const over = Math.max(...this.pt) >= this.target || Math.min(...this.pt) <= -200
    const win = over ? this.pt[0] > this.pt[1] : lines[0].s > lines[1].s
    await this.finish({
      title: over ? (win ? '你们先到终点，赢下整场' : '对方先到终点') : lines[0].s >= 0 ? '我方完成叫墩' : '我方没做到', tone: win ? 'win' : 'lose', score: lines[0].s,
      sub: '完成得叫墩×10，超墩每墩 1 分，攒满 10 个超墩罚 100',
      head: ['阵营', '叫/得', '本局', '累计'], rows: [0, 1].map((k) => [k ? '对方' : '我方', `${S[k].bid + S[k + 2].bid}/${S[k].tricks + S[k + 2].tricks}`, lines[k].s + lines[k].pen, this.pt[k]]), next: over ? '再来一场' : '下一局',
    })
    if (over) { this.pt = [0, 0]; this.bags = [0, 0] }
  }
  onCard(_, c) { if (c.s === 'S' && !this.broken) this.broken = true }
  onTrick() { this.info() }
}
