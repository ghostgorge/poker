import { Game } from '../core/engine.js'
import { cardsText, makeDeck } from '../core/cards.js'
import { fan, stack } from '../core/layout.js'

const pt = (c) => (c.r === 14 ? 1 : c.r >= 10 ? 0 : c.r)
export const points = (cs) => cs.reduce((a, c) => a + pt(c), 0) % 10
/** 庄家补牌规则：b 庄家点数，third 闲家第三张点数（没补则为 null） */
export const bankerDraws = (b, third) => third === null ? b <= 5 : b <= 2 || (b === 3 && third !== 8) || (b === 4 && third >= 2 && third <= 7) || (b === 5 && third >= 4 && third <= 7) || (b === 6 && third >= 6 && third <= 7)

export class Baccarat extends Game {
  async main() {
    this.makeSeats(1)
    this.start = [2000, 1000, 500][this.level]
    this.goal = 3000
    this.seats[0].chips = this.start
    this.shoe = []
    this.road = []
    this.P = []; this.B = []; this.old = []
    this.last = 100
    for (;;) await this.round()
  }
  info() { this.seats[0].info = `${this.seats[0].chips}`; this.hud = [{ k: '目标', v: this.goal }, { k: '赔率', v: '闲 1:1 · 庄 1:0.95 · 和 1:8' }] }
  async round() {
    const me = this.seats[0]
    this.info()
    this.old.push(...this.P, ...this.B)
    this.P = []; this.B = []
    this.show = false
    this.betOn = null
    if (this.shoe.length < 20) { this.shoe = this.rng.shuffle(makeDeck({ decks: 8 })); this.road = []; this.old = [] }
    this.tick()
    const max = me.chips
    const a = await this.choose(0, {
      title: '押哪一边？', slider: { min: 10, max, step: 10, value: Math.min(this.last, max), marks: [['100', Math.min(100, max)], ['半数', Math.max(10, Math.round(max / 20) * 10)], ['全部', max]] },
      buttons: [{ id: 'p', label: (_, v) => `押闲 ${v}` }, { id: 't', label: (_, v) => `押和 ${v}` }, { id: 'b', label: (_, v) => `押庄 ${v}`, kind: 'primary', needs: false }],
    }, () => ({ id: 'b', value: Math.min(100, max), tip: '押庄的庄家优势最低，约 1.06%；押闲 1.24%；押和 14.4%' }))
    const bet = Math.min(max, +a.value)
    this.last = bet
    this.betOn = { side: a.id, bet }
    me.chips -= bet
    this.info()
    this.sfx('chip')
    const draw = async (to) => { to.push(this.shoe.pop()); this.sfx('flip'); this.tick(); await this.sleep(480) }
    for (const to of [this.P, this.B, this.P, this.B]) await draw(to)
    let p = points(this.P), b = points(this.B)
    if (p < 8 && b < 8) {
      let third = null
      if (p <= 5) { await draw(this.P); third = pt(this.P[2]) }
      if (bankerDraws(b, third)) await draw(this.B)
      p = points(this.P); b = points(this.B)
    }
    const w = p > b ? 'p' : b > p ? 'b' : 't'
    this.road.push(w)
    let back = 0
    if (w === a.id) back = bet + (w === 't' ? bet * 8 : w === 'b' ? Math.round(bet * 0.95) : bet)
    else if (w === 't') back = bet // 开和退还庄闲注
    me.chips += back
    const net = back - bet
    this.info()
    this.log = [`闲 ${cardsText(this.P)} = ${p}，庄 ${cardsText(this.B)} = ${b}，你押${{ p: '闲', b: '庄', t: '和' }[a.id]} ${bet}，${net >= 0 ? '+' : ''}${net}`]
    await this.sleep(350)
    const nm = { p: '闲赢', b: '庄赢', t: '和局' }[w]
    const done = me.chips >= this.goal, broke = me.chips < 10
    await this.finish({ inline: !done && !broke, title: done ? `达成目标 ${this.goal}！` : broke ? '筹码用尽' : `${nm}，${p} 比 ${b}`, tone: done ? 'win' : broke ? 'lose' : net > 0 ? 'win' : net < 0 ? 'lose' : 'draw', quiet: !done && !broke, sub: done || broke ? `共 ${this.road.length} 局` : net ? `本局 ${net > 0 ? '+' : ''}${net}` : '退还下注', score: net, next: done || broke ? '重新开始' : '下一局' })
    if (done || broke) { me.chips = this.start; this.road = [] }
  }
  scene(L) {
    const cards = [], boxes = []
    const y = L.H * (L.portrait ? 0.24 : 0.2)
    const gx = L.portrait ? L.W * 0.25 : L.W * 0.2
    const side = (cs, x, label, k) => {
      const f = fan(L, cs, { cx: x, y, z: 20, step: L.portrait ? 0.5 : 0.75, maxW: L.W * 0.46 })
      cards.push(...f)
      boxes.push({ id: k, kind: 'zone', x: x - (L.portrait ? L.W * 0.23 : L.cw * 1.6), y: y - 44, w: L.portrait ? L.W * 0.46 : L.cw * 3.2, h: L.ch + 60, text: `${label}${cs.length ? ` ${points(cs)} 点` : ''}`, hot: this.betOn?.side === k })
    }
    side(this.P || [], L.W / 2 - gx, '闲', 'p')
    side(this.B || [], L.W / 2 + gx, '庄', 'b')
    if (this.road?.length) boxes.push({ id: 'road', kind: 'road', x: L.W / 2, y: y + L.ch + (L.small ? 36 : 44), data: this.road.slice(-(L.small ? 48 : 72)) })
    cards.push(...stack((this.shoe || []).slice(0, 6), L.W / 2 - L.cw * 0.25, 8, { s: 0.5 }), ...stack((this.old || []).slice(-8), L.W + 20, 20, { s: 0.5, fade: true }))
    return { cards, boxes, seats: [{ x: L.W / 2, y: L.H }], barY: L.H - (L.small ? 70 : 84), chips: true }
  }
  describe() { return `百家乐。筹码 ${this.seats[0].chips}，目标 ${this.goal}。历史：${this.road.map((x) => ({ p: '闲', b: '庄', t: '和' })[x]).join('')}\n${this.log.join('\n')}` }
}
