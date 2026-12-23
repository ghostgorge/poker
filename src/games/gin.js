import { Game } from '../core/engine.js'
import { cardText, cardsText, low, makeDeck, without } from '../core/cards.js'
import { fan, seating, stack } from '../core/layout.js'
import { best, canLay, deadSum, dw, isMeld, layoffs, pickDiscard, sortMeld } from '../ai/meld.js'

export class Gin extends Game {
  async main() {
    this.makeSeats(2)
    this.target = +(this.opt.target || 100)
    let first = this.rng.int(2)
    for (;;) { first = await this.round(first) }
  }
  sortHand(s) {
    const b = best(s.hand)
    s.melds = b.melds.map(sortMeld).sort((x, y) => low(x[0]) - low(y[0]))
    s.dead = b.dead.slice().sort((x, y) => low(x) - low(y))
    s.sum = b.sum
    s.hand = [...s.melds.flat(), ...s.dead]
  }
  info() {
    this.hud = [{ k: '牌库', v: this.deck.length }, { k: '终点', v: `${this.target} 分` }]
    this.seats.forEach((s) => (s.info = `${s.score} 分`))
  }
  async round(first) {
    this.log = []
    this.deck = this.rng.shuffle(makeDeck())
    for (const s of this.seats) { s.hand = this.deck.splice(-10); s.took = []; s.threw = []; this.sortHand(s) }
    this.trash = [this.deck.pop()]
    this.reveal = false
    this.info()
    this.sfx('deal')
    this.tick()
    await this.sleep(1000)
    let i = first, end = null
    while (!end) { end = await this.turn(i); i = 1 - i }
    return this.settle(end)
  }
  async turn(i) {
    const s = this.seats[i], foe = this.seats[1 - i]
    if (this.deck.length <= 2) return { draw: true }
    const top = this.trash[this.trash.length - 1]
    const a = await this.choose(i, {
      title: `摸牌：牌库，或捡弃牌 ${cardText(top)}`, tapMap: { [this.deck[this.deck.length - 1].id]: 'stock', [top.id]: 'take' }, delay: 700,
      buttons: [{ id: 'take', label: `捡 ${cardText(top)}` }, { id: 'stock', label: '摸牌库', kind: 'primary' }],
    }, (lv) => {
      const now = s.sum
      const c = pickDiscard([...s.hand, top], { ban: top })
      const after = best(without([...s.hand, top], [c]))
      const useful = after.melds.some((m) => m.includes(top))
      const gain = now - after.sum
      const take = lv === 0 ? this.rng.chance(useful ? 0.7 : 0.15) : useful ? gain >= (lv === 2 ? 1 : 0) || after.sum <= 10 : lv === 2 && after.sum <= 10 && dw(top) <= 2 && now > 10
      return { id: take ? 'take' : 'stock', tip: take ? `捡 ${cardText(top)} 能组成组合` : `${cardText(top)} 帮助不大，摸牌库` }
    })
    let c
    if (a.id === 'take') { c = this.trash.pop(); s.took.push(c); this.note(`${s.name}捡了 ${cardText(c)}`) } else { c = this.deck.pop(); this.note(`${s.name}摸牌库`) }
    s.hand.push(c)
    this.newest = i === 0 ? c.id : null
    this.sfx('play')
    this.sortHand(s)
    this.info()
    this.tick()
    await this.sleep(260)
    const ban = a.id === 'take' ? c : null
    const after = (cs) => (cs.length === 1 ? best(without(s.hand, cs)).sum : 99)
    const b = await this.choose(i, {
      title: '弃一张牌', pick: { ids: new Set(s.hand.filter((x) => x !== ban).map((x) => x.id)), max: 1, cards: s.hand }, quick: 'drop', delay: 700,
      buttons: [
        { id: 'knock', label: (cs) => { const v = after(cs); return v === 0 ? 'Gin！' : v <= 10 ? `敲门（死木 ${v}）` : '敲门' }, ok: (cs) => after(cs) <= 10, why: () => '选中要弃的牌后，剩余死木不超过 10 才能敲门' },
        { id: 'drop', label: '弃牌', kind: 'primary' },
      ],
    }, (lv) => {
      const danger = lv === 2 ? (x) => {
        let d = 0
        for (const t of foe.took) if (foe.hand && (t.r === x.r || (t.s === x.s && Math.abs(low(t) - low(x)) <= 2))) d += 3.2
        for (const t of foe.threw) if (t.r === x.r || (t.s === x.s && Math.abs(low(t) - low(x)) === 1)) d -= 0.7
        return d
      } : undefined
      const x = lv === 0 && this.rng.chance(0.4) ? this.rng.pick(s.dead.filter((y) => y !== ban).length ? s.dead.filter((y) => y !== ban) : s.hand.filter((y) => y !== ban)) : pickDiscard(s.hand, { danger, potential: lv === 2 ? 1.1 : 0.7, ban })
      const v = best(without(s.hand, [x])).sum
      const turns = foe.threw.length
      const bar = lv === 0 ? 4 : lv === 1 ? 10 : turns < 7 ? 10 : turns < 10 ? 8 : 5
      return { id: v <= bar ? 'knock' : 'drop', cards: [x], tip: v <= bar ? `弃 ${cardText(x)} 后死木 ${v}，可以敲门` : `建议弃 ${cardText(x)}，弃后死木 ${v}` }
    })
    const x = b.cards[0]
    s.hand = without(s.hand, [x])
    s.threw.push(x)
    this.trash.push(x)
    this.newest = null
    this.sortHand(s)
    this.note(`${s.name}弃 ${cardText(x)}`)
    this.sfx('play')
    if (b.id === 'knock') { this.say(i, s.sum === 0 ? 'Gin！' : `敲门，死木 ${s.sum}`); return { by: i } }
    this.tick()
    await this.sleep(280)
    return null
  }
  async settle(e) {
    this.reveal = true
    if (e.draw) { this.tick(); await this.finish({ title: '牌库见底，本局作废', tone: 'draw', sub: '双方都不得分', score: 0 }); return this.rng.int(2) }
    const k = this.seats[e.by], o = this.seats[1 - e.by]
    this.sfx('flip')
    this.tick()
    await this.sleep(1300)
    let dead = o.dead, laid = []
    if (k.sum > 0) {
      const l = layoffs(o.dead, k.melds)
      dead = l.left
      laid = l.laid.map((q) => q.c)
      if (laid.length) { o.hand = without(o.hand, laid); o.dead = dead; k.melds = l.melds.map(sortMeld); k.hand = [...k.melds.flat(), ...k.dead]; this.flash(`${o.name}挂牌 ${cardsText(laid)}`); this.tick(); await this.sleep(1100) }
    }
    const od = deadSum(dead)
    let w, pts, why
    if (k.sum === 0) { w = k; pts = od + 25; why = `Gin：对手死木 ${od} + 奖励 25` }
    else if (od <= k.sum) { w = o; pts = k.sum - od + 25; why = `反敲：差 ${k.sum - od} + 奖励 25` }
    else { w = k; pts = od - k.sum; why = `死木 ${od} − ${k.sum}` }
    w.score += pts
    this.info()
    const over = w.score >= this.target
    const mine = w.i === 0
    await this.finish({
      title: over ? (mine ? `先到 ${this.target} 分，你赢了` : `${w.name}先到 ${this.target} 分`) : mine ? (k.sum === 0 && w === k ? '漂亮的 Gin' : w === o ? '反敲成功' : '敲门得分') : `${w.name}得分`, tone: mine ? 'win' : 'lose', score: mine ? pts : -pts,
      sub: why, head: ['玩家', '死木', '本局', '累计'], rows: this.seats.map((s) => [s.name, s === k ? k.sum : od, s === w ? `+${pts}` : 0, s.score]), next: over ? '再来一场' : '下一局',
    })
    if (over) this.seats.forEach((s) => (s.score = 0))
    return w.i
  }
  scene(L) {
    const cards = [], boxes = [], seat = seating(2, L)
    const me = this.seats[0], hy = L.H - L.ch - (L.small ? 12 : 20)
    cards.push(...this.meldRow(L, me, hy, true, 1))
    const op = this.seats[1], oy = seat[1].y + (L.small ? 30 : 42)
    if (this.reveal) cards.push(...this.meldRow(L, op, oy, true, 0.74))
    else cards.push(...fan(L, op.hand, { cx: seat[1].x, y: oy, up: false, s: 0.5, step: 0.3, minStep: 5, z: 20, maxW: L.W * 0.6 }))
    const cy = L.H * 0.44 - L.ch / 2, ids = this.ui?.tapMap || {}
    const d = stack((this.deck || []).slice(-14), L.W / 2 - L.cw * 1.15, cy, { z: 5 }), t = stack((this.trash || []).slice(-6), L.W / 2 + L.cw * 0.15, cy, { up: true, z: 5, dx: 1.5, dy: 0 })
    for (const e of [...d, ...t]) e.hot = !!ids[e.c.id]
    cards.push(...d, ...t)
    const hidden = (this.deck || []).slice(0, -14).concat((this.trash || []).slice(0, -6))
    cards.push(...stack(hidden, L.W / 2 - L.cw * 1.15, cy, { z: 1, fade: true }))
    boxes.push({ id: 'dw', kind: 'tag', x: L.W / 2, y: hy - 18 - L.ch * 0.0, text: `死木 ${me.sum ?? ''}`, hot: me.sum <= 10 })
    return { cards, boxes, seats: seat, barY: hy - (L.small ? 58 : 68) }
  }
  /** 已成组的牌聚在一起，组间留缝 */
  meldRow(L, s, y, up, sc) {
    const gs = [...(s.melds || []), ...(s.dead?.length ? [s.dead] : [])]
    const n = s.hand.length, w = L.cw * sc, max = Math.min(L.W - 20, L.cw * 10)
    const gap = Math.min(w * 0.32, 18)
    const step = Math.min(w * 0.72, (max - w - gap * (gs.length - 1)) / Math.max(1, n - 1))
    let x = L.W / 2 - (step * (n - 1) + w + gap * (gs.length - 1)) / 2
    const out = []
    gs.forEach((g, k) => {
      for (const c of g) {
        const sel = this.sel.has(c.id)
        out.push({ c, x, y: y - (sel ? L.ch * 0.17 : 0) - (k < (s.melds?.length || 0) ? 6 : 0), up, z: 200 + out.length, s: sc, rot: 0, sel, hot: !!this.ui?.pick?.ids.has(c.id), hl: c.id === this.newest, dim: false })
        x += step
      }
      x += gap
    })
    return out
  }
  describe() {
    const m = this.seats[0]
    return ['金拉米', `你的组合：${m.melds.map(cardsText).join(' | ') || '无'}；散牌：${cardsText(m.dead)}（死木 ${m.sum}）`, `弃牌堆顶：${cardsText(this.trash.slice(-1)) || '空'}，牌库剩 ${this.deck.length}`, `对手捡过：${cardsText(this.seats[1].took) || '无'}；弃过：${cardsText(this.seats[1].threw) || '无'}`, `比分 ${this.seats[0].score}:${this.seats[1].score}`, ...this.log.slice(-14)].join('\n')
  }
}

/** 拉米：组合直接摊到桌上，谁都能往上加 */
export class Rummy extends Game {
  async main() {
    this.makeSeats(+(this.opt.players || 3))
    this.target = +(this.opt.target || 100)
    let first = this.rng.int(this.seats.length)
    for (;;) first = await this.round(first)
  }
  info() { this.hud = [{ k: '牌库', v: this.deck.length }, { k: '终点', v: `${this.target} 分` }]; this.seats.forEach((s) => (s.info = `${s.score} 分`)) }
  sortHand(s) { const b = best(s.hand); s.melds = b.melds.map(sortMeld); s.dead = b.dead.slice().sort((x, y) => low(x) - low(y)); s.sum = b.sum; s.hand = [...s.melds.flat(), ...s.dead] }
  async round(first) {
    const n = this.seats.length
    this.log = []
    this.deck = this.rng.shuffle(makeDeck())
    for (const s of this.seats) { s.hand = this.deck.splice(-(n === 2 ? 10 : 7)); s.took = []; this.sortHand(s) }
    this.trash = [this.deck.pop()]
    this.melds = []
    this.reveal = false
    this.info()
    this.sfx('deal')
    this.tick()
    await this.sleep(1000)
    let i = first, w = -1
    for (let t = 0; t < 400; t++) {
      await this.turn(i)
      if (!this.seats[i].hand.length) { w = i; break }
      i = (i + 1) % n
    }
    this.reveal = true
    this.sfx('flip')
    this.tick()
    await this.sleep(1200)
    if (w < 0) w = this.seats.reduce((a, s) => (deadSum(s.hand) < deadSum(this.seats[a].hand) ? s.i : a), 0)
    const pts = this.seats.reduce((a, s) => a + (s.i === w ? 0 : deadSum(s.hand)), 0)
    this.seats[w].score += pts
    this.info()
    const over = this.seats[w].score >= this.target
    await this.finish({
      title: over ? (w === 0 ? `先到 ${this.target} 分，你赢了` : `${this.seats[w].name}赢下整场`) : w === 0 ? '你先出完' : `${this.seats[w].name}先出完`, tone: w === 0 ? 'win' : 'lose', score: w === 0 ? pts : -deadSum(this.seats[0].hand),
      sub: '赢家得到其他人手里剩余的点数', head: ['玩家', '剩余点数', '本局', '累计'], rows: this.seats.map((s) => [s.name, deadSum(s.hand), s.i === w ? `+${pts}` : 0, s.score]), next: over ? '再来一场' : '下一局',
    })
    if (over) this.seats.forEach((s) => (s.score = 0))
    return w
  }
  target_(c) { return !c.id ? -1 : this.melds.findIndex((m) => canLay(c, m)) }
  /** 下家捡过什么，就别喂相邻或同点的牌 */
  feeds(i, y) {
    const nx = this.seats[(i + 1) % this.seats.length]
    let d = 0
    for (const t of nx.took || []) if (t.r === y.r || (t.s === y.s && Math.abs(low(t) - low(y)) <= 2)) d += 2.5
    return d
  }
  async turn(i) {
    const s = this.seats[i]
    if (!this.deck.length) { const top = this.trash.pop(); this.deck = this.rng.shuffle(this.trash); this.trash = [top] }
    const top = this.trash[this.trash.length - 1]
    if (!this.deck.length) return
    const a = await this.choose(i, {
      title: `摸牌：牌库，或捡 ${cardText(top)}`, tapMap: { [this.deck[this.deck.length - 1].id]: 'stock', [top.id]: 'take' }, delay: 600,
      buttons: [{ id: 'take', label: `捡 ${cardText(top)}` }, { id: 'stock', label: '摸牌库', kind: 'primary' }],
    }, (lv) => {
      const b = best([...s.hand, top])
      const ok = b.melds.some((m) => m.includes(top)) || (lv === 2 && this.target_(top) >= 0 && s.hand.length <= 3)
      return { id: ok && !(lv === 0 && this.rng.chance(0.4)) ? 'take' : 'stock', tip: ok ? `捡 ${cardText(top)} 能成组` : '这张用处不大，摸牌库' }
    })
    const c = a.id === 'take' ? this.trash.pop() : this.deck.pop()
    if (a.id === 'take') s.took.push(c)
    const ban = a.id === 'take' ? c : null
    s.hand.push(c)
    this.newest = i === 0 ? c.id : null
    this.note(`${s.name}${a.id === 'take' ? `捡 ${cardText(c)}` : '摸牌库'}`)
    this.sortHand(s)
    this.sfx('play')
    this.info()
    this.tick()
    await this.sleep(240)
    for (;;) {
      const b = await this.choose(i, {
        title: '可以摊组合、挂牌，最后弃一张', pick: { ids: new Set(s.hand.map((x) => x.id)), max: 13, cards: s.hand }, delay: 650, sweep: true,
        buttons: [
          { id: 'meld', label: '摊组合', ok: (cs) => !!isMeld(cs), why: () => '选 3 张以上同点牌，或同花色连续牌' },
          { id: 'lay', label: '挂牌', ok: (cs) => cs.length === 1 && this.target_(cs[0]) >= 0, why: () => '选一张能接到桌上组合的牌' },
          { id: 'drop', label: '弃牌', kind: 'primary', ok: (cs) => cs.length === 1 && (cs[0] !== ban || s.hand.length === 1), why: (cs) => (cs[0] === ban ? '刚捡的牌不能马上弃掉' : '选一张要弃的牌') },
        ],
      }, (lv) => {
        const hold = lv === 0 && this.rng.chance(0.25)
        if (s.melds.length && !hold) return { id: 'meld', cards: s.melds[0], tip: '先把成组的牌摊出去' }
        if (!hold) for (const x of s.dead) if (this.target_(x) >= 0) return { id: 'lay', cards: [x], tip: `${cardText(x)} 可以挂到桌上` }
        const x = s.hand.length === 1 ? s.hand[0] : lv === 0 && this.rng.chance(0.4) ? this.rng.pick(s.hand.filter((y) => y !== ban)) : pickDiscard(s.hand, { potential: lv === 2 ? 1 : 0.3, ban, danger: lv === 2 ? (y) => this.feeds(i, y) : undefined })
        return { id: 'drop', cards: [x], tip: `建议弃 ${cardText(x)}` }
      })
      const cs = b.cards
      if (b.id === 'drop') { s.hand = without(s.hand, cs); this.trash.push(cs[0]); this.note(`${s.name}弃 ${cardText(cs[0])}`) }
      else if (b.id === 'meld') { s.hand = without(s.hand, cs); this.melds.push(sortMeld(cs)); this.note(`${s.name}摊出 ${cardsText(cs)}`) }
      else { const k = this.target_(cs[0]); s.hand = without(s.hand, cs); this.melds[k] = sortMeld([...this.melds[k], cs[0]]); this.note(`${s.name}挂上 ${cardText(cs[0])}`) }
      this.newest = null
      this.sortHand(s)
      this.sfx('play')
      this.tick()
      await this.sleep(300)
      if (b.id === 'drop' || !s.hand.length) return
    }
  }
  scene(L) {
    const n = this.seats.length, seat = seating(n, L), cards = [], boxes = []
    const me = this.seats[0], hy = L.H - L.ch - (L.small ? 12 : 20)
    cards.push(...Gin.prototype.meldRow.call(this, L, me, hy, true, 1))
    for (let i = 1; i < n; i++) cards.push(...fan(L, this.seats[i].hand, { cx: this.reveal ? Math.max(70, Math.min(L.W - 70, seat[i].x)) : seat[i].x, y: seat[i].y + (L.small ? 30 : 40), up: this.reveal, s: this.reveal ? 0.55 : 0.44, step: 0.3, minStep: 5, z: 20, maxW: this.reveal ? 130 : 90 }))
    // 牌库与弃牌在中部左侧，桌面组合在右侧流式排布
    const top = L.portrait ? L.H * 0.27 : L.H * 0.2
    const px = L.portrait ? L.W / 2 - L.cw * 1.1 : L.W * 0.2 + 30
    const ids = this.ui?.tapMap || {}
    const d = stack((this.deck || []).slice(-10), px, top, { z: 5 }), t = stack((this.trash || []).slice(-4), px + L.cw * 1.2, top, { up: true, z: 5 })
    for (const e of [...d, ...t]) e.hot = !!ids[e.c.id]
    cards.push(...d, ...t, ...stack((this.deck || []).slice(0, -10).concat((this.trash || []).slice(0, -4)), px, top, { fade: true, z: 1 }))
    const sc = L.small ? 0.62 : 0.66, w = L.cw * sc, st = w * 0.42, h = L.ch * sc
    const x0 = L.portrait ? 12 : px + L.cw * 2.6, x1 = L.portrait ? L.W - 12 : L.W * 0.8
    let x = x0, y = L.portrait ? top + L.ch + 12 : top - 6
    for (const [k, m] of (this.melds || []).entries()) {
      const mw = st * (m.length - 1) + w
      if (x + mw > x1 && x > x0) { x = x0; y += h * 0.78 }
      m.forEach((c, j) => cards.push({ c, x: x + j * st, y, up: true, z: 30 + k * 14 + j, s: sc, rot: 0, hl: this.sel.size === 1 && this.target_(this.selected()[0] || {}) === k }))
      x += mw + 12
    }
    return { cards, boxes, seats: seat, barY: hy - (L.small ? 40 : 50) }
  }
  describe() { return ['拉米', `你的手牌 ${cardsText(this.seats[0].hand)}`, `桌上组合：${this.melds.map(cardsText).join(' | ') || '无'}`, `弃牌堆顶 ${cardsText(this.trash.slice(-1)) || '空'}，牌库 ${this.deck.length}`, ...this.seats.slice(1).map((s) => `${s.name}剩 ${s.hand.length} 张，${s.score} 分`), ...this.log.slice(-14)].join('\n') }
}
