import { cardsText, makeDeck } from '../core/cards.js'
import { fan, seating, stack } from '../core/layout.js'
import { jhBeats, jhName, jhScore } from '../ai/poker-eval.js'
import { BettingGame } from './betting.js'

const ANTE = 10, STEPS = [10, 20, 40, 80, 160]
/** 炸金花：闷牌 / 看牌 / 加注 / 比牌。看过牌的人每次付双倍 */
export class Zhajinhua extends BettingGame {
  async main() {
    this.setup(+(this.opt.players || 5))
    this.first = this.rng.int(this.seats.length)
    for (;;) await this.hand()
  }
  hudNow() { this.hud = [{ k: '底注', v: ANTE }, { k: '当前单注', v: this.unit, hot: this.unit >= 40 }, { k: '轮数', v: this.lap }] }
  odds(s) { return this.strengthTable()(jhScore(s.hand)) }
  /** 随机三张牌里，某牌力能赢的比例 */
  strengthTable() {
    if (!Zhajinhua.table) {
      const d = makeDeck(), a = []
      for (let i = 0; i < 52; i++) for (let j = i + 1; j < 52; j++) for (let k = j + 1; k < 52; k++) a.push(jhScore([d[i], d[j], d[k]]))
      Zhajinhua.table = Float64Array.from(a).sort()
    }
    const t = Zhajinhua.table
    return (v) => { let lo = 0, hi = t.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t[m] < v) lo = m + 1; else hi = m } return lo / t.length }
  }
  async hand() {
    const n = this.seats.length
    this.newHand()
    this.unit = STEPS[0]
    this.lap = 1
    this.deck = this.rng.shuffle(makeDeck())
    for (const s of this.seats) { s.seen = false; s.raised = 0; this.post(s.i, ANTE); s.bet = 0 }
    this.infos()
    this.hudNow()
    for (let k = 0; k < 3; k++) for (const s of this.seats) { s.hand.push(this.deck.pop()); this.sfx('tick'); this.tick(); await this.sleep(60) }
    await this.sleep(400)
    let i = this.first
    const start = i
    while (this.live().length > 1) {
      const s = this.seats[i]
      if (!s.folded) await this.turnOf(i)
      i = (i + 1) % n
      if (i === start) { this.lap++; this.hudNow() }
      if (this.lap > 12 && this.live().length > 1) { this.flash('到达封顶轮数，全体比牌'); await this.sleep(700); break }
    }
    const live = this.live()
    let w = live[0]
    for (const s of live) if (s !== w && jhBeats(s.hand, w.hand)) w = s
    for (const s of live) s.up = true
    if (live.length === 1) w.up = w.i === 0 || !!w.compared
    this.seats[0].seen = true
    this.first = w.i
    const pot = this.pot
    w.chips += pot
    const win = this.seats.map((s) => (s === w ? pot : 0))
    this.tick()
    await this.sleep(700)
    await this.endHand(win, w.up || w.i === 0 ? jhName(jhScore(w.hand)) : '其余玩家都出局了')
  }
  price(s, u = this.unit) { return s.seen ? u * 2 : u }
  async turnOf(i) {
    const s = this.seats[i]
    for (;;) {
      const foes = this.live().filter((x) => x !== s)
      const p = this.price(s)
      const up = STEPS.find((x) => x > this.unit)
      const canCmp = this.lap >= 2 || foes.length === 1
      if (s.chips < p) { // 筹码不够：直接开牌比
        const t = foes[0]
        this.post(i, s.chips); s.bet = 0
        return this.compare(s, t)
      }
      const a = await this.choose(i, {
        title: `${s.seen ? `你的牌：${jhName(jhScore(s.hand))}` : '你在闷牌'}，跟注 ${p}，底池 ${this.pot}`, delay: 700,
        buttons: [
          ...(s.seen ? [] : [{ id: 'look', label: '看牌' }]),
          { id: 'fold', label: '弃牌', kind: 'danger' },
          ...(canCmp ? foes.length === 1 ? [{ id: `cmp${foes[0].i}`, label: `比牌 ${p * 2}` }] : [{ id: 'cmp', label: `比牌 ${p * 2}` }] : []),
          ...(up && s.chips >= this.price(s, up) ? [{ id: 'raise', label: `加注 ${this.price(s, up)}` }] : []),
          { id: 'call', label: `${s.seen ? '跟注' : '闷跟'} ${p}`, kind: 'primary' },
        ],
      }, (lv) => this.think(i, lv, { foes, p, up, canCmp }))
      if (a.id === 'look') { s.seen = true; s.bubble = '看牌'; this.note(`${s.name}看牌`); this.sfx('flip'); this.tick(); await this.sleep(500); continue }
      if (a.id === 'fold') { s.folded = true; s.dim = true; s.bubble = '弃牌'; this.note(`${s.name}弃牌`); this.sfx('pass'); this.tick(); await this.sleep(300); return }
      if (a.id.startsWith('cmp')) {
        let t = this.seats[+a.id.slice(3)]
        if (a.id === 'cmp') {
          const b = await this.choose(i, { title: '和谁比牌？', buttons: [...foes.map((x) => ({ id: `t${x.i}`, label: x.name })), { id: 'back', label: '返回' }] }, () => ({ id: `t${foes[0].i}` }))
          if (b.id === 'back') continue
          t = this.seats[+b.id.slice(1)]
        }
        this.post(i, Math.min(s.chips, p * 2)); s.bet = 0
        this.sfx('chip')
        return this.compare(s, t)
      }
      if (a.id === 'raise') { this.unit = up; s.raised++; this.post(i, this.price(s)); s.bubble = `${s.seen ? '' : '闷'}加到 ${this.price(s)}` } else { this.post(i, p); s.bubble = `${s.seen ? '跟' : '闷'} ${p}` }
      s.bet = 0
      this.note(`${s.name}：${s.bubble}`)
      this.sfx('chip')
      this.infos()
      this.hudNow()
      this.tick()
      await this.sleep(320)
      return
    }
  }
  async compare(a, b) {
    a.compared = b.compared = true
    const w = jhBeats(a.hand, b.hand) ? a : b, l = w === a ? b : a
    if (a.i === 0 || b.i === 0) { a.up = b.up = true }
    a.bubble = `和${b.name}比牌`
    this.infos()
    this.sfx('flip')
    this.tick()
    await this.sleep(1200)
    l.folded = true
    l.dim = true
    l.bubble = '比输出局'
    w.bubble = '比赢了'
    this.note(`${a.name}与${b.name}比牌，${w.name}胜`)
    this.tick()
    await this.sleep(700)
    if (w.i !== 0) w.up = false
  }
  think(i, lv, { foes, p, up, canCmp }) {
    const s = this.seats[i], r = this.rng
    const raw = this.odds(s)
    if (!s.seen) {
      // 闷牌阶段：不看牌，因此决策与手牌无关
      const look = lv === 0 ? 0.5 : lv === 1 ? (this.lap >= 3 || this.unit >= 40 ? 0.7 : 0.25) : this.lap >= 4 || this.unit >= 40 ? 0.8 : 0.05
      if (s.human ? this.lap >= 3 : r.chance(look)) return { id: 'look', tip: '单注变高了，看一眼再决定' }
      return up && r.chance(lv === 2 ? 0.25 : 0.1) && foes.length <= 3 ? { id: 'raise', tip: '闷加能给看牌的人双倍压力' } : { id: 'call', tip: '闷跟只付一半，继续闷更划算' }
    }
    const tip = (t) => `${jhName(jhScore(s.hand))}，强过 ${Math.round(raw * 100)}% 的随机牌。${t}`
    if (lv === 0) {
      // 简单：看心情，常在该弃时跟、该跟时弃
      const g = raw + (r.next() - 0.5) * 0.7
      if (g > 0.95 && up) return { id: 'raise' }
      if (canCmp && foes.length === 1 && this.lap > 3) return { id: `cmp${foes[0].i}` }
      return { id: g > 0.4 ? 'call' : 'fold' }
    }
    // 对每个对手分别估计赢面：闷牌的人是随机牌，看过还留下的人牌更好，加过注的更强
    const floor = (x) => (!x.seen ? 0 : lv === 1 ? 0.2 : Math.min(0.72, 0.36 + x.raised * 0.14 + (this.lap - 2) * 0.03))
    const beat = (x) => Math.max(0.01, (raw - floor(x)) / (1 - floor(x)))
    const e = foes.reduce((a, x) => a * beat(x), 1)
    const more = lv === 2 ? 1.8 : 1 // 后面还要再付的钱也算进成本
    const need = (p * more) / (this.pot + p * more * (1 + foes.length * 0.6))
    if (e > 0.72 && up && this.lap < 6 && r.chance(0.7)) return { id: 'raise', tip: tip('建议加注') }
    if (canCmp && this.lap >= 3) {
      const t = foes.slice().sort((x, y) => beat(y) - beat(x))[0]
      if (e < 0.72 && beat(t) > 0.55 && (foes.length <= 2 || this.lap >= 4)) return { id: `cmp${t.i}`, tip: tip(`建议找${t.name}比牌`) }
      if (this.lap >= 5 && e < 0.6) return beat(t) > 0.4 ? { id: `cmp${t.i}`, tip: tip(`建议找${t.name}比牌`) } : { id: 'fold', tip: tip('牌力不够，拖下去更亏') }
    }
    if (e > need) return { id: 'call', tip: tip('建议跟注') }
    if (lv === 2 && up && foes.length <= 2 && this.lap <= 3 && r.chance(0.06)) return { id: 'raise', tip: tip('可以诈一手') }
    return { id: 'fold', tip: tip('建议弃牌') }
  }
  scene(L) {
    const cards = [], n = this.seats.length, seat = seating(n, L, { max: 1240 })
    const hy = L.H - L.ch - (L.small ? 12 : 20)
    this.seats.forEach((s, i) => {
      const p = seat[i], show = s.up || (i === 0 && s.seen)
      const sc = i ? (s.up ? 0.64 : L.small ? 0.46 : 0.52) : 1, w = L.cw * sc
      const x = i ? Math.max(w * 1.2, Math.min(L.W - w * 1.2, p.x)) : L.W / 2
      const f = fan(L, s.hand, { cx: x, y: i ? p.y + (L.small ? 24 : 36) : hy, s: sc, z: i ? 40 : 200, step: i ? 0.5 : 0.9, up: show, minStep: 8, dim: s.folded })
      if (s.folded && i) for (const e of f) e.fade = !s.up
      cards.push(...f)
    })
    cards.push(...stack((this.deck || []).slice(0, 5), L.W / 2 - L.cw / 2, -L.ch * 1.3, { s: 0.6, fade: true }))
    return { cards, boxes: this.pot ? [{ id: 'pot', kind: 'pot', big: true, x: L.W / 2, y: L.H * 0.45, text: `底池 ${this.pot}` }] : [], seats: seat, barY: hy - (L.small ? 34 : 40), chips: true }
  }
  describe() {
    const me = this.seats[0]
    return ['炸金花', `你${me.seen ? `的牌：${cardsText(me.hand)}（${jhName(jhScore(me.hand))}）` : '还在闷牌'}，筹码 ${me.chips}`, `底池 ${this.pot}，当前单注 ${this.unit}（看牌者付双倍），第 ${this.lap} 轮`, ...this.seats.slice(1).map((s) => `${s.name}：${s.folded ? '已出局' : s.seen ? '已看牌' : '闷牌中'}，筹码 ${s.chips}`), '记录：', ...this.log.slice(-20)].join('\n')
  }
}
