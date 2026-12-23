import { Game } from '../core/engine.js'
import { cardsText, without } from '../core/cards.js'
import { fan, stack, seating } from '../core/layout.js'
import { choosePlay } from '../ai/climb-ai.js'

/** 出牌爬梯类公共流程：轮流压牌、过牌、清台、先出完者胜 */
export class ClimbGame extends Game {
  last = null // 台面最大的一手 { by, cards, t }
  shown = [] // 各家本轮最近一次出的牌
  pile = [] // 已打出的牌
  kitty = []
  turn = -1
  mates = (a, b) => a === b
  must = () => false
  lead = () => true // 首出限制
  reveal = false

  get n() { return this.seats.length }
  dealAll(deck, sizes) {
    this.all = deck.slice()
    this.pile = []
    this.shown = this.seats.map(() => null)
    this.last = null
    this.reveal = false
    this.rng.shuffle(deck)
    for (const s of this.seats) { s.hand = deck.splice(0, sizes[s.i] ?? sizes); s.out = false; s.badge = ''; this.R.sort(s.hand); s.played = 0 }
    this.hush()
    this.sfx('deal')
    return deck
  }
  /** 这张牌已经打出来了（所有人都看得见） */
  gone(c) { return this.pile.includes(c) || this.shown.some((s) => s?.cards?.includes(c)) }
  unseenBy(i) {
    const gone = new Set([...this.pile, ...this.seats[i].hand].map((c) => c.id))
    for (const p of this.shown) if (p?.cards) for (const c of p.cards) gone.add(c.id)
    return this.all.filter((c) => !gone.has(c.id))
  }
  view(i, prev) {
    return {
      hand: this.seats[i].hand, prev, prevBy: this.last?.by, me: i, left: this.seats.map((s) => s.hand.length),
      mate: (j) => j !== i && this.mates(i, j), mates: this.mates, must: this.must(i), unseen: this.unseenBy(i),
      sim: this.simOK, simMax: this.simMax, budget: this.headless ? this.simBudget ?? 25 : 160, known: this.known?.(i),
    }
  }
  legal(i, cards, prev) {
    const t = this.R.classify(cards, cards.length === this.seats[i].hand.length, prev)
    if (!t || !this.R.beats(t, prev)) return null
    return this.lead(i, cards, prev) ? t : null
  }
  async takeTurn(i) {
    const s = this.seats[i]
    if (this.last?.by === i) { this.clearTable() }
    const prev = this.last?.t || null
    this.turn = i
    if (this.shown[i]?.cards) this.pile.push(...this.shown[i].cards) // 上一手收进弃牌堆，记牌才准
    this.shown[i] = null
    s.bubble = ''
    this.tick()
    const plays = this.R.gen(s.hand, prev).filter((p) => this.lead(i, p, prev))
    if (prev && !plays.length) {
      await this.sleep(s.human ? 620 : 420)
      return this.pass(i, s.human ? '要不起' : '不出')
    }
    const must = !prev || this.must(i)
    const ai = (lv) => {
      const c = this.pickAI(i, prev, lv, plays)
      return c ? { id: 'play', cards: c } : { id: 'pass' }
    }
    const act = await this.choose(i, {
      title: prev ? `压过${this.seats[this.last.by].name}的${this.R.names[prev.type] || '牌'}` : '轮到你领出',
      pick: { ids: new Set(s.hand.map((c) => c.id)), cards: s.hand },
      buttons: [
        ...(must ? [] : [{ id: 'pass', label: '不出' }]),
        { id: 'play', kind: 'primary', label: (cs) => { const t = cs.length && this.legal(i, cs, prev); return t ? `出牌 · ${this.R.names[t.type]}` : '出牌' }, ok: (cs) => !!this.legal(i, cs, prev), why: (cs) => (!cs.length ? '先点选要出的牌' : prev ? '这手牌压不过，或牌型不符' : this.leadWhy || '这不是合法牌型') },
      ],
      sweep: true, hintKey: true,
    }, ai)
    if (act.id === 'pass') return this.pass(i, '不出')
    this.commit(i, act.cards, this.legal(i, act.cards, prev))
    await this.sleep(this.R.isBomb(this.last.t) ? 620 : 260)
  }
  pickAI(i, prev, lv, plays) {
    let c = choosePlay(this.R, this.view(i, prev), lv, this.rng)
    if (c && !this.lead(i, c, prev)) c = plays.sort((a, b) => b.length - a.length)[0]
    if (!c && (!prev || this.must(i))) c = plays[0]
    return c
  }
  pass(i, text) {
    this.shown[i] = { pass: true }
    this.seats[i].bubble = text
    this.note(`${this.seats[i].name}：不出`)
    this.sfx('pass')
    this.tick()
  }
  commit(i, cards, t) {
    const s = this.seats[i]
    s.hand = without(s.hand, cards)
    s.played++
    const ordered = this.R.arrange ? this.R.arrange(cards, t) : this.arrange(cards)
    this.shown[i] = { cards: ordered }
    this.last = { by: i, cards: ordered, t }
    this.note(`${s.name}出${this.R.names[t.type] || ''}：${cardsText(ordered)}（剩${s.hand.length}张）`)
    if (this.R.isBomb(t)) { this.sfx('bomb'); this.boom = (this.boom || 0) + 1; this.onBomb?.(i, t) } else this.sfx('play')
    if (s.hand.length && s.hand.length <= 2) s.bubble = s.hand.length === 1 ? '只剩一张了' : '还剩两张'
    this.tick()
  }
  /** 三带、飞机把主体放前面，翅膀放后面 */
  arrange(cards) {
    const n = {}
    for (const c of cards) n[c.r] = (n[c.r] || 0) + 1
    return cards.slice().sort((a, b) => Math.min(n[b.r], 4) - Math.min(n[a.r], 4) || this.R.val(b) - this.R.val(a))
  }
  clearTable() {
    for (let i = 0; i < this.n; i++) { if (this.shown[i]?.cards) this.pile.push(...this.shown[i].cards); this.shown[i] = null; this.seats[i].bubble = '' }
    this.last = null
  }
  next(i) {
    let j = i
    do j = (j + 1) % this.n
    while (this.seats[j].hand.length === 0 && j !== i)
    return j
  }

  /** 打到分出名次：走完的人离场，没人压得过时由队友“接风”或下家领出 */
  async playRanked(first, names, stop) {
    this.rank = []
    let i = first
    for (;;) {
      await this.takeTurn(i)
      if (!this.seats[i].hand.length) {
        const nm = names[this.rank.push(i) - 1]
        this.seats[i].badge = nm
        this.say(i, nm)
        await this.sleep(500)
        if (stop()) return this.rank
      }
      let j = this.next(i)
      const by = this.last?.by
      if (by !== undefined && !this.seats[by].hand.length && this.seats.every((s) => !s.hand.length || this.shown[s.i]?.pass)) {
        await this.sleep(400)
        this.clearTable()
        const pal = this.seats.find((s) => s.i !== by && s.hand.length && this.mates(by, s.i))
        if (pal) { j = pal.i; this.say(j, '接风') }
        else j = this.next(by)
      }
      i = j
    }
  }

  // —— 牌面布局 ——
  handRows(L) { return L.portrait ? 2 : this.seats[0].hand.length > 22 ? 2 : 1 }
  scene(L) {
    const cards = [], boxes = []
    const seat = seating(this.n, L)
    const mine = this.seats[0]?.hand || []
    const rows = this.handRows(L)
    const top = L.H - L.ch - (L.small ? 10 : 16)
    const hand = fan(L, mine, { y: top, rows, up: true, z: 200, hot: this.ui?.pick?.ids, sel: this.sel, maxW: Math.min(L.W - L.pad * 2, L.cw * 11), step: 0.5, arc: rows === 1 && !L.small ? 7 : 0, tilt: 5 })
    cards.push(...hand)
    const handTop = hand.length ? Math.min(...hand.map((h) => h.y)) : top
    const s = L.small ? 0.4 : 0.42
    for (let i = 1; i < this.n; i++) {
      const p = seat[i], h = this.seats[i].hand
      const below = p.y + (L.small ? 30 : 40)
      if (this.reveal) cards.push(...fan(L, h, { cx: p.dir === 'left' ? undefined : p.x, x: p.dir === 'left' ? 6 : p.dir === 'right' ? L.W - 6 : 0, align: p.dir === 'top' ? undefined : p.dir, y: below, s: 0.62, maxW: L.W * (L.portrait ? 0.46 : 0.3), z: 150, minStep: 9 }))
      else cards.push(...fan(L, h, { cx: p.x, y: below, up: false, s, maxW: L.small ? 62 : 96, minStep: 2, z: 20 }))
    }
    this.shown.forEach((sh, i) => {
      if (!sh?.cards) return
      const p = seat[i]
      const sc = L.small ? 0.78 : 0.8
      const o = { y: p.py - (L.ch * sc) / 2, s: sc, z: 80 + i * 24, step: 0.36, minStep: 12, maxW: L.W * (p.dir === 'left' || p.dir === 'right' ? (L.portrait ? 0.56 : 0.34) : 0.6) }
      if (p.dir === 'left') Object.assign(o, { align: 'left', x: L.portrait ? 10 : p.x + 74 })
      else if (p.dir === 'right') Object.assign(o, { align: 'right', x: L.portrait ? L.W - 10 : p.x - 74 })
      else o.cx = p.px
      if (i === 0) o.y = Math.min(o.y, handTop - L.ch * sc - (L.small ? 58 : 70))
      const f = fan(L, sh.cards, o)
      if (this.last?.by !== i) for (const e of f) e.dim = true
      cards.push(...f)
    })
    cards.push(...stack(this.pile, L.W / 2 - L.cw / 2, -L.ch * 1.4, { up: true, s: 0.5, fade: true }))
    this.sceneKitty?.(L, cards, seat)
    return { cards, boxes, seats: seat, barY: handTop - (L.small ? 30 : 36) }
  }
  describe() {
    const me = this.seats[0]
    return [
      `你的手牌：${cardsText(me.hand)}`,
      ...this.seats.slice(1).map((s) => `${s.name}${s.badge ? `（${s.badge}）` : ''}：剩 ${s.hand.length} 张`),
      `台面：${this.last ? `${this.seats[this.last.by].name}出的 ${cardsText(this.last.cards)}（${this.R.names[this.last.t.type]}）` : '空，由当前玩家领出'}`,
      '最近的出牌：', ...this.log.slice(-18),
    ].join('\n')
  }
}
