import { makeDeck, cardsText } from '../core/cards.js'
import { makeRules, DDZ, planCost, count } from '../ai/ddz-rules.js'
import { ClimbGame } from './climb.js'

export class Doudizhu extends ClimbGame {
  R = makeRules(DDZ)
  simOK = true
  landlord = -1
  mult = 1
  base = 1
  mates = (a, b) => (a === this.landlord) === (b === this.landlord)
  known = (i) => (this.landlord >= 0 && i !== this.landlord ? { [this.landlord]: this.kitty.filter((c) => !this.gone(c)) } : {})

  async main() {
    this.makeSeats(3)
    let first = this.rng.int(3)
    for (;;) {
      const w = await this.round(first)
      first = w ?? (first + 1) % 3
    }
  }
  bar() {
    this.hud = [{ k: '底分', v: this.base }, { k: '倍数', v: `×${this.mult}`, hot: this.mult > 1 }, ...(this.kittyUp ? [{ k: '底牌', v: cardsText(this.kitty) }] : [])]
    for (const s of this.seats) s.info = `${s.score > 0 ? '+' : ''}${s.score}`
  }
  onBomb() { this.mult *= 2; this.bar() }

  async round(first) {
    this.landlord = -1
    this.mult = 1
    this.base = 1
    this.log = []
    this.kitty = this.dealAll(makeDeck({ jokers: true }), 17)
    this.kittyUp = this.kittyTaken = false
    this.bar()
    this.tick()
    await this.sleep(900)
    const got = this.opt.bid === 'grab' ? await this.grab(first) : await this.callScore(first)
    if (!got) { this.flash('三家都不叫，重新发牌'); await this.sleep(900); return null }
    const L = this.landlord
    this.hush()
    this.seats.forEach((s) => (s.badge = s.i === L ? '地主' : '农民'))
    this.kittyUp = true
    this.bar()
    this.note(`${this.seats[L].name}成为地主，底牌 ${cardsText(this.kitty)}`)
    this.sfx('flip')
    this.tick()
    await this.sleep(1000)
    this.seats[L].hand.push(...this.kitty)
    this.kittyTaken = true
    this.R.sort(this.seats[L].hand)
    this.tick()
    await this.sleep(500)
    let i = L
    for (;;) {
      await this.takeTurn(i)
      if (!this.seats[i].hand.length) break
      i = this.next(i)
    }
    return this.settle(i)
  }
  /** 对手牌做叫牌估值：越小越强 */
  worth(i, lv) {
    const h = this.seats[i].hand
    const n = count(h)
    let ctl = n[17] * 1.5 + n[16] * 1.1 + n[15] * 0.85 + n[14] * 0.35
    for (let v = 3; v <= 15; v++) if (n[v] === 4) ctl += 1.3
    const c = planCost(n)
    const x = ctl * 0.8 - c * 0.42 + 2.05
    return lv === 0 ? x + (this.rng.next() - 0.5) * 2 : x
  }
  async callScore(first) {
    let top = 0, who = -1
    for (let k = 0; k < 3; k++) {
      const i = (first + k) % 3
      const opts = [1, 2, 3].filter((v) => v > top)
      const a = await this.choose(i, {
        title: '叫地主：分越高，输赢越大',
        buttons: [{ id: 'no', label: '不叫' }, ...opts.map((v) => ({ id: `b${v}`, label: `${v} 分`, kind: v === 3 ? 'primary' : '' }))],
      }, (lv) => {
        const w = this.worth(i, lv)
        const v = w > 2.6 ? 3 : w > 1.75 ? 2 : w > 1.05 ? 1 : 0
        return v > top ? { id: `b${v}` } : { id: 'no' }
      })
      const v = a.id === 'no' ? 0 : +a.id[1]
      this.say(i, v ? `${v} 分` : '不叫')
      this.note(`${this.seats[i].name}叫牌：${v ? v + ' 分' : '不叫'}`)
      if (v) { top = v; who = i }
      await this.sleep(500)
      if (v === 3) break
    }
    if (who < 0) return false
    this.landlord = who
    this.base = top
    return true
  }
  async grab(first) {
    let who = -1, called = -1
    const said = [null, null, null]
    const step = async (i, verb) => {
      const a = await this.choose(i, {
        title: verb === '叫' ? '要当地主吗？' : '抢地主会让倍数翻倍',
        buttons: [{ id: 'no', label: `不${verb}` }, { id: 'yes', label: `${verb}地主`, kind: 'primary' }],
      }, (lv) => ({ id: this.worth(i, lv) > (verb === '叫' ? 1.15 : 2.0) ? 'yes' : 'no' }))
      const yes = a.id === 'yes'
      said[i] = yes
      this.say(i, yes ? `${verb}地主` : `不${verb}`)
      this.note(`${this.seats[i].name}：${yes ? '' : '不'}${verb}地主`)
      if (yes) { if (verb === '抢') this.mult *= 2; who = i }
      this.bar()
      await this.sleep(450)
      return yes
    }
    for (let k = 0; k < 3; k++) {
      const i = (first + k) % 3
      if (called < 0) { if (await step(i, '叫')) called = i } else await step(i, '抢')
    }
    if (called < 0) return false
    // 首叫者若被抢，有一次反抢机会
    if (who !== called) await step(called, '抢')
    this.landlord = who
    return true
  }
  async settle(w) {
    const L = this.landlord
    const lordWin = w === L
    const farmers = this.seats.filter((s) => s.i !== L)
    const spring = lordWin ? farmers.every((s) => s.played === 0) : this.seats[L].played === 1
    if (spring) this.mult *= 2
    const pt = this.base * this.mult
    this.seats[L].score += lordWin ? pt * 2 : -pt * 2
    for (const s of farmers) s.score += lordWin ? -pt : pt
    this.bar()
    this.reveal = true
    this.tick()
    await this.sleep(1300)
    const win = (L === 0) === lordWin
    const delta = (i) => (i === L ? (lordWin ? 2 : -2) : lordWin ? -1 : 1) * pt
    await this.finish({
      title: win ? (L === 0 ? '地主大获全胜' : '农民联手得胜') : L === 0 ? '地主败北' : '地主先走完了',
      tone: win ? 'win' : 'lose', score: delta(0),
      sub: `底分 ${this.base} × ${this.mult} 倍${spring ? '，含春天翻倍' : ''}`,
      head: ['玩家', '身份', '本局', '累计'],
      rows: this.seats.map((s) => [s.name, s.badge, fmt(delta(s.i)), fmt(s.score)]),
    })
    return w
  }
  /** 底牌亮在桌面上方；进了谁的手牌、打出后就跟着那张牌走 */
  sceneKitty(L, cards) {
    if (this.kittyTaken) return
    const s = L.small ? 0.62 : 0.7
    const w = L.cw * s
    this.kitty.forEach((c, k) => {
      cards.push({ c, x: L.W / 2 - w * 1.65 + k * w * 1.1, y: L.small ? 12 : 16, up: this.kittyUp, z: 30 + k, s, rot: 0 })
    })
  }
}
const fmt = (n) => (n > 0 ? `+${n}` : `${n}`)
