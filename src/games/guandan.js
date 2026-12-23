import { makeDeck, cardText, rankText, without } from '../core/cards.js'
import { makeRules } from '../ai/guandan-rules.js'
import { ClimbGame } from './climb.js'

const NAMES = ['头游', '二游', '三游', '末游']

export class Guandan extends ClimbGame {
  simOK = true
  simBudget = 40
  mates = (a, b) => a % 2 === b % 2
  async main() {
    this.makeSeats(4, ['你', null, null, null])
    const start = +(this.opt.start || 2)
    this.lvls = [start, start]
    this.owner = 0 // 当前打哪一方的级
    this.prevRank = null
    let first = this.rng.int(4)
    for (;;) first = await this.round(first)
  }
  bar() {
    const [a, b] = this.lvls.map(rankText)
    this.hud = [{ k: '本局打', v: rankText(this.R.lv), hot: true }, { k: '我方', v: a }, { k: '对方', v: b }]
    this.seats.forEach((s) => (s.info = s.i === 2 ? '队友' : s.i % 2 ? '对手' : ''))
  }
  async round(first) {
    this.log = []
    const lv = this.lvls[this.owner]
    this.R = makeRules(lv)
    this.dealAll(makeDeck({ decks: 2, jokers: true }), 27)
    this.bar()
    this.note(`本局打 ${rankText(lv)}，红心 ${rankText(lv)} 是逢人配`)
    this.tick()
    await this.sleep(1300)
    if (this.prevRank) first = await this.tribute(first)
    this.hush()
    this.seats.forEach((s) => (s.badge = ''))
    this.known = this.gifts ? (i) => { const o = {}; for (const [to, c] of this.gifts) if (to !== i && !this.gone(c)) (o[to] ||= []).push(c); return o } : undefined
    const rank = await this.playRanked(first, NAMES, () => this.rank.length === 3 || (this.rank.length === 2 && this.mates(this.rank[0], this.rank[1])))
    for (const s of this.seats) if (!rank.includes(s.i)) rank.push(s.i)
    rank.forEach((p, k) => (this.seats[p].badge = NAMES[k]))
    const team = rank[0] % 2
    const pal = rank.findIndex((p, k) => k > 0 && p % 2 === team)
    const up = [0, 3, 2, 1][pal]
    const at = this.lvls[team]
    let over = false, sub
    if (at === 14 && this.owner === team) {
      over = pal < 3
      sub = over ? '打 A 成功过关' : '队友是末游，这局 A 没有过'
    } else {
      this.lvls[team] = Math.min(14, at + up)
      sub = `${team === 0 ? '我方' : '对方'}升 ${up} 级，下局打 ${rankText(this.lvls[team])}`
    }
    this.owner = team
    this.prevRank = rank.slice()
    this.reveal = true
    this.bar()
    this.tick()
    await this.sleep(1200)
    const win = team === 0
    this.seats.forEach((s) => (s.score += s.i % 2 === team ? up : -up))
    await this.finish({
      title: over ? (win ? '过 A！整场拿下' : '对方过 A，整场结束') : win ? (up === 3 ? '双上，漂亮' : '我方头游') : up === 3 ? '被双下了' : '对方头游',
      tone: win ? 'win' : 'lose', score: win ? up : -up, sub, quiet: false,
      head: ['名次', '玩家', '阵营'], rows: rank.map((p, k) => [NAMES[k], this.seats[p].name, p % 2 ? '对方' : '我方']),
      next: over ? '重新开一场' : '下一局',
    })
    if (over) { const s = +(this.opt.start || 2); this.lvls = [s, s]; this.owner = 0; this.prevRank = null }
    return rank[0]
  }
  /** 进贡、还贡、抗贡；返回下一局首出者 */
  async tribute(first) {
    const [a, b, c, d] = this.prevRank
    const dbl = this.mates(a, b)
    const givers = dbl ? [c, d] : [d]
    this.gifts = null
    const kings = givers.reduce((n, i) => n + this.seats[i].hand.filter((x) => x.r === 17).length, 0)
    if (kings === 2) {
      this.flash('抓到两张大王，抗贡')
      givers.forEach((i) => this.say(i, '抗贡'))
      this.note('抗贡成功')
      await this.sleep(1400)
      return a
    }
    const R = this.R
    const offers = []
    for (const g of givers) {
      const h = this.seats[g].hand.filter((x) => !R.wild(x))
      const top = Math.max(...h.map((x) => R.ov(x.r)))
      const opts = h.filter((x) => R.ov(x.r) === top)
      let card = opts[0]
      if (opts.length > 1 && g === 0) {
        const act = await this.choose(g, { title: '进贡：选一张最大的牌', pick: { ids: new Set(opts.map((x) => x.id)), max: 1, cards: opts }, quick: 'ok', buttons: [{ id: 'ok', label: '进贡', kind: 'primary' }] }, () => ({ id: 'ok', cards: [opts[0]] }))
        card = act.cards[0]
      }
      offers.push({ g, card })
    }
    if (dbl) offers.sort((x, y) => R.ov(y.card.r) - R.ov(x.card.r))
    const takers = dbl ? [a, b] : [a]
    this.gifts = []
    for (let k = 0; k < offers.length; k++) {
      const { g, card } = offers[k], t = takers[k]
      this.say(g, `进贡 ${cardText(card)}`)
      this.move(g, t, card)
      this.gifts.push([t, card])
      await this.sleep(1000)
      const low = this.seats[t].hand.filter((x) => x.r <= 10 && x.r !== R.lv)
      const opts = low.length ? low : this.seats[t].hand.filter((x) => x.r <= 10)
      const act = await this.choose(t, { title: `还贡给${this.seats[g].name}：选一张不大于 10 的牌`, pick: { ids: new Set(opts.map((x) => x.id)), max: 1, cards: opts }, quick: 'ok', buttons: [{ id: 'ok', label: '还贡', kind: 'primary' }] }, () => {
        let best = opts[0], bc = Infinity
        for (const x of opts) { const v = R.cost(without(this.seats[t].hand, [x])) + (this.mates(t, g) ? 0 : x.r * 0.02); if (v < bc) { bc = v; best = x } }
        return { id: 'ok', cards: [best] }
      })
      const back = act.cards[0]
      this.say(t, `还 ${cardText(back)}`)
      this.move(t, g, back)
      this.gifts.push([g, back])
      this.note(`${this.seats[g].name}进贡${cardText(card)}给${this.seats[t].name}，还${cardText(back)}`)
      await this.sleep(900)
    }
    return offers[0].g
  }
  move(from, to, card) {
    this.seats[from].hand = without(this.seats[from].hand, [card])
    this.seats[to].hand.push(card)
    this.R.sort(this.seats[to].hand)
    this.sfx('play')
    this.tick()
  }
}
