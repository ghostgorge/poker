import { bySuit, cardsText, without } from '../core/cards.js'
import { heartPts, heartsPolicy } from '../ai/trick-ai.js'
import { TrickGame } from './trick.js'

export class Hearts extends TrickGame {
  kind = 'hearts'
  policy = heartsPolicy
  points = heartPts
  payoff = (me) => (_, pts) => {
    const have = this.seats.map((s, i) => s.pts + pts[i])
    const moon = have.indexOf(26)
    if (moon >= 0) return moon === me ? 22 : -26
    return -have[me] + (26 - have[me]) / 9
  }
  async main() {
    this.makeSeats(4)
    this.target = +(this.opt.target || 50)
    let r = 0
    for (;;) { await this.round(r++); if (this.seats.some((s) => s.score >= this.target)) { for (const s of this.seats) s.score = 0; r = 0 } }
  }
  info() {
    this.seats.forEach((s) => (s.info = `${s.score} 分${s.pts ? ` +${s.pts}` : ''}`))
    this.hud = [{ k: '红心', v: this.broken ? '已破' : '未破', hot: this.broken }, { k: '终点', v: `${this.target} 分` }]
  }
  async round(r) {
    this.deal()
    this.info()
    this.tick()
    await this.sleep(1000)
    const dir = [1, 3, 2, 0][r % 4]
    if (dir) await this.passCards(dir)
    let i = this.seats.find((s) => s.hand.some((c) => c.s === 'C' && c.r === 2)).i
    while (this.seats[0].hand.length) i = await this.playTrick(i)
    const moon = this.seats.findIndex((s) => s.pts === 26)
    const d = this.seats.map((s, k) => (moon < 0 ? s.pts : k === moon ? 0 : 26))
    this.seats.forEach((s, k) => { s.score += d[k]; s.pts = 0 })
    this.info()
    const over = this.seats.some((s) => s.score >= this.target)
    const best = Math.min(...this.seats.map((s) => s.score))
    const mine = this.seats[0].score
    await this.finish({
      title: over ? (mine === best ? '全场最低分，你赢了' : `整场结束，${this.seats.find((s) => s.score === best).name}得胜`) : moon === 0 ? '全收！三家各吃 26 分' : moon > 0 ? `${this.seats[moon].name}全收了` : d[0] === 0 ? '一分没吃，漂亮' : `这局吃了 ${d[0]} 分`,
      tone: over ? (mine === best ? 'win' : 'lose') : moon === 0 || d[0] <= 3 ? 'win' : d[0] >= 10 ? 'lose' : 'draw', score: -d[0],
      sub: '罚分越少越好', head: ['玩家', '本局', '累计'], rows: this.seats.map((s, k) => [s.name, `+${d[k]}`, s.score]), next: over ? '再来一场' : '下一局',
    })
  }
  onCard(_, c) { if (c.s === 'H' && !this.broken) { this.broken = true; this.flash('红心已破') } this.info() }
  onTrick() { this.info() }
  choosePass(i, lv) {
    const h = this.seats[i].hand
    if (lv === 0) return this.rng.shuffle(h.slice()).slice(0, 3)
    const n = (s) => h.filter((c) => c.s === s).length
    const v = (c) => {
      if (c.s === 'S') return c.r >= 12 && n('S') < 5 ? 40 + (c.r === 12 ? 5 : c.r) : c.r === 12 ? 6 : -5
      return c.r + (c.s === 'H' ? 4 : 0) + (n(c.s) <= 3 ? 5 - n(c.s) : 0) - (c.r < 6 ? 6 : 0)
    }
    return h.slice().sort((a, b) => v(b) - v(a)).slice(0, 3)
  }
  async passCards(dir) {
    const name = { 1: '右', 3: '左', 2: '对' }[dir]
    const out = []
    for (const s of [...this.seats].reverse()) {
      const act = await this.choose(s.i, {
        title: `选 3 张牌传给${name === '对' ? '对家' : name + '手边'}的${this.seats[(s.i + dir) % 4].name}`,
        pick: { ids: new Set(s.hand.map((c) => c.id)), min: 3, max: 3, cards: s.hand }, delay: 60,
        buttons: [{ id: 'pass', label: (cs) => `传牌 ${cs.length}/3`, kind: 'primary' }],
      }, (lv) => ({ id: 'pass', cards: this.choosePass(s.i, lv) }))
      out[s.i] = act.cards
    }
    for (const s of this.seats) s.hand = without(s.hand, out[s.i])
    for (const s of this.seats) { const t = (s.i + dir) % 4; this.seats[t].hand.push(...out[s.i]); this.seats[t].hand.sort(bySuit) }
    this.known = {}
    this.passed = out.map((cs, i) => ({ to: (i + dir) % 4, cs }))
    this.note(`你传出 ${cardsText(out[0])}`)
    this.sfx('play')
    this.tick()
    await this.sleep(900)
  }
  pickCard(i, lv) {
    // 自己传出去的牌，自己记得在谁手里
    this.known = this.passed ? { [this.passed[i].to]: this.passed[i].cs } : {}
    return super.pickCard(i, lv)
  }
}
