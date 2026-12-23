import { makeDeck } from '../core/cards.js'
import { makeRules, DDZ, PDK } from '../ai/ddz-rules.js'
import { ClimbGame } from './climb.js'

const fmt = (n) => (n > 0 ? `+${n}` : `${n}`)

/** 跑得快：48 张、3 人各 16 张，能管必管 */
export class Paodekuai extends ClimbGame {
  R = makeRules(PDK)
  simOK = true
  must = () => this.opt.must !== 'free'
  leadWhy = '首出必须包含黑桃 3'
  lead = (i, cards, prev) => prev || !this.first || cards.some((c) => c.s === 'S' && c.r === 3)
  async main() {
    this.makeSeats(3)
    for (;;) await this.round()
  }
  async round() {
    this.log = []
    // 去掉大小王、三张 2（留黑桃 2）和黑桃 A
    this.dealAll(makeDeck({ keep: (c) => !(c.r === 2 && c.s !== 'S') && !(c.r === 14 && c.s === 'S') }), 16)
    this.bombs = [0, 0, 0]
    this.first = true
    this.hud = [{ k: '规则', v: this.must() ? '能管必管' : '可以不管' }]
    this.seats.forEach((s) => (s.info = fmt(s.score)))
    this.tick()
    await this.sleep(1000)
    let i = this.seats.find((s) => s.hand.some((c) => c.s === 'S' && c.r === 3)).i
    this.say(i, '黑桃 3 在我这，我先出')
    await this.sleep(700)
    for (;;) {
      await this.takeTurn(i)
      this.first = false
      if (!this.seats[i].hand.length) break
      i = this.next(i)
    }
    const d = [0, 0, 0]
    const pay = (from, to, x) => { d[from] -= x; d[to] += x }
    for (const s of this.seats) {
      const k = s.hand.length
      if (s.i !== i && k > 1) pay(s.i, i, k === 16 ? 32 : k)
      for (const t of this.seats) if (t !== s) pay(t.i, s.i, this.bombs[s.i] * 5)
    }
    this.seats.forEach((s) => (s.score += d[s.i]))
    this.reveal = true
    this.tick()
    await this.sleep(1200)
    await this.finish({
      title: i === 0 ? '你最先跑完' : `${this.seats[i].name}先跑完了`, tone: i === 0 ? 'win' : 'lose', score: d[0],
      sub: '剩几张输几分，剩一张不输，一张没出双倍；每个炸弹另收每家 5 分',
      head: ['玩家', '剩牌', '本局', '累计'], rows: this.seats.map((s) => [s.name, s.hand.length, fmt(d[s.i]), fmt(s.score)]),
    })
  }
  onBomb(i) { this.bombs[i]++ }
}

/** 争上游：一副牌、每人为自己而战，按出完次序排名 */
export class Zhengshangyou extends ClimbGame {
  R = makeRules(DDZ)
  simOK = true
  async main() {
    this.makeSeats(+(this.opt.players || 4))
    let first = this.rng.int(this.n)
    for (;;) first = await this.round(first)
  }
  async round(first) {
    const n = this.n
    this.log = []
    const base = Math.floor(54 / n), extra = 54 % n
    this.dealAll(makeDeck({ jokers: true }), this.seats.map((_, i) => base + ((i - first + n) % n < extra ? 1 : 0)))
    this.hud = [{ k: '人数', v: n }]
    this.seats.forEach((s) => (s.info = `${s.score} 分`))
    this.tick()
    await this.sleep(1000)
    const names = n === 3 ? ['上游', '中游', '下游'] : n === 4 ? ['上游', '二游', '三游', '下游'] : ['上游', '二游', '三游', '四游', '下游']
    await this.playRanked(first, names, () => this.rank.length === n - 1)
    this.rank.push(this.seats.find((s) => !this.rank.includes(s.i)).i)
    const pts = n === 3 ? [2, 0, -2] : n === 4 ? [3, 1, -1, -3] : [4, 2, 0, -2, -4]
    this.rank.forEach((p, k) => { this.seats[p].score += pts[k]; this.seats[p].badge = names[k] })
    this.reveal = true
    this.tick()
    await this.sleep(1000)
    const me = this.rank.indexOf(0)
    await this.finish({
      title: `你是${names[me]}`, tone: me === 0 ? 'win' : me === n - 1 ? 'lose' : me < (n - 1) / 2 ? 'win' : 'draw', score: pts[me],
      sub: '本局上游下一局先出', head: ['名次', '玩家', '本局', '累计'], rows: this.rank.map((p, k) => [names[k], this.seats[p].name, fmt(pts[k]), this.seats[p].score]),
    })
    return this.rank[0]
  }
}
