import { cardText, cardsText, low, makeDeck, without } from '../core/cards.js'
import { FishingGame } from './scopa.js'

const val = (c) => (c.r >= 11 && c.r <= 13 ? 0 : low(c)) // 人头牌没有点数，只能同名吃
let uid = 0

/** items: [{id, cards, val, owner, multi}]，val 为空表示散牌 */
const iv = (it) => it.val || val(it.cards[0])
/** 能否把 items 划分成若干组，每组合计为 v */
export function partition(items, v) {
  if (!items.length) return true
  const [a, ...rest] = items
  const need = v - iv(a)
  if (need < 0) return false
  if (need === 0) return partition(rest, v)
  if (a.val) return false // 叠牌必须整叠等于 v
  const go = (i, sum, used) => {
    if (sum === need) return partition(rest.filter((_, k) => !used.includes(k)), v)
    for (let k = i; k < rest.length; k++) if (!rest[k].val && iv(rest[k]) > 0 && sum + iv(rest[k]) <= need && go(k + 1, sum + iv(rest[k]), [...used, k])) return true
    return false
  }
  return go(0, 0, [])
}
export const canCapture = (card, items) => {
  if (!items.length) return false
  if (!val(card)) return items.every((it) => !it.val && it.cards[0].r === card.r)
  return items.every((it) => it.val || val(it.cards[0]) > 0) && partition(items, val(card))
}
const worth = (cs) => cs.reduce((a, c) => a + 0.11 + (c.s === 'S' ? 0.14 : 0) + (c.r === 14 ? 1 : 0) + (c.s === 'D' && c.r === 10 ? 2 : 0) + (c.s === 'S' && c.r === 2 ? 1 : 0), 0)

export class Casino extends FishingGame {
  async main() {
    this.makeSeats(2)
    this.target = +(this.opt.target || 11)
    this.tot = [0, 0]
    let first = this.rng.int(2)
    for (;;) { await this.round(first); first = 1 - first }
  }
  info() {
    this.hud = [{ k: '牌库', v: this.deck.length }, { k: '比分', v: `${this.tot[0]} : ${this.tot[1]}` }, { k: '终点', v: this.target }]
    this.seats.forEach((s) => (s.info = `吃 ${s.won.length} 张`))
  }
  async round(first) {
    this.log = []
    this.deck = this.rng.shuffle(makeDeck())
    this.table = this.deck.splice(-4).map((c) => ({ id: ++uid, cards: [c] }))
    for (const s of this.seats) { s.hand = []; s.won = [] }
    let last = first
    while (this.deck.length) {
      for (const s of this.seats) s.hand = this.deck.splice(-4)
      this.sfx('deal')
      this.info()
      this.tick()
      await this.sleep(700)
      for (let t = 0; t < 8; t++) { const i = (first + t) % 2; if (await this.turn(i)) last = i }
    }
    const rest = this.table.flatMap((it) => it.cards)
    if (rest.length) { this.seats[last].won.push(...rest); this.table = []; this.note(`剩牌归 ${this.seats[last].name}`); this.info(); this.tick(); await this.sleep(700) }
    await this.tally()
  }
  itemsOf(cs) { return this.table.filter((it) => it.cards.some((c) => cs.includes(c))) }
  /** 选中的牌拆成“一张手牌 + 桌面若干叠”；手牌不是恰好一张时返回 null */
  read(i, cs) {
    const h = cs.filter((c) => this.seats[i].hand.includes(c))
    return h.length === 1 ? { c: h[0], items: this.itemsOf(cs) } : null
  }
  buildVal(i, c, items) {
    if (!val(c) || !items.length || items.filter((x) => x.val).length > 1) return 0
    const b = items.find((x) => x.val), loose = items.filter((x) => !x.val)
    if (loose.some((x) => !iv(x))) return 0
    const others = this.seats[i].hand.filter((x) => x !== c)
    const holds = (v) => v <= 10 && others.some((x) => val(x) === v)
    const sum = val(c) + loose.reduce((a, x) => a + iv(x), 0)
    if (!b) return holds(sum) ? sum : 0
    if (b.val === sum && b.owner === i && holds(sum)) return sum // 往自己的叠上再加一组
    if (!loose.length && !b.multi && b.owner !== i && holds(b.val + val(c))) return b.val + val(c) // 抬高对手的叠
    return 0
  }
  owns(i) { return this.table.some((x) => x.val && x.owner === i) }
  async turn(i) {
    const s = this.seats[i], all = [...s.hand, ...this.table.flatMap((x) => x.cards)]
    const R = (cs) => this.read(i, cs)
    const okC = (cs) => { const r = R(cs); return !!r && canCapture(r.c, r.items) }
    const okB = (cs) => { const r = R(cs); return !!r && this.buildVal(i, r.c, r.items) > 0 }
    const okT = (cs) => { const r = R(cs); return !!r && !r.items.length && !this.owns(i) }
    const a = await this.choose(i, {
      title: '先选一张手牌，再点桌上要吃或要叠的牌', pick: { ids: new Set(all.map((c) => c.id)), max: 20, cards: all }, delay: 800,
      buttons: [
        { id: 'trail', label: '放下', ok: okT, why: (cs) => (this.owns(i) ? '你有叠牌在桌上，不能只放牌' : R(cs)?.items.length ? '取消桌面选择后才能放下' : '先选一张手牌') },
        { id: 'build', label: (cs) => { const r = R(cs), v = r && this.buildVal(i, r.c, r.items); return v ? `叠成 ${v}` : '叠牌' }, ok: okB, why: () => '叠牌要求：合计不超过 10，且手里还有一张等于合计的牌' },
        { id: 'take', label: '吃牌', kind: 'primary', ok: okC, why: () => '所选桌面牌须能分成若干组，每组合计等于手牌点数' },
      ],
    }, (lv) => this.think(i, lv))
    const { c, items } = R(a.cards)
    s.hand = without(s.hand, [c])
    let took = false
    if (a.id === 'trail') { this.table.push({ id: ++uid, cards: [c] }); this.note(`${s.name}放下 ${cardText(c)}`); this.sfx('play') }
    else if (a.id === 'build') {
      s.hand.push(c)
      const v = this.buildVal(i, c, items)
      s.hand = without(s.hand, [c])
      const b = items.find((x) => x.val)
      const cs = [...items.flatMap((x) => x.cards), c]
      this.table = this.table.filter((x) => !items.includes(x))
      this.table.push({ id: ++uid, cards: cs, val: v, owner: i, multi: !!b && b.val === v })
      this.say(i, `叠成 ${v}`)
      this.note(`${s.name}把 ${cardsText(cs)} 叠成 ${v}`)
      this.sfx('play')
    } else {
      this.flying = { c }
      this.mark = new Set(items.flatMap((x) => x.cards.map((y) => y.id)))
      this.sfx('play')
      this.tick()
      await this.sleep(750)
      this.table = this.table.filter((x) => !items.includes(x))
      s.won.push(c, ...items.flatMap((x) => x.cards))
      this.flying = this.mark = null
      this.note(`${s.name}用 ${cardText(c)} 吃 ${cardsText(items.flatMap((x) => x.cards))}`)
      this.sfx('sweep')
      took = true
    }
    this.info()
    this.tick()
    await this.sleep(450)
    s.bubble = ''
    return took
  }
  think(i, lv) {
    const s = this.seats[i], T = this.table, moves = []
    const ids = (c, items) => [c, ...items.flatMap((x) => x.cards)]
    const seen = new Set([...s.hand, ...T.flatMap((x) => x.cards), ...this.seats.flatMap((x) => x.won)])
    const unseen = makeDeck().filter((c) => ![...seen].some((x) => x.id === c.id))
    const pHas = (r) => 1 - (1 - unseen.filter((c) => c.r === r).length / Math.max(1, unseen.length)) ** 4
    const subs = (arr) => { let o = [[]]; for (const x of arr) if (o.length < 700) o = o.concat(o.map((y) => [...y, x])); return o }
    for (const c of s.hand) {
      const pool = T.filter((it) => (val(c) ? iv(it) && iv(it) <= val(c) : !it.val && it.cards[0].r === c.r))
      let best = null
      for (const sub of subs(pool.slice(0, 9))) if (sub.length && canCapture(c, sub)) { const w = worth(ids(c, sub)) + sub.length * 0.02; if (!best || w > best.w) best = { w, sub } }
      if (best) moves.push({ id: 'take', c, items: best.sub, v: best.w + (best.sub.some((x) => x.val && x.owner !== i) ? 0.5 : 0) })
      if (lv >= 1 && val(c)) for (const sub of subs(T.slice(0, 7))) {
        if (!sub.length || sub.length > 3) continue
        const v = this.buildVal(i, c, sub)
        if (v) { const r = v === 1 ? 14 : v; moves.push({ id: 'build', c, items: sub, v: worth(ids(c, sub)) * (1 - pHas(r)) - worth(ids(c, sub)) * pHas(r) * 0.6 + 0.05 }) }
      }
      if (!this.owns(i)) {
        const same = s.hand.filter((x) => x.r === c.r).length > 1
        moves.push({ id: 'trail', c, items: [], v: -worth([c]) * (lv === 2 ? 0.4 + pHas(c.r) : 0.8) - 0.15 + (same ? 0.12 : 0) + (val(c) ? 0 : 0.03) })
      }
    }
    if (!moves.length) { const c = s.hand[0]; return { id: 'trail', cards: [c] } }
    if (lv === 0) for (const m of moves) m.v += (this.rng.next() - 0.5) * 2.2
    const m = moves.sort((a, b) => b.v - a.v)[0]
    return { id: m.id, cards: ids(m.c, m.items), tip: `建议${{ take: '用', build: '拿', trail: '放下' }[m.id]} ${cardText(m.c)}${m.id === 'take' ? ` 吃 ${cardsText(m.items.flatMap((x) => x.cards))}` : m.id === 'build' ? ' 叠牌' : ''}` }
  }
  async tally() {
    const [A, B] = this.seats.map((s) => s.won)
    const n = (cs, f) => cs.filter(f).length
    const rows = [
      ['牌数最多（3 分）', A.length, B.length, A.length === B.length ? [0, 0] : A.length > B.length ? [3, 0] : [0, 3]],
      ['黑桃最多（1 分）', n(A, (c) => c.s === 'S'), n(B, (c) => c.s === 'S'), n(A, (c) => c.s === 'S') > 6 ? [1, 0] : [0, 1]],
      ['方块 10（2 分）', ...[A, B].map((x) => (n(x, (c) => c.s === 'D' && c.r === 10) ? '有' : '—')), n(A, (c) => c.s === 'D' && c.r === 10) ? [2, 0] : [0, 2]],
      ['黑桃 2（1 分）', ...[A, B].map((x) => (n(x, (c) => c.s === 'S' && c.r === 2) ? '有' : '—')), n(A, (c) => c.s === 'S' && c.r === 2) ? [1, 0] : [0, 1]],
      ['A（每张 1 分）', n(A, (c) => c.r === 14), n(B, (c) => c.r === 14), [n(A, (c) => c.r === 14), n(B, (c) => c.r === 14)]],
    ]
    const d = [0, 1].map((k) => rows.reduce((a, r) => a + r[3][k], 0))
    this.tot = this.tot.map((x, k) => x + d[k])
    this.info()
    const over = Math.max(...this.tot) >= this.target && this.tot[0] !== this.tot[1]
    const win = over ? this.tot[0] > this.tot[1] : d[0] > d[1]
    await this.finish({
      title: over ? (win ? '你先到终点，赢下整场' : `${this.seats[1].name}先到终点`) : win ? '这局你占优' : `${this.seats[1].name}这局占优`, tone: win ? 'win' : 'lose', score: d[0] - d[1],
      sub: `总分 ${this.tot[0]} : ${this.tot[1]}`, head: ['项目', '你', this.seats[1].name], rows: [...rows.map((r) => r.slice(0, 3)), ['本局得分', d[0], d[1]]], next: over ? '再来一场' : '下一局',
    })
    if (over) this.tot = [0, 0]
  }
  tapCard(id) {
    // 点叠牌中的任意一张等于选中整叠
    const it = this.table.find((x) => x.cards.length > 1 && x.cards.some((c) => c.id === id))
    if (it && this.ui?.pick) { const on = !this.sel.has(it.cards[0].id); for (const c of it.cards) on ? this.sel.add(c.id) : this.sel.delete(c.id); this.sfx('tick'); this.tick(); return true }
    if (this.ui?.pick && this.seats[0].hand.some((c) => c.id === id)) for (const c of this.seats[0].hand) if (c.id !== id) this.sel.delete(c.id)
    return super.tapCard(id)
  }
  scene(L) { return this.sceneBase(L, { items: this.table }) }
  describe() { return ['卡西诺', `你的手牌 ${cardsText(this.seats[0].hand)}`, `桌面 ${this.table.map((x) => (x.val ? `[${cardsText(x.cards)} 叠成 ${x.val}，属于${x.owner === 0 ? '你' : '对手'}]` : cardText(x.cards[0]))).join(' ') || '空'}`, `比分 ${this.tot.join(':')}`, ...this.log.slice(-14)].join('\n') }
}
