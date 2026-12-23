import { makeDeck } from '../core/cards.js'
import { RULES } from '../ai/big2-rules.js'
import { ClimbGame } from './climb.js'
const fmt = (n) => (n > 0 ? `+${n}` : `${n}`)

export class BigTwo extends ClimbGame {
  R = RULES
  simOK = true
  leadWhy = '第一手必须包含方块 3'
  lead = (i, cards, prev) => !!prev || !this.first || cards.some((c) => c.s === 'D' && c.r === 3)
  async main() {
    this.makeSeats(4)
    for (;;) await this.round()
  }
  async round() {
    this.log = []
    this.dealAll(makeDeck(), 13)
    this.first = true
    this.hud = [{ k: '花色', v: '♠ > ♥ > ♣ > ♦' }]
    this.seats.forEach((s) => (s.info = fmt(s.score)))
    this.tick()
    await this.sleep(1000)
    let i = this.seats.find((s) => s.hand.some((c) => c.s === 'D' && c.r === 3)).i
    for (;;) {
      await this.takeTurn(i)
      this.first = false
      if (!this.seats[i].hand.length) break
      i = this.next(i)
    }
    const pen = this.seats.map((s) => { const k = s.hand.length; return k === 13 ? 39 : k >= 10 ? k * 2 : k })
    const sum = pen.reduce((a, b) => a + b, 0)
    const d = pen.map((p, k) => (k === i ? sum : -p))
    this.seats.forEach((s, k) => (s.score += d[k]))
    this.reveal = true
    this.tick()
    await this.sleep(1200)
    await this.finish({
      title: i === 0 ? '你先出完，赢下这局' : `${this.seats[i].name}先出完了`, tone: i === 0 ? 'win' : 'lose', score: d[0],
      sub: '剩一张罚一分，剩 10 张以上双倍，一张没出三倍',
      head: ['玩家', '剩牌', '本局', '累计'], rows: this.seats.map((s) => [s.name, s.hand.length, fmt(d[s.i]), fmt(s.score)]),
    })
  }
}
