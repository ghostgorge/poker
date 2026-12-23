import { Game } from '../core/engine.js'
import { SUIT_CH, SUIT_NAME, SUITS, cardsText, makeDeck, rankText, without } from '../core/cards.js'
import { fan, stack, seating } from '../core/layout.js'
import { isPoint, makeRules } from '../ai/tractor-rules.js'


export class Tractor extends Game {
  shown = [null, null, null, null]
  kitty = []
  async main() {
    this.makeSeats(4)
    this.start = +(this.opt.start || 2)
    this.lvls = [this.start, this.start]
    this.dealer = -1
    for (;;) await this.round()
  }
  info() {
    const t = this.R?.trump
    this.hud = [
      { k: '打', v: rankText(this.lv), hot: true }, { k: '主', v: this.R ? (t ? `${SUIT_CH[t]} ${SUIT_NAME[t]}` : '无主') : '待亮' },
      { k: '闲家得分', v: this.pts, hot: this.pts >= 80 }, { k: '级数', v: `我 ${rankText(this.lvls[0])} : ${rankText(this.lvls[1])} 对` },
    ]
    this.seats.forEach((s) => (s.badge = this.dealer < 0 ? '' : s.i === this.dealer ? '庄家' : s.i % 2 === this.dealer % 2 ? '庄方' : '闲家'))
  }
  async round() {
    this.log = []
    const lv = (this.lv = this.dealer < 0 ? this.lvls[0] : this.lvls[this.dealer % 2])
    this.R = null
    this.pts = 0
    this.shown = [null, null, null, null]
    this.reveal = false
    const deck = this.rng.shuffle(makeDeck({ decks: 2, jokers: true }))
    this.all = deck.slice()
    this.kitty = deck.slice(100)
    this.kittyUp = false
    this.gone = new Set()
    this.voids = this.seats.map(() => new Set())
    const pre = makeRules(lv, null)
    this.seats.forEach((s) => { s.hand = pre.sort(deck.slice(s.i * 25, s.i * 25 + 25)); s.won = [] })
    this.hush()
    this.info()
    this.sfx('deal')
    this.tick()
    await this.sleep(1300)
    await this.declare(lv)
    this.R = makeRules(lv, this.decl?.suit ?? null)
    for (const s of this.seats) this.R.sort(s.hand)
    this.info()
    this.note(`打 ${rankText(lv)}，${this.R.trump ? SUIT_NAME[this.R.trump] + '为主' : '无主'}，庄家 ${this.seats[this.dealer].name}`)
    this.tick()
    await this.sleep(700)
    await this.bury()
    this.hush()
    let i = this.dealer, last
    while (this.seats[0].hand.length) { last = await this.trick(i); i = last.w }
    // 抠底
    const kp = this.kitty.reduce((a, c) => a + isPoint(c), 0)
    let mult = 0
    if (i % 2 !== this.dealer % 2) { const big = last.lead.parts[0]; mult = big.k ? 2 * big.k * 2 : 2; this.pts += kp * mult }
    this.kittyUp = true
    this.info()
    this.tick()
    await this.sleep(1300)
    await this.settle(kp, mult)
  }

  // —— 亮主 ——
  async declare(lv) {
    this.decl = null
    const first = this.dealer < 0
    const start = first ? this.rng.int(4) : this.dealer
    let quiet = 0
    for (let k = 0; quiet < 4 && k < 12; k++) {
      const i = (start + k) % 4
      const h = this.seats[i].hand
      const cur = this.decl
      const opts = []
      for (const s of SUITS) { const n = h.filter((c) => c.r === lv && c.s === s).length; const str = n; if (n && (!cur || (str > cur.str && !(cur.by === i && cur.suit !== s)))) opts.push({ suit: s, n, str }) }
      for (const [r, str] of [[16, 3], [17, 4]]) if (h.filter((c) => c.r === r).length === 2 && (!cur || str > cur.str)) opts.push({ suit: null, n: 2, str, r })
      if (!opts.length || cur?.by === i) { quiet++; continue }
      const label = (o) => (o.suit ? `${o.n > 1 ? '一对 ' : ''}${SUIT_CH[o.suit]}${rankText(lv)}` : `对${rankText(o.r)} 无主`)
      const a = await this.choose(i, {
        title: cur ? `${this.seats[cur.by].name}亮了${cur.suit ? SUIT_NAME[cur.suit] : '无主'}，要反主吗？` : `亮主：亮出级牌 ${rankText(lv)}，决定本局主花色`, delay: 420,
        buttons: [{ id: 'no', label: cur ? '不反' : '不亮' }, ...opts.map((o, x) => ({ id: `o${x}`, label: label(o), kind: x === 0 ? 'primary' : '' }))],
      }, (lvl) => {
        let best = -1, bv = lvl === 0 ? 5.5 : 7.4
        opts.forEach((o, x) => {
          const n = h.filter((c) => c.s === o.suit && c.r !== lv).length + h.filter((c) => c.r === lv || c.s === 'J').length
          const v = o.suit ? n + (cur ? (cur.by % 2 === i % 2 ? -5 : -0.5) : first ? 1.5 : 0) : 6 + h.filter((c) => c.r === 14).length * 0.6 - (cur && cur.by % 2 === i % 2 ? 4 : 0)
          if (v > bv) { bv = v; best = x }
        })
        return { id: best < 0 ? 'no' : `o${best}` }
      })
      if (a.id === 'no') { quiet++; continue }
      const o = opts[+a.id.slice(1)]
      this.decl = { ...o, by: i }
      quiet = 0
      this.say(i, `${cur ? '反主 ' : '亮 '}${label(o)}`)
      this.note(`${this.seats[i].name}亮主 ${label(o)}`)
      this.sfx('flip')
      await this.sleep(900)
    }
    if (first) this.dealer = this.decl ? this.decl.by : this.rng.int(4)
    if (!this.decl) {
      const c = this.kitty.find((x) => x.s !== 'J')
      this.decl = { suit: c.s, by: -1 }
      this.flash(`无人亮主，翻底牌定主：${SUIT_NAME[c.s]}`)
      await this.sleep(900)
    }
  }
  async bury() {
    const s = this.seats[this.dealer], R = this.R
    s.hand = R.sort([...s.hand, ...this.kitty])
    this.kitty = []
    this.tick()
    await this.sleep(500)
    const a = await this.choose(this.dealer, {
      title: '你坐庄：扣 8 张底牌（闲家抠底会翻倍）', pick: { ids: new Set(s.hand.map((c) => c.id)), min: 8, max: 8, cards: s.hand }, sweep: true, delay: 1200,
      buttons: [{ id: 'ok', label: (cs) => `扣底 ${cs.length}/8`, kind: 'primary' }],
    }, (lv) => ({ id: 'ok', cards: this.pickBury(s.hand, lv) }))
    this.kitty = a.cards
    s.hand = without(s.hand, a.cards)
    this.sfx('play')
    this.tick()
    await this.sleep(500)
  }
  pickBury(hand, lv) {
    const R = this.R
    const by = {}
    for (const c of hand) (by[R.group(c)] ||= []).push(c)
    const paired = new Set(R.parts(hand).filter((p) => p.k).flatMap((p) => p.cards))
    const v = (c) => {
      const g = R.group(c)
      if (g === 'T') return 100 + R.ord(c)
      const n = by[g].length
      return R.ord(c) * (lv === 0 ? 1.4 : 1) + (R.ord(c) === 11 ? 30 : 0) + (paired.has(c) ? 9 : 0) + isPoint(c) * 0.9 + (lv === 0 ? this.rng.next() * 8 : n * 1.5)
    }
    return hand.slice().sort((a, b) => v(a) - v(b)).slice(0, 8)
  }

  // —— 一圈牌 ——
  async trick(first) {
    const R = this.R
    this.shown = [null, null, null, null]
    let lead, best = -1, w = first
    const plays = []
    for (let k = 0; k < 4; k++) {
      const i = (first + k) % 4
      const s = this.seats[i]
      const ctx = { lead, best, w, k, plays }
      const why = (cs) => (k === 0 ? (R.readLead(cs) ? '' : '领出的牌必须同一门') : R.canFollow(cs, s.hand, lead))
      const a = await this.choose(i, {
        title: k === 0 ? '轮到你领出：单张、对子、拖拉机，或甩牌' : `跟 ${lead.n} 张${lead.g === 'T' ? '主牌' : SUIT_NAME[lead.g]}`,
        pick: { ids: new Set(s.hand.map((c) => c.id)), min: 1, max: k === 0 ? 25 : lead.n, cards: s.hand }, sweep: true,
        quick: k > 0 && lead.n === 1 ? 'play' : undefined,
        buttons: [{ id: 'play', kind: 'primary', ok: (cs) => cs.length > 0 && !why(cs), why: (cs) => (cs.length ? why(cs) : '先选牌'), label: (cs) => { if (k || !cs.length) return '出牌'; const l = R.readLead(cs); return l ? `出牌 · ${l.parts.length > 1 ? '甩牌' : R.kind(l.parts[0])}` : '出牌' } }],
      }, (lv) => ({ id: 'play', cards: k === 0 ? this.aiLead(i, lv) : this.aiFollow(i, lv, ctx) }))
      let cs = a.cards
      if (k === 0) {
        lead = R.readLead(cs)
        const bad = R.throwFail(lead, this.seats.filter((x) => x.i !== i).map((x) => x.hand))
        if (bad) { this.flash(`甩牌不成立，只能出最小的${R.kind(bad)}`); cs = bad.cards; lead = R.readLead(cs); this.sfx('pass') }
        best = R.strength(cs, lead)
      } else {
        const st = R.strength(cs, lead)
        if (st > best) { best = st; w = i }
        if (cs.some((c) => R.group(c) !== lead.g)) this.voids[i].add(lead.g)
      }
      s.hand = without(s.hand, cs)
      cs.forEach((c) => this.gone.add(c.id))
      this.shown[i] = R.sorted(cs)
      plays.push({ i, cs })
      this.winner = w
      this.note(`${s.name}出 ${cardsText(this.shown[i])}`)
      this.sfx(lead.tract && k === 0 ? 'bomb' : 'play')
      this.tick()
      if (k < 3) await this.sleep(160)
    }
    await this.sleep(950)
    const p = plays.flatMap((x) => x.cs).reduce((a, c) => a + isPoint(c), 0)
    if (w % 2 !== this.dealer % 2 && p) { this.pts += p; this.say(w, `+${p} 分`) }
    this.seats[w].won.push(...plays.flatMap((x) => x.cs))
    this.note(`${this.seats[w].name}赢下这圈${p ? `，含 ${p} 分` : ''}`)
    this.shown = [null, null, null, null]
    this.winner = -1
    this.info()
    this.sfx('sweep')
    this.tick()
    await this.sleep(280)
    this.hush()
    return { w, lead }
  }
  /** 尚未露面的牌（不含自己手里的） */
  unseen(i) {
    const me = new Set(this.seats[i].hand.map((c) => c.id))
    return this.all.filter((c) => !this.gone.has(c.id) && !me.has(c.id) && !(i === this.dealer && this.kitty.includes(c)))
  }
  aiLead(i, lv) {
    const R = this.R, h = this.seats[i].hand
    const out = lv >= 2 ? this.unseen(i) : null
    const pal = (i + 2) % 4, foes = [(i + 1) % 4, (i + 3) % 4]
    let best = null, bs = -1e9
    const byG = {}
    for (const c of h) (byG[R.group(c)] ||= []).push(c)
    for (const g in byG) {
      const ps = R.parts(byG[g])
      const cands = []
      for (const p of ps) { cands.push(p); if (p.k > 1) for (let x = 0; x < p.k; x++) cands.push({ k: 1, top: p.top - x, cards: p.cards.slice(2 * x, 2 * x + 2) }) }
      const o = out ? R.parts(out.filter((c) => R.group(c) === g)) : null
      const rest = out ? out.filter((c) => R.group(c) === g).length : 99
      const n = byG[g].length
      for (const p of cands) {
        const pt = p.cards.reduce((a, c) => a + isPoint(c), 0)
        const sure = o ? !o.some((x) => (p.k === 0 ? x.top > p.top : x.k >= p.k && x.top > p.top)) : p.top >= 11
        const ruff = g !== 'T' && (lv >= 2 ? foes.some((f) => this.voids[f].has(g)) || rest < 5 : rest < 6)
        let s = 0
        if (sure && !ruff) s = 12 + p.k * 6 + pt * 0.5 + (g === 'T' ? -4 : 0)
        else if (sure) s = 1 - pt * 0.4 + p.k * 3
        else {
          s = -pt * 0.8 - p.top * 0.35 + (p.k ? 2 + p.k * 2 : 0)
          if (g === 'T') s += i % 2 === this.dealer % 2 && n >= 9 ? 3 : -3
          else if (lv >= 2 && this.voids[pal].has(g)) s += 5 // 让队友将吃
          else if (n <= 3) s += 2 // 做短门
        }
        if (lv === 0) s += (this.rng.next() - 0.5) * 16
        if (s > bs) { bs = s; best = p.cards }
      }
    }
    return best
  }
  aiFollow(i, lv, { lead, best, w, k, plays }) {
    const R = this.R, h = this.seats[i].hand
    const base = (c) => R.ord(c) + (R.group(c) === 'T' ? 14 : 0)
    const low = R.follow(h, lead, (c) => base(c) + isPoint(c) * 1.3)
    if (lv === 0 && this.rng.chance(0.4)) return R.follow(h, lead, () => this.rng.next() * 10)
    const palWin = w % 2 === i % 2
    const win = R.winning(h, lead, best)
    const onTable = plays.flatMap((x) => x.cs).reduce((a, c) => a + isPoint(c), 0)
    const lastSeat = k === 3
    const safe = lastSeat || best >= 111 || (lv >= 2 ? !this.canBeat(i, lead, best, k, plays) : best >= 11 && best < 100)
    if (palWin) {
      if (safe) return R.follow(h, lead, (c) => base(c) * 0.6 - isPoint(c) * 2.2 + (R.ord(c) >= 14 ? 20 : 0))
      return low
    }
    if (win) {
      const cost = win.cs.reduce((a, c) => a + (R.group(c) === 'T' && lead.g !== 'T' ? 1 + (R.ord(c) >= 12 ? 3 : 0) : R.ord(c) >= 13 ? 3 : 0.6), 0) / win.cs.length
      const gain = onTable + win.cs.reduce((a, c) => a + isPoint(c), 0) * (lastSeat ? 1 : 0.4) + (4 - k) * 1.5
      if (gain >= cost * 3 || (lastSeat && gain > 0 && cost < 4)) {
        if (lastSeat && lead.n === 1) {
          // 末家用带分的牌赢最划算
          const alt = h.filter((c) => isPoint(c) && !R.canFollow([c], h, lead) && R.strength([c], lead) > best).sort((a, b) => R.ord(a) - R.ord(b))[0]
          if (alt) return [alt]
        }
        return win.cs
      }
    }
    return low
  }
  canBeat(i, lead, best, k) {
    const R = this.R, out = this.unseen(i)
    const next = []
    for (let x = k + 1; x < 4; x++) next.push((i + x - k) % 4)
    const foes = next.filter((x) => x % 2 !== i % 2)
    if (!foes.length) return false
    const g = R.parts(out.filter((c) => R.group(c) === lead.g))
    const q = lead.parts[0]
    if (best < 100 && g.some((p) => (q.k === 0 ? p.top > best : p.k >= q.k && p.top > best))) return true
    return lead.g !== 'T' && foes.some((f) => this.voids[f].has(lead.g))
  }
  async settle(kp, mult) {
    const p = this.pts, dt = this.dealer % 2
    const hold = p < 80
    const up = p === 0 ? 3 : p < 40 ? 2 : p < 80 ? 1 : Math.floor((p - 80) / 40)
    const team = hold ? dt : 1 - dt
    const win = team === 0
    const before = this.lvls[team]
    const over = hold && before === 14
    this.lvls[team] = Math.min(14, before + up)
    this.seats.forEach((s) => (s.score += s.i % 2 === team ? up || 1 : 0))
    const old = this.dealer
    this.dealer = hold ? (old + 2) % 4 : (old + 1) % 4
    await this.finish({
      title: over ? (win ? '打过 A，整场拿下' : '对方打过 A，整场结束') : hold ? `庄家守住，升 ${up} 级` : `闲家上台${up ? `，升 ${up} 级` : ''}`,
      tone: win ? 'win' : 'lose', score: win ? up || 1 : -(up || 1),
      sub: `闲家共得 ${p} 分${mult ? `（抠底 ${kp} 分 × ${mult}）` : kp ? `，底牌里有 ${kp} 分` : ''}`,
      head: ['阵营', '本局', '下局打'], rows: [0, 1].map((t) => [t ? '对方' : '我方', t === dt ? '坐庄' : '闲家', rankText(this.lvls[t])]), next: over ? '重新开一场' : '下一局',
    })
    if (over) { this.lvls = [this.start, this.start]; this.dealer = -1 }
  }

  scene(L) {
    const cards = []
    const seat = seating(4, L)
    const mine = this.seats[0]?.hand || []
    const top = L.H - L.ch - (L.small ? 10 : 16)
    const rows = mine.length > (L.portrait ? 12 : 20) ? 2 : 1
    const f = fan(L, mine, { y: top, rows, z: 200, hot: this.ui?.pick?.ids, sel: this.sel, maxW: Math.min(L.W - L.pad * 2, L.cw * 11), step: 0.56 })
    cards.push(...f)
    const handTop = f.length ? Math.min(...f.map((e) => e.y)) : top
    for (let i = 1; i < 4; i++) cards.push(...fan(L, this.seats[i]?.hand || [], { cx: seat[i].x, y: seat[i].y + (L.small ? 30 : 40), up: false, s: L.small ? 0.4 : 0.42, maxW: L.small ? 62 : 96, minStep: 2, z: 20 }))
    this.shown.forEach((cs, i) => {
      if (!cs) return
      const p = seat[i], sc = L.small ? 0.8 : 0.84
      const o = { cx: p.px, y: p.py - (L.ch * sc) / 2, s: sc, z: 80 + i * 24, step: 0.42, minStep: 13, maxW: L.W * 0.4, hl: this.winner === i ? new Set(cs.map((c) => c.id)) : undefined }
      if (i === 0) o.y = Math.min(o.y, handTop - L.ch * sc - (L.small ? 56 : 68))
      if (p.dir === 'left') Object.assign(o, { align: 'left', x: L.portrait ? 12 : p.x + 80 })
      if (p.dir === 'right') Object.assign(o, { align: 'right', x: L.portrait ? L.W - 12 : p.x - 80 })
      cards.push(...fan(L, cs, o))
    })
    const ks = this.kittyUp ? 0.7 : 0.4
    cards.push(...fan(L, this.kitty, this.kittyUp ? { y: L.H * 0.36, s: ks, z: 160, maxW: L.W * 0.8 } : { align: 'left', x: 12, y: 12, up: false, s: ks, z: 10, step: 0.12, minStep: 3 }))
    this.seats.forEach((s, i) => cards.push(...stack(s.won || [], seat[i].x - L.cw / 2, i ? seat[i].y - 40 : L.H + 20, { s: 0.3, fade: true })))
    return { cards, boxes: [], seats: seat, barY: handTop - (L.small ? 28 : 34) }
  }
  describe() {
    return [`打 ${rankText(this.lv)}，主花色：${this.R?.trump ? SUIT_NAME[this.R.trump] : '无主/待定'}，庄家：${this.seats[this.dealer]?.name || '未定'}，闲家已得 ${this.pts} 分`, `你的手牌：${cardsText(this.seats[0].hand)}`, `台面：${this.shown.map((c, i) => c && `${this.seats[i].name} ${cardsText(c)}`).filter(Boolean).join('；') || '空'}`, '最近：', ...this.log.slice(-14)].join('\n')
  }
}
