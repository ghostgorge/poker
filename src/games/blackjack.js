import { Game } from '../core/engine.js'
import { cardsText, makeDeck } from '../core/cards.js'
import { fan, stack } from '../core/layout.js'

const pip = (c) => (c.r === 14 ? 11 : Math.min(10, c.r))
export function total(cs) {
  let t = cs.reduce((a, c) => a + pip(c), 0), soft = cs.filter((c) => c.r === 14).length
  while (t > 21 && soft) { t -= 10; soft-- }
  return { t, soft: soft > 0 }
}
const isBJ = (cs) => cs.length === 2 && total(cs).t === 21

/** 基本策略：返回 H 要牌 / S 停牌 / D 加倍 / P 分牌 / R 投降 */
export function basic(cs, up, { canDouble, canSplit, canSurrender }) {
  const d = pip(up) // 2..11
  const { t, soft } = total(cs)
  if (canSplit) {
    const p = pip(cs[0])
    const yes = p === 11 || p === 8 || (p === 9 && d !== 7 && d < 10) || (p === 7 && d <= 7) || (p === 6 && d <= 6) || (p === 4 && (d === 5 || d === 6)) || ((p === 2 || p === 3) && d <= 7)
    if (yes) return 'P'
  }
  if (canSurrender && !soft && ((t === 16 && d >= 9) || (t === 15 && d === 10))) return 'R'
  if (soft) {
    if (t >= 19) return t === 19 && d === 6 && canDouble ? 'D' : 'S'
    if (t === 18) return d <= 6 ? (canDouble ? 'D' : 'S') : d <= 8 ? 'S' : 'H'
    if (canDouble && ((t === 17 && d >= 3 && d <= 6) || (t >= 15 && d >= 4 && d <= 6) || (t >= 13 && d >= 5 && d <= 6))) return 'D'
    return 'H'
  }
  if (t >= 17) return 'S'
  if (t >= 13) return d <= 6 ? 'S' : 'H'
  if (t === 12) return d >= 4 && d <= 6 ? 'S' : 'H'
  if (canDouble && (t === 11 || (t === 10 && d <= 9) || (t === 9 && d >= 3 && d <= 6))) return 'D'
  return 'H'
}

export class Blackjack extends Game {
  async main() {
    this.makeSeats(1)
    const L = this.level
    this.rule = { h17: L > 0, bj: L === 2 ? 1.2 : 1.5, das: L < 2, surrender: L < 2, hint: L === 0 }
    this.start = [3000, 2000, 1000][L]
    this.seats[0].chips = this.start
    this.lastBet = 50
    this.shoe = []
    this.dealer = []
    this.hands = []
    this.old = []
    for (;;) await this.round()
  }
  draw() {
    if (this.shoe.length < 60) { this.shoe = this.rng.shuffle(makeDeck({ decks: 6 }).filter((c) => !this.inPlay(c))); this.old = []; this.flash('换一靴新牌') }
    this.sfx('tick')
    return this.shoe.pop()
  }
  inPlay(c) { return this.dealer.some((x) => x.id === c.id) || this.hands.some((h) => h.cs.some((x) => x.id === c.id)) }
  info() {
    const s = this.seats[0]
    s.info = `${s.chips}`
    this.hud = [{ k: '庄家', v: this.rule.h17 ? '软 17 要牌' : '17 点停牌' }, { k: '黑杰克', v: this.rule.bj === 1.5 ? '赔 3:2' : '赔 6:5' }]
  }
  async round() {
    const me = this.seats[0]
    if (me.chips < 10) { me.chips = this.start; this.flash('筹码用完，重新发你一份') }
    this.info()
    this.old.push(...this.dealer, ...this.hands.flatMap((h) => h.cs))
    this.dealer = []
    this.hands = []
    this.hole = false
    this.msg = null
    this.tick()
    const max = Math.min(me.chips, 1000)
    const a = await this.choose(0, {
      title: '下注', slider: { min: 10, max, step: 10, value: Math.min(this.lastBet, max), marks: [['50', Math.min(50, max)], ['200', Math.min(200, max)], ['500', Math.min(500, max)]] },
      buttons: [{ id: 'bet', label: (_, v) => `下注 ${v} 并发牌`, kind: 'primary', needs: false }],
    }, () => ({ id: 'bet', value: Math.min(50, max), tip: '每次下注不超过筹码的 5% 比较稳' }))
    const bet = +a.value
    this.lastBet = bet
    me.chips -= bet
    this.info()
    this.log = [`下注 ${bet}`]
    this.sfx('chip')
    const h = { cs: [], bet, done: false }
    this.hands = [h]
    for (const to of [h.cs, this.dealer, h.cs, this.dealer]) { to.push(this.draw()); this.tick(); await this.sleep(260) }
    if (isBJ(h.cs) || isBJ(this.dealer)) return this.settle()
    for (let k = 0; k < this.hands.length; k++) await this.playHand(k)
    if (this.hands.some((x) => !x.bust && !x.gone)) {
      this.hole = true
      this.sfx('flip')
      this.tick()
      await this.sleep(600)
      for (;;) { const { t, soft } = total(this.dealer); if (t < 17 || (t === 17 && soft && this.rule.h17)) { this.dealer.push(this.draw()); this.tick(); await this.sleep(600) } else break }
    }
    return this.settle()
  }
  async playHand(k) {
    const me = this.seats[0], h = this.hands[k]
    this.cur = k
    for (;;) {
      if (h.cs.length === 1) { h.cs.push(this.draw()); this.tick(); await this.sleep(300); if (h.ace) break }
      const { t } = total(h.cs)
      if (t >= 21) { if (t > 21) { h.bust = true; this.note('爆牌'); this.sfx('pass') } break }
      const two = h.cs.length === 2
      const can = {
        canDouble: two && me.chips >= h.bet && (this.hands.length === 1 || this.rule.das),
        canSplit: two && pip(h.cs[0]) === pip(h.cs[1]) && me.chips >= h.bet && this.hands.length < 4,
        canSurrender: two && this.hands.length === 1 && this.rule.surrender,
      }
      const best = basic(h.cs, this.dealer[0], can)
      const T = { H: ['hit', '要牌'], S: ['stand', '停牌'], D: ['double', '加倍'], P: ['split', '分牌'], R: ['quit', '投降'] }[best]
      const a = await this.choose(0, {
        title: `${this.hands.length > 1 ? `第 ${k + 1} 手，` : ''}你 ${total(h.cs).soft ? '软 ' : ''}${t} 点，庄家明牌 ${pip(this.dealer[0]) === 11 ? 'A' : pip(this.dealer[0])}${this.rule.hint ? `。基本策略：${T[1]}` : ''}`,
        buttons: [
          ...(can.canSurrender ? [{ id: 'quit', label: '投降' }] : []), ...(can.canSplit ? [{ id: 'split', label: '分牌' }] : []), ...(can.canDouble ? [{ id: 'double', label: '加倍' }] : []),
          { id: 'stand', label: '停牌' }, { id: 'hit', label: '要牌', kind: 'primary' },
        ],
      }, () => ({ id: T[0], tip: `基本策略建议：${T[1]}` }))
      this.note(`${t} 点选择${{ hit: '要牌', stand: '停牌', double: '加倍', split: '分牌', quit: '投降' }[a.id]}`)
      if (a.id === 'stand') break
      if (a.id === 'quit') { h.gone = true; me.chips += h.bet / 2; break }
      if (a.id === 'split') {
        me.chips -= h.bet
        const c = h.cs.pop()
        const ace = c.r === 14
        h.ace = ace
        this.hands.splice(k + 1, 0, { cs: [c], bet: h.bet, ace })
        this.sfx('chip')
        this.info(); this.tick()
        await this.sleep(300)
        continue
      }
      if (a.id === 'double') { me.chips -= h.bet; h.bet *= 2; h.dbl = true; this.sfx('chip'); this.info() }
      h.cs.push(this.draw())
      this.tick()
      await this.sleep(420)
      if (total(h.cs).t > 21) { h.bust = true; this.note('爆牌'); this.sfx('pass'); break }
      if (a.id === 'double') break
    }
    h.done = true
    this.tick()
    await this.sleep(250)
  }
  async settle() {
    this.hole = true
    this.cur = -1
    const me = this.seats[0], D = total(this.dealer).t, dbj = isBJ(this.dealer)
    let net = 0
    for (const h of this.hands) {
      const t = total(h.cs).t, bj = isBJ(h.cs) && this.hands.length === 1
      let back = 0
      if (h.gone) { h.res = '投降'; net -= h.bet / 2; continue }
      if (h.bust) h.res = '爆牌'
      else if (bj && !dbj) { back = h.bet * (1 + this.rule.bj); h.res = '黑杰克' }
      else if (dbj && !bj) h.res = '庄家黑杰克'
      else if (D > 21 || t > D) { back = h.bet * 2; h.res = '赢' }
      else if (t === D) { back = h.bet; h.res = '平' } else h.res = '输'
      me.chips += back
      net += back - h.bet
    }
    this.info()
    this.note(`庄家 ${cardsText(this.dealer)} = ${D}，本局 ${net >= 0 ? '+' : ''}${net}`)
    this.tick()
    await this.sleep(600)
    const res = this.hands.map((h) => h.res)
    await this.finish({ inline: true, title: this.hands.length > 1 ? res.map((r, i) => `第${i + 1}手${r}`).join('，') : D > 21 && !this.hands[0].bust ? '庄家爆牌，你赢' : `${res[0]}`, tone: net > 0 ? 'win' : net < 0 ? 'lose' : 'draw', sub: `本局 ${net > 0 ? '+' : ''}${net}`, score: net, next: '再来一局' })
  }
  scene(L) {
    const cards = [], boxes = []
    const cx = L.W / 2, dy = L.small ? 46 : 54
    const f = fan(L, this.dealer || [], { cx, y: dy, z: 20, step: 0.62, maxW: L.W * 0.8 })
    if (!this.hole && f[1]) f[1].up = false
    cards.push(...f)
    if (this.dealer?.length) boxes.push({ id: 'd', kind: 'tag', x: cx, y: dy - 18, text: `庄家 ${this.hole ? total(this.dealer).t + (total(this.dealer).t > 21 ? ' 爆牌' : '') : pip(this.dealer[0]) === 11 ? 'A' : pip(this.dealer[0])}` })
    const n = this.hands?.length || 0, hy = L.H - L.ch - (L.small ? 24 : 34)
    ;(this.hands || []).forEach((h, k) => {
      const w = L.W / Math.max(n, 1), x = n === 1 ? cx : w * (k + 0.5)
      cards.push(...fan(L, h.cs, { cx: x, y: hy, z: 100 + k * 20, step: n > 2 ? 0.3 : 0.5, maxW: Math.max(L.cw * 1.4, w - 16), minStep: 10, dim: h.bust || (n > 1 && this.cur !== k && this.cur >= 0) }))
      const s = total(h.cs)
      if (h.cs.length) boxes.push({ id: `h${k}`, kind: 'tag', hot: this.cur === k, x, y: hy - 18, text: `${s.soft && s.t < 21 ? '软 ' : ''}${s.t}${h.res ? ` · ${h.res}` : ''}` }, { id: `b${k}`, kind: 'bet', x, y: L.H - 14, text: `注 ${h.bet}` })
    })
    cards.push(...stack((this.shoe || []).slice(0, 8), L.W - L.cw * 0.7 - 10, L.small ? 12 : 20, { s: 0.55, dy: 0.8 }))
    cards.push(...stack((this.old || []).slice(-10), L.W + 20, 20, { s: 0.55, fade: true }))
    return { cards, boxes, seats: [{ x: L.W / 2, y: L.H }], barY: hy - (L.small ? 58 : 70), chips: true }
  }
  describe() {
    return [`二十一点。规则：${this.hud.map((h) => h.k + h.v).join('，')}`, `庄家明牌：${this.dealer[0] ? cardsText([this.dealer[0]]) : '未发'}`, ...this.hands.map((h, i) => `你的第 ${i + 1} 手：${cardsText(h.cs)} = ${total(h.cs).t}，注 ${h.bet}`), `筹码 ${this.seats[0].chips}`, ...this.log.slice(-10)].join('\n')
  }
}
