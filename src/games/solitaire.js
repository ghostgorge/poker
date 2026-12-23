import { Game } from '../core/engine.js'
import { SUITS, cardText, isRed, low, makeDeck } from '../core/cards.js'
import { code, klondikeWinnable, solveFreecell } from '../ai/patience.js'

/** 接龙公共部分：牌堆、拖放、撤销、计时、自动收牌 */
class Patience extends Game {
  patience = true
  piles = [] // { id, kind, cards:[], up:从第几张起翻开 }
  async main() {
    this.makeSeats(1)
    for (;;) {
      this.hist = []
      this.moves = 0
      this.sec = 0
      this.undos = 0
      this.over = false
      this.result = null
      this.busy = true
      this.lit = null
      this.layout()
      this.bar()
      this.sfx('deal')
      this.tick()
      await this.sleep(700)
      this.busy = false
      if (this.headless) return
      const how = await this.hold((ok) => {
        const t = setInterval(() => { if (this.dead) return clearInterval(t); if (!document.hidden && this.moves) { this.sec++; this.bar(); this.onTick() } }, 1000)
        this.leave = (v) => { clearInterval(t); this.ui = null; ok(v) }
        this.tools()
      })
      if (how === 'win') {
        const time = `${Math.floor(this.sec / 60)}:${String(this.sec % 60).padStart(2, '0')}`
        await this.sleep(500)
        await this.finish({ title: '全部归位', tone: 'win', sub: `用时 ${time}，${this.moves} 步${this.undos ? `，撤销 ${this.undos} 次` : ''}`, score: Math.max(1, 5000 - this.sec * 4 - this.moves * 6), next: '再来一局' })
      } else if (how === 'new') this.onResult({ tone: 'lose' })
      else if (how === 'again') this.same = this.first
    }
  }
  bar() { this.hud = [{ k: '用时', v: `${Math.floor((this.sec || 0) / 60)}:${String((this.sec || 0) % 60).padStart(2, '0')}` }, { k: '步数', v: this.moves }, ...(this.more?.() || [])] }
  tools() {
    this.ui = {
      who: 0, keep: true, title: '', noAuto: true, resolve: () => {},
      buttons: [
        { id: 'undo', label: '撤销', act: () => this.undo() }, { id: 'hint2', label: '提示', act: () => this.hint() },
        ...(this.canFinish?.() ? [{ id: 'auto', label: '自动收牌', kind: 'primary', act: () => this.autoFinish() }] : []),
        ...(this.extraTools?.() || []), { id: 'again', label: '重玩本局', act: () => this.leave('again') }, { id: 'new', label: '换一局', act: () => this.leave(this.moves > 0 ? 'new' : 'skip') },
      ],
    }
    this.tick()
  }
  press(id) { if (this.busy) return; const b = this.ui?.buttons.find((x) => x.id === id); if (b?.act) b.act(); else super.press(id) }
  async setAuto() { if (this.canFinish?.()) this.autoFinish(); else this.flash('接龙没有托管，试试“提示”') }
  deckFor(make) {
    if (this.same) { const d = this.same; this.same = null; this.first = d.slice(); return d.slice() }
    const d = make()
    this.first = d.slice()
    return d.slice()
  }
  snap() { return JSON.stringify(this.piles.map((p) => [p.id, p.cards.map((c) => c.id), p.up])) }
  save() { this.hist.push({ s: this.snap(), x: this.state0?.() }); if (this.hist.length > 600) this.hist.shift() }
  undo() {
    const h = this.hist.pop()
    if (!h) return this.flash('已经是开局了')
    const map = new Map(this.piles.flatMap((p) => p.cards).map((c) => [c.id, c]))
    for (const [id, cs, up] of JSON.parse(h.s)) { const p = this.pile(id); p.cards = cs.map((x) => map.get(x)); p.up = up }
    this.restore?.(h.x)
    this.undos++
    this.moves++
    this.lit = null
    this.sfx('pass')
    this.bar()
    this.tools()
  }
  pile(id) { return this.piles.find((p) => p.id === id) }
  where(cid) { for (const p of this.piles) { const i = p.cards.findIndex((c) => c.id === cid); if (i >= 0) return { p, i } } return null }
  /** 可以一起拿起来的牌 */
  grab(cid) {
    if (this.busy || this.over || this.result) return null
    const w = this.where(cid)
    if (!w || !this.canGrab(w.p, w.i)) return null
    return w.p.cards.slice(w.i)
  }
  move(from, n, to, silent) {
    const pl = this.plan, st = pl?.path[0]
    const follow = pl && pl.at === this.snap() && st.n === n && code(from.cards[from.cards.length - n]) === st.x && (st.to === to.id || st.to === to.kind)
    this.save()
    const cs = from.cards.splice(-n)
    to.cards.push(...cs)
    if (from.kind === 't' && from.up >= from.cards.length && from.cards.length) { from.up = from.cards.length - 1; if (!silent) this.sfx('flip') }
    if (!from.cards.length) from.up = 0
    this.moves++
    this.lit = null
    this.sfx('play')
    this.after?.()
    if (follow && pl.path.length > 1) this.plan = { at: this.snap(), path: pl.path.slice(1) }
    this.bar()
    this.tools()
    this.check()
  }
  drop(cards, px, py) {
    const w = this.where(cards[0].id)
    if (!w) return false
    let best = null, bd = Infinity
    for (const s of this.spots || []) {
      if (s.id === w.p.id) continue
      const cx = Math.max(s.x, Math.min(s.x + s.w, px)), cy = Math.max(s.y, Math.min(s.y + s.h, py))
      const d = (px - cx) ** 2 + (py - cy) ** 2
      const t = this.pile(s.id)
      if (d < bd && d < (s.w * 0.75) ** 2 && this.canDrop(cards, t, w.p)) { bd = d; best = t }
    }
    if (!best) return false
    this.move(w.p, cards.length, best)
    return true
  }
  tapCard(cid) {
    if (this.busy || this.over) return false
    if (this.tapPile?.(cid)) return true
    const cs = this.grab(cid)
    if (!cs) return false
    const w = this.where(cid)
    const t = this.bestTarget(cs, w.p)
    if (!t) { this.sfx('tick'); this.shake = { id: cid, k: (this.shake?.k || 0) + 1 }; this.tick(); return false }
    this.move(w.p, cs.length, t)
    return true
  }
  async hint() {
    const h = await this.findHint()
    if (!h) return this.flash('没有明显可走的一步，试试撤销')
    this.lit = new Set(h.cards.map((c) => c.id))
    this.litPile = h.to
    this.flash(h.tip)
  }
  check() {
    if (this.isWon() && !this.over) { this.over = true; this.boom = (this.boom || 0) + 1; this.leave('win') }
  }
  async autoFinish() {
    this.busy = true
    for (let g = 0; g < 200 && !this.isWon(); g++) {
      const m = this.nextUp()
      if (!m) break
      const c = m.p.cards.pop()
      m.to.cards.push(c)
      if (m.p.kind === 't' && m.p.up >= m.p.cards.length) m.p.up = Math.max(0, m.p.cards.length - 1)
      this.moves++
      this.sfx('tick')
      this.bar()
      this.tick()
      await this.sleep(70)
    }
    this.busy = false
    this.tools()
    this.check()
  }
  found(c) { const f = this.piles.filter((p) => p.kind === 'f'); return f.find((p) => (p.cards.length ? p.cards[0].s === c.s && low(p.cards[p.cards.length - 1]) + 1 === low(c) : low(c) === 1)) }
  nextUp() {
    for (const p of this.piles) if (p.kind !== 'f' && p.kind !== 's' && p.cards.length) { const to = this.found(p.cards[p.cards.length - 1]); if (to) return { p, to } }
    return null
  }
  describe() { return this.piles.map((p) => `${p.id}: ${p.cards.map((c, i) => (p.kind === 's' || (p.kind === 't' && i < p.up) ? '暗' : cardText(c))).join(' ') || '空'}`).join('\n') }

  // —— 布局 ——
  columns(L, cols, { gapMin = 4, maxW = 104 } = {}) {
    const g = Math.max(gapMin, Math.min(18, L.W * 0.012))
    const cw = Math.min(maxW, (L.W - 12 - g * (cols - 1)) / cols, L.H / 6.2)
    const tot = cw * cols + g * (cols - 1)
    return { cw, ch: cw * 1.4, g, x: (i) => (L.W - tot) / 2 + i * (cw + g) }
  }
  col(p, x, y, G, bottom, out) {
    const n = p.cards.length, dn = p.up
    let a = G.ch * 0.13, b = G.ch * 0.3
    const need = dn * a + (n - 1 - dn) * b + G.ch
    if (n > 1 && need > bottom - y) { const k = Math.max(0.28, (bottom - y - G.ch) / (need - G.ch)); a *= k; b *= k }
    let yy = y
    p.cards.forEach((c, i) => {
      out.push({ c, x, y: yy, up: i >= p.up, z: 10 + i, s: 1, rot: 0, hot: i >= p.up && this.canGrab(p, i), hl: !!this.lit?.has(c.id) })
      yy += i < p.up ? a : b
    })
    this.spots.push({ id: p.id, x, y, w: G.cw, h: Math.max(G.ch, yy - y + G.ch * 0.8) })
  }
  slot(p, x, y, G, out, boxes, text) {
    boxes.push({ id: `z${p.id}`, kind: 'slot', x, y, w: G.cw, h: G.ch, text, hl: this.litPile === p.id && !!this.lit, tap: p.kind === 's' ? () => this.tapStock() : undefined })
    this.spots.push({ id: p.id, x, y, w: G.cw, h: G.ch })
  }
}

export class Klondike extends Patience {
  layout() {
    this.draw = this.level === 2 ? 3 : 1
    const deck = this.deckFor(() => {
      let d
      for (let k = 0; k < 400; k++) { d = this.rng.shuffle(makeDeck()); if (this.level > 0 || klondikeWinnable(d, this.rng)) return d }
      return d
    })
    this.piles = []
    let q = 0
    for (let i = 0; i < 7; i++) { this.piles.push({ id: `t${i}`, kind: 't', cards: deck.slice(q, q + i + 1), up: i }); q += i + 1 }
    this.piles.push({ id: 's', kind: 's', cards: deck.slice(28).reverse(), up: 0 }, { id: 'w', kind: 'w', cards: [], up: 0 })
    for (let i = 0; i < 4; i++) this.piles.push({ id: `f${i}`, kind: 'f', cards: [], up: 0 })
  }
  more() { return [{ k: '翻牌', v: `${this.draw} 张` }, { k: '牌库', v: this.pile('s')?.cards.length ?? 0 }] }
  canGrab(p, i) { return p.kind === 't' ? i >= p.up : (p.kind === 'w' || p.kind === 'f') && i === p.cards.length - 1 }
  canDrop(cs, t) {
    const c = cs[0], y = t.cards[t.cards.length - 1]
    if (t.kind === 't') return y ? low(y) === low(c) + 1 && isRed(y.s) !== isRed(c.s) : low(c) === 13
    if (t.kind === 'f') return cs.length === 1 && (y ? y.s === c.s && low(c) === low(y) + 1 : low(c) === 1)
    return false
  }
  bestTarget(cs, from) {
    if (cs.length === 1 && from.kind !== 'f') { const f = this.found(cs[0]); if (f) return f }
    const ts = this.piles.filter((p) => p.kind === 't' && p !== from && this.canDrop(cs, p))
    if (from.kind === 't' && from.cards.length === cs.length && low(cs[0]) === 13) return null
    return ts.sort((a, b) => b.cards.length - a.cards.length)[0]
  }
  tapPile(cid) { const w = this.where(cid); if (w?.p.kind === 's') { this.tapStock(); return true } return false }
  tapStock() {
    if (this.busy || this.over) return
    const s = this.pile('s'), w = this.pile('w')
    if (!s.cards.length && !w.cards.length) return
    this.save()
    if (s.cards.length) for (let k = 0; k < this.draw && s.cards.length; k++) w.cards.push(s.cards.pop())
    else s.cards = w.cards.splice(0).reverse()
    this.moves++
    this.lit = null
    this.sfx(s.cards.length || w.cards.length ? 'flip' : 'deal')
    this.bar()
    this.tools()
  }
  isWon() { return this.piles.filter((p) => p.kind === 'f').every((p) => p.cards.length === 13) }
  canFinish() { return !this.isWon() && this.piles.filter((p) => p.kind === 't').every((p) => p.up === 0 || !p.cards.length) && !this.pile('s').cards.length && this.pile('w').cards.length <= 1 }
  findHint() {
    const T = this.piles.filter((p) => p.kind === 't')
    const name = (t) => (t.kind === 'f' ? '基础堆' : t.cards.length ? cardText(t.cards[t.cards.length - 1]) + ' 上' : '空列')
    const mk = (cs, to, why) => ({ cards: cs, to: to.id, tip: `把 ${cardText(cs[0])} 移到${name(to)}${why}` })
    // 1 翻暗牌（暗牌多的列优先）
    for (const p of T.slice().sort((a, b) => b.up - a.up)) if (p.up > 0) { const cs = p.cards.slice(p.up), t = T.find((q) => q !== p && this.canDrop(cs, q)); if (t) return mk(cs, t, '，可以翻开一张暗牌') }
    // 2 上基础堆
    for (const p of [...T, this.pile('w')]) { const c = p.cards[p.cards.length - 1]; const f = c && this.found(c); if (f && (low(c) <= 2 || p.up === p.cards.length - 1 || this.piles.filter((q) => q.kind === 'f').every((q) => q.cards.length >= low(c) - 2))) return mk([c], f, '') }
    const c = this.pile('w').cards.slice(-1)
    if (c.length) { const t = T.find((q) => this.canDrop(c, q)); if (t) return mk(c, t, '') }
    for (const p of T) if (p.up === 0 && p.cards.length && low(p.cards[0]) !== 13 && T.some((q) => q !== p && this.canDrop(p.cards, q)) && [this.pile('w'), ...T].some((q) => q.cards.some((x, i) => low(x) === 13 && i >= q.up && (q.up > 0 || q.kind === 'w')))) return mk(p.cards, T.find((q) => q !== p && this.canDrop(p.cards, q)), '，腾出空列放 K')
    if (this.pile('s').cards.length || this.pile('w').cards.length) return { cards: this.pile('s').cards.slice(-1), to: 's', tip: this.pile('s').cards.length ? '从牌库翻牌' : '牌库翻完了，点一下重新来过' }
    return null
  }
  scene(L) {
    const cards = [], boxes = [], G = this.columns(L, 7)
    this.spots = []
    const y0 = L.small ? 8 : 14, y1 = y0 + G.ch + (L.small ? 14 : 22), bottom = L.H - (L.small ? 62 : 78)
    const s = this.pile('s'), w = this.pile('w')
    if (!s) return { cards, boxes, seats: [] }
    this.slot(s, G.x(0), y0, G, cards, boxes, w.cards.length ? '↻' : '')
    s.cards.forEach((c, i) => cards.push({ c, x: G.x(0) + Math.min(i, 10) * 0.2, y: y0 - Math.min(i, 10) * 0.25, up: false, z: 5 + i, s: 1, rot: 0, hot: i === s.cards.length - 1, hl: !!this.lit?.has(c.id) }))
    const n = w.cards.length, sp = this.draw === 3 ? Math.min(3, n) : 1
    w.cards.forEach((c, i) => { const k = Math.max(0, i - (n - sp)); cards.push({ c, x: G.x(1) + k * G.cw * 0.26, y: y0, up: true, z: 5 + i, s: 1, rot: 0, hot: i === n - 1, hl: !!this.lit?.has(c.id) }) })
    for (let k = 0; k < 4; k++) { const f = this.pile(`f${k}`); this.slot(f, G.x(3 + k), y0, G, cards, boxes, 'A'); f.cards.forEach((c, i) => cards.push({ c, x: G.x(3 + k), y: y0, up: true, z: 5 + i, s: 1, rot: 0, hot: i === f.cards.length - 1 })) }
    for (let i = 0; i < 7; i++) { const p = this.pile(`t${i}`); boxes.push({ id: `zt${i}`, kind: 'slot', x: G.x(i), y: y1, w: G.cw, h: G.ch, text: p.cards.length ? '' : 'K', hl: this.litPile === p.id && !!this.lit && !p.cards.length }); this.col(p, G.x(i), y1, G, bottom, cards) }
    return { cards, boxes, seats: [], cw: G.cw, barY: L.H - (L.small ? 28 : 36), tool: true }
  }
}

export class FreeCell extends Patience {
  layout() {
    this.cells = [5, 4, 3][this.level]
    const deck = this.deckFor(() => {
      let d
      for (let k = 0; k < 12; k++) {
        d = this.rng.shuffle(makeDeck())
        // 三个空当时很多牌局无解，先用求解器挑一副有解的
        if (this.level < 2 || solveFreecell(this.enc(this.dealCols(d), []), 3, { ms: 350 })) return d
      }
      return d
    })
    this.piles = this.dealCols(deck).map((cs, i) => ({ id: `t${i}`, kind: 't', cards: cs, up: 0 }))
    for (let i = 0; i < this.cells; i++) this.piles.push({ id: `c${i}`, kind: 'c', cards: [], up: 0 })
    for (let i = 0; i < 4; i++) this.piles.push({ id: `f${i}`, kind: 'f', cards: [], up: 0 })
    this.plan = null
  }
  dealCols(d) { const t = Array.from({ length: 8 }, () => []); d.forEach((c, i) => t[i % 8].push(c)); return t }
  enc(cols, cells, f = [0, 0, 0, 0]) { return { t: cols.map((c) => c.map(code)), c: cells.map(code), f } }
  more() { return [{ k: '空当', v: `${this.piles.filter((p) => p.kind === 'c' && !p.cards.length).length}/${this.cells}` }] }
  seq(cs) { return cs.every((c, i) => !i || (low(cs[i - 1]) === low(c) + 1 && isRed(cs[i - 1].s) !== isRed(c.s))) }
  room(to) {
    const free = this.piles.filter((p) => p.kind === 'c' && !p.cards.length).length
    const empty = this.piles.filter((p) => p.kind === 't' && !p.cards.length && p !== to).length
    return (free + 1) * 2 ** empty
  }
  canGrab(p, i) { return p.kind === 't' ? this.seq(p.cards.slice(i)) : i === p.cards.length - 1 }
  canDrop(cs, t) {
    const c = cs[0], y = t.cards[t.cards.length - 1]
    if (t.kind === 'c') return cs.length === 1 && !y
    if (t.kind === 'f') return cs.length === 1 && (y ? y.s === c.s && low(c) === low(y) + 1 : low(c) === 1)
    return cs.length <= this.room(t) && (!y || (low(y) === low(c) + 1 && isRed(y.s) !== isRed(c.s)))
  }
  bestTarget(cs, from) {
    if (cs.length === 1 && from.kind !== 'f') { const f = this.found(cs[0]); if (f) return f }
    const T = this.piles.filter((p) => p.kind === 't' && p !== from)
    return T.find((p) => p.cards.length && this.canDrop(cs, p)) || (from.kind !== 'f' && from.cards.length > cs.length ? T.find((p) => !p.cards.length && this.canDrop(cs, p)) : null) || (from.kind === 'c' ? T.find((p) => !p.cards.length) : null) || (from.kind === 't' && cs.length === 1 ? this.piles.find((p) => p.kind === 'c' && !p.cards.length) : null)
  }
  isWon() { return this.piles.filter((p) => p.kind === 'f').every((p) => p.cards.length === 13) }
  canFinish() { return !this.isWon() && this.piles.filter((p) => p.kind === 't').every((p) => p.cards.every((c, i) => !i || low(p.cards[i - 1]) >= low(c))) }
  async findHint() {
    const T = this.piles.filter((p) => p.kind === 't'), C = this.piles.filter((p) => p.kind === 'c' && p.cards.length)
    const f = [0, 0, 0, 0]
    for (const p of this.piles) if (p.kind === 'f' && p.cards.length) f[['S', 'H', 'C', 'D'].indexOf(p.cards[0].s)] = p.cards.length
    const now = this.snap()
    let step
    if (this.plan?.at === now) step = this.plan.path[0]
    else {
      this.flash('求解中…')
      await this.breathe()
      const path = solveFreecell(this.enc(T.map((p) => p.cards), C.map((p) => p.cards[0]), f), this.cells, { ms: 1500, nodes: 200000 })
      if (!path) return null
      step = path[0]
      this.plan = { at: now, path }
    }
    const src = step.from === 'c' ? C.find((p) => code(p.cards[0]) === step.x) : this.pile(step.from)
    const cs = src.cards.slice(-step.n)
    const to = step.to === 'f' ? '基础堆' : step.to === 'c' ? '空当' : this.pile(step.to).cards.length ? `${cardText(this.pile(step.to).cards.slice(-1)[0])} 上` : '空列'
    const pid = step.to === 'f' ? this.found(cs[0])?.id : step.to === 'c' ? this.piles.find((p) => p.kind === 'c' && !p.cards.length)?.id : step.to
    return { cards: cs, to: pid, tip: `求解器找到了完整解法，还需约 ${this.plan.path.length} 步。先把 ${cardText(cs[0])} 移到${to}` }
  }
  scene(L) {
    const cards = [], boxes = [], G = this.columns(L, 8)
    this.spots = []
    if (!this.piles.length) return { cards, boxes, seats: [] }
    const y0 = L.small ? 8 : 14, n = this.cells + 4
    // 顶行：空当在左，基础堆在右；放不下时等比缩小
    const tw = Math.min(G.cw, (L.W - 12 - G.g * (n - 1) - 10) / n), k = tw / G.cw
    const g2 = Math.min(G.g, 10), left = G.x(0), right = G.x(7) + G.cw
    for (let i = 0; i < this.cells; i++) { const p = this.pile(`c${i}`), x = left + i * (tw + g2); this.slot(p, x, y0, { cw: tw, ch: tw * 1.4 }, cards, boxes, ''); p.cards.forEach((c) => cards.push({ c, x, y: y0, up: true, z: 8, s: k, rot: 0, hot: true, hl: !!this.lit?.has(c.id) })) }
    for (let i = 0; i < 4; i++) { const p = this.pile(`f${i}`), x = right - (4 - i) * tw - (3 - i) * g2; this.slot(p, x, y0, { cw: tw, ch: tw * 1.4 }, cards, boxes, 'A'); p.cards.forEach((c, j) => cards.push({ c, x, y: y0, up: true, z: 5 + j, s: k, rot: 0, hot: j === p.cards.length - 1 })) }
    const y1 = y0 + tw * 1.4 + (L.small ? 14 : 22), bottom = L.H - (L.small ? 62 : 78)
    for (let i = 0; i < 8; i++) { const p = this.pile(`t${i}`); boxes.push({ id: `zt${i}`, kind: 'slot', x: G.x(i), y: y1, w: G.cw, h: G.ch, text: '', hl: this.litPile === p.id && !!this.lit && !p.cards.length }); this.col(p, G.x(i), y1, G, bottom, cards) }
    return { cards, boxes, seats: [], cw: G.cw, barY: L.H - (L.small ? 28 : 36), tool: true }
  }
}

export class Spider extends Patience {
  layout() {
    const suits = [['S'], ['S', 'H'], SUITS][this.level]
    const deck = this.deckFor(() => {
      const d = []
      let k = 0
      while (d.length < 104) for (const s of suits) if (d.length < 104) { for (let r = 2; r <= 14; r++) d.push({ id: `${s}${r}.${k}`, s, r, d: k }); k++ }
      return this.rng.shuffle(d)
    })
    let q = 0
    this.piles = Array.from({ length: 10 }, (_, i) => { const n = i < 4 ? 6 : 5; const cs = deck.slice(q, q + n); q += n; return { id: `t${i}`, kind: 't', cards: cs, up: n - 1 } })
    this.piles.push({ id: 's', kind: 's', cards: deck.slice(q), up: 0 }, { id: 'd', kind: 'd', cards: [], up: 0 })
  }
  more() { return [{ k: '已收', v: `${(this.pile('d')?.cards.length || 0) / 13}/8` }, { k: '可发', v: `${(this.pile('s')?.cards.length || 0) / 10} 次` }] }
  suited(cs) { return cs.every((c, i) => !i || (low(cs[i - 1]) === low(c) + 1 && cs[i - 1].s === c.s)) }
  canGrab(p, i) { return p.kind === 't' && i >= p.up && this.suited(p.cards.slice(i)) }
  canDrop(cs, t) { const y = t.cards[t.cards.length - 1]; return t.kind === 't' && (!y || low(y) === low(cs[0]) + 1) }
  bestTarget(cs, from) {
    const T = this.piles.filter((p) => p.kind === 't' && p !== from && this.canDrop(cs, p))
    const y = (p) => p.cards[p.cards.length - 1]
    return T.find((p) => y(p) && y(p).s === cs[0].s) || T.find((p) => y(p)) || (from.cards.length > cs.length ? T[0] : null)
  }
  tapPile(cid) { if (this.where(cid)?.p.kind === 's') { this.tapStock(); return true } return false }
  tapStock() {
    const s = this.pile('s'), T = this.piles.filter((p) => p.kind === 't')
    if (this.busy || !s.cards.length) return
    if (T.some((p) => !p.cards.length)) return this.flash('每一列都有牌时才能发牌')
    this.save()
    for (const p of T) p.cards.push(s.cards.pop())
    this.moves++
    this.lit = null
    this.sfx('deal')
    this.after()
    this.bar()
    this.tools()
    this.check()
  }
  /** 收走完整的 K→A 同花串 */
  after() {
    for (const p of this.piles) if (p.kind === 't' && p.cards.length - p.up >= 13) {
      const cs = p.cards.slice(-13)
      if (low(cs[0]) === 13 && this.suited(cs)) { p.cards.splice(-13); this.pile('d').cards.push(...cs); if (p.up >= p.cards.length) p.up = Math.max(0, p.cards.length - 1); this.sfx('win'); this.flash('收走一整串') }
    }
  }
  isWon() { return this.pile('d').cards.length === 104 }
  findHint() {
    const T = this.piles.filter((p) => p.kind === 't')
    let best = null
    for (const p of T) {
      if (!p.cards.length) continue
      let i = p.cards.length - 1
      while (i > p.up && this.suited(p.cards.slice(i - 1))) i--
      const cs = p.cards.slice(i)
      const under = p.cards[i - 1]
      for (const t of T) {
        if (t === p || !this.canDrop(cs, t)) continue
        const y = t.cards[t.cards.length - 1]
        if (!y && i === 0) continue
        let v = cs.length * 0.5 + (y ? (y.s === cs[0].s ? 6 : 0) : -4) + (i === p.up && i > 0 ? 5 : 0) + (i === 0 ? 6 : 0)
        if (under && i > p.up && low(under) === low(cs[0]) + 1) v -= 7 // 换到同类位置没有意义
        if (v > 0 && (!best || v > best.v)) best = { v, cards: cs, to: t.id, tip: `把 ${cardText(cs[0])}${cs.length > 1 ? ' 这一串' : ''}移到${y ? cardText(y) + ' 上' : '空列'}` }
      }
    }
    if (best) return best
    const s = this.pile('s').cards, hole = T.find((p) => !p.cards.length)
    if (hole) {
      // 发牌前必须填满空列：从最长的一列挪最后一串过去
      const p = T.slice().sort((a, b) => b.cards.length - a.cards.length)[0]
      if (p.cards.length < 2) return null
      let i = p.cards.length - 1
      while (i > p.up && this.suited(p.cards.slice(i - 1))) i--
      const cs = p.cards.slice(Math.max(1, i))
      return { cards: cs, to: hole.id, tip: `先用 ${cardText(cs[0])} 填上空列` }
    }
    return s.length ? { cards: s.slice(-1), to: 's', tip: '没有更好的移动，发一轮新牌' } : null
  }
  scene(L) {
    const cards = [], boxes = [], G = this.columns(L, 10, { gapMin: 2, maxW: 96 })
    this.spots = []
    if (!this.piles.length) return { cards, boxes, seats: [] }
    const y1 = L.small ? 10 : 16, k = L.small ? 0.9 : 0.72, bottom = L.H - (L.small ? G.ch * k + 72 : Math.max(82, G.ch * k + 18))
    for (let i = 0; i < 10; i++) { const p = this.pile(`t${i}`); boxes.push({ id: `zt${i}`, kind: 'slot', x: G.x(i), y: y1, w: G.cw, h: G.ch, text: '', hl: this.litPile === p.id && !!this.lit && !p.cards.length }); this.col(p, G.x(i), y1, G, bottom, cards) }
    const s = this.pile('s'), y2 = L.H - G.ch * k - 8
    s.cards.forEach((c, i) => cards.push({ c, x: G.x(9) + G.cw * (1 - k) - Math.floor(i / 10) * (L.small ? 6 : 10), y: y2, up: false, z: 5 + i, s: k, rot: 0, hot: true, hl: !!this.lit?.has(c.id) }))
    this.pile('d').cards.forEach((c, i) => cards.push({ c, x: G.x(0) + Math.floor(i / 13) * (L.small ? 7 : 14), y: y2, up: true, z: 5 + i, s: k, rot: 0 }))
    return { cards, boxes, seats: [], cw: G.cw, barY: L.small ? L.H - G.ch * k - 40 : L.H - 36, tool: true }
  }
}
