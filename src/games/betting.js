import { Game } from '../core/engine.js'

/** 带筹码下注的公共部分：轮流行动、加注下限、边池 */
export class BettingGame extends Game {
  bb = 20
  buyin = 2000
  board = []
  setup(n) {
    this.makeSeats(n)
    this.buyin = [3000, 2000, 1200][this.level] || 2000
    for (const s of this.seats) { s.chips = s.i ? 2000 : this.buyin; s.bet = 0; s.put = 0 }
    this.button = this.rng.int(n)
  }
  get pot() { return this.seats.reduce((a, s) => a + s.put, 0) }
  live() { return this.seats.filter((s) => !s.folded) }
  post(i, amt) {
    const s = this.seats[i]
    const v = Math.min(amt, s.chips)
    s.chips -= v
    s.bet += v
    s.put += v
    if (s.chips === 0) s.allin = true
    return v
  }
  newHand() {
    this.log = []
    this.result = null
    this.pots = null
    for (const s of this.seats) {
      if (s.chips < this.bb) { if (s.i === 0) { this.rebuys = (this.rebuys || 0) + 1; this.flash('筹码见底，已为你重新买入'); s.chips = this.buyin } else s.chips = 2000 }
      Object.assign(s, { hand: [], bet: 0, put: 0, folded: false, allin: false, badge: '', bubble: '', aggr: 0, start: s.chips, up: false, dim: false, act: '' })
    }
  }
  infos() { for (const s of this.seats) s.info = s.allin ? '全下' : `${s.chips}` }
  /** 一轮下注。from: 先行动者；返回后 bet 归零 */
  async street(from, open = 0) {
    const n = this.seats.length
    let cur = open, minRaise = Math.max(this.bb, open), acted = new Set(), i = from
    const canAct = () => this.seats.filter((s) => !s.folded && !s.allin)
    for (let guard = 0; guard < 200; guard++) {
      const s = this.seats[i]
      const others = canAct().filter((x) => x !== s)
      if (this.live().length === 1) break
      if (!s.folded && !s.allin && (!acted.has(i) || s.bet < cur) && !(others.length === 0 && s.bet >= cur)) {
        const call = Math.min(cur - s.bet, s.chips)
        const lo = Math.min(cur + minRaise, s.bet + s.chips), hi = s.bet + s.chips
        const a = await this.decide(i, { cur, call, lo, hi, minRaise, foes: this.live().length - 1, noRaise: others.length === 0 })
        acted.add(i)
        if (a.id === 'fold') { s.folded = true; s.bubble = '弃牌'; s.dim = true; this.sfx('pass') }
        else if (a.id === 'call') { const v = this.post(i, call); s.bubble = v === 0 ? '过牌' : s.allin ? '全下' : `跟 ${v}`; if (v) { this.sfx('chip'); s.aggr += 0.25 } else this.sfx('tick') }
        else {
          const to = Math.max(lo, Math.min(hi, Math.round(a.value)))
          const inc = to - cur
          this.post(i, to - s.bet)
          s.bubble = s.allin ? '全下！' : cur ? `加到 ${to}` : `下注 ${to}`
          if (inc >= minRaise) minRaise = inc
          if (to > cur) { cur = to; acted = new Set([i]); this.raises = (this.raises || 0) + 1 }
          s.aggr += 1
          this.sfx('chip')
        }
        this.note(`${s.name}：${s.bubble}`)
        this.infos()
        this.tick()
        await this.sleep(260)
      }
      i = (i + 1) % n
      if (canAct().every((x) => acted.has(x.i) && x.bet >= cur)) break
    }
    await this.sleep(420)
    // 无人跟的多余下注退回
    const sorted = this.seats.map((s) => s.bet).sort((a, b) => b - a)
    if (sorted[0] > sorted[1]) { const s = this.seats.find((x) => x.bet === sorted[0]); const back = sorted[0] - sorted[1]; s.bet -= back; s.put -= back; s.chips += back; if (back && s.allin) s.allin = false }
    this.collected = this.pot
    for (const s of this.seats) { s.bet = 0; if (!s.folded) s.bubble = '' }
    this.infos()
    this.sfx('sweep')
    this.tick()
    await this.sleep(300)
    return this.live().length > 1
  }
  betSpec(i, c) {
    const s = this.seats[i], pot = this.pot
    const mark = (f) => Math.round(Math.max(c.lo, Math.min(c.hi, c.cur + (pot + c.call) * f)) / 10) * 10
    const canRaise = !c.noRaise && c.hi > c.cur && s.chips > c.call
    return {
      title: c.call ? `跟注需 ${c.call}，底池 ${pot}` : `可以过牌，底池 ${pot}`,
      slider: canRaise ? { min: c.lo, max: c.hi, step: 10, value: Math.min(c.hi, mark(0.6)), marks: [['半池', mark(0.5)], ['满池', mark(1)], ['全下', c.hi]] } : null,
      buttons: [
        ...(c.call ? [{ id: 'fold', label: '弃牌', kind: 'danger' }] : []),
        { id: 'call', label: c.call ? (c.call >= s.chips ? `全下跟 ${c.call}` : `跟注 ${c.call}`) : '过牌', kind: canRaise ? '' : 'primary' },
        ...(canRaise ? [{ id: 'raise', label: (_, v) => (v >= c.hi ? `全下 ${v}` : c.cur ? `加到 ${v}` : `下注 ${v}`), kind: 'primary', needs: false }] : []),
      ],
    }
  }
  /** e 胜率 → 动作 */
  betPolicy(i, c, e, lv, { late = false, draw = 0 } = {}) {
    const s = this.seats[i], pot = this.pot, r = this.rng
    const fair = 1 / (c.foes + 1)
    const v = (e - fair) / (1 - fair)
    const odds = c.call / (pot + c.call || 1)
    const size = (f) => Math.round((c.cur + (pot + c.call) * f) / 10) * 10
    const raise = (f) => (c.noRaise || c.hi <= c.cur || s.chips <= c.call ? { id: 'call' } : { id: 'raise', value: size(f) >= c.hi * 0.72 ? (lv && v < 0.5 ? Math.min(c.hi, Math.max(c.lo, size(0.4))) : c.hi) : Math.max(c.lo, size(f)) })
    if (lv === 0) {
      // 简单：爱跟注、少加注、几乎不诈唬
      if (!c.call) return r.chance(v > 0.35 ? 0.4 : 0.06) ? raise(0.4) : { id: 'call' }
      const heavy = c.call > s.chips * 0.35
      if (v > 0.55 && r.chance(0.35)) return raise(0.5)
      return e + 0.12 > odds + (heavy ? 0.12 : 0) && (v > -0.25 || r.chance(0.35)) ? { id: 'call' } : { id: 'fold' }
    }
    const tight = lv === 2 ? 0.02 : 0.05
    const commit = c.call / (s.chips + 1)
    const heat = Math.min(3, this.raises || 0)
    if (!c.call) {
      if (v > 0.8 && lv === 2 && r.chance(0.12)) return { id: 'call' } // 慢打
      // 困难：牌越强下得越重，薄价值也不放过
      if (v > (late ? 0.2 : 0.27)) return raise(lv === 2 ? 0.5 + v * 0.6 : 0.45 + r.next() * 0.4)
      const bluff = lv === 2 ? (late ? 0.14 : 0.05) + draw * 0.35 : 0.07
      if (c.foes <= 2 && r.chance(bluff)) return raise(0.5 + r.next() * 0.2)
      return { id: 'call' }
    }
    if (v > (lv === 2 ? 0.52 : 0.6) + heat * 0.06) return raise(0.7 + r.next() * 0.5)
    if (v > 0.4 && heat < 2 && r.chance(0.35)) return raise(0.6)
    if (lv === 2 && draw && heat < 2 && c.foes <= 2 && commit < 0.3 && r.chance(0.2)) return raise(0.7)
    if (e > odds + tight + commit * 0.1 + (draw ? -0.05 : 0)) return { id: 'call' }
    return { id: 'fold' }
  }
  /** 按投入拆分主池与边池并派奖；strength(i) 越大越强 */
  payout(strength) {
    const win = this.seats.map(() => 0)
    const levels = [...new Set(this.seats.filter((s) => !s.folded).map((s) => s.put))].sort((a, b) => a - b)
    let prev = 0
    this.pots = []
    for (const l of levels) {
      const amt = this.seats.reduce((a, s) => a + Math.max(0, Math.min(s.put, l) - prev), 0)
      const el = this.seats.filter((s) => !s.folded && s.put >= l)
      const top = Math.max(...el.map((s) => strength(s.i)))
      const ws = el.filter((s) => strength(s.i) === top)
      let left = amt
      ws.forEach((s, k) => { const share = k === ws.length - 1 ? left : Math.floor(amt / ws.length); win[s.i] += share; left -= share })
      this.pots.push({ amt, to: ws.map((s) => s.i) })
      prev = l
    }
    // 弃牌者多投入的部分归最后一池
    const extra = this.seats.reduce((a, s) => a + Math.max(0, s.put - prev), 0)
    if (extra) { const t = this.pots[this.pots.length - 1].to[0]; win[t] += extra }
    this.seats.forEach((s) => (s.chips += win[s.i]))
    return win
  }
  async endHand(win, detail) {
    const me = this.seats[0]
    const d = me.chips - me.start
    const ws = this.seats.filter((s) => win[s.i] > 0)
    for (const s of this.seats) { s.put = 0; s.bet = 0; s.bubble = win[s.i] ? `赢得 ${win[s.i]}` : '' }
    this.collected = 0
    this.infos()
    this.seats.forEach((s) => { if (s.allin && !s.chips) s.info = '出局' })
    this.note(`${ws.map((s) => s.name).join('、')}收下底池。${detail}`)
    await this.finish({ inline: true, title: ws.length > 1 && ws.includes(me) ? `平分底池：${detail}` : `${ws.map((s) => s.name).join('、')}赢：${detail}`, tone: d > 0 ? 'win' : d < 0 ? 'lose' : 'draw', sub: d ? `你本手 ${d > 0 ? '+' : ''}${d}` : '你本手不输不赢', score: d, next: '下一手' })
  }
}
