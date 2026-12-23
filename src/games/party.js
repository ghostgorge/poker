import { Game } from '../core/engine.js'
import { cardsText, makeDeck, rankText, without } from '../core/cards.js'
import { fan, seating, stack } from '../core/layout.js'

// ———————————————— 抽王八 ————————————————
export class OldMaid extends Game {
  async main() {
    this.makeSeats(+(this.opt.players || 4))
    for (;;) await this.round()
  }
  info() { this.hud = [{ k: '王八', v: '小王' }, { k: '还在场', v: this.seats.filter((s) => s.hand.length).length }]; this.seats.forEach((s) => (s.info = s.hand.length ? `${s.hand.length} 张` : '已脱身')) }
  has(i) { return this.seats[i].hand.some((c) => c.s === 'J') }
  drop(s) {
    const by = {}
    for (const c of s.hand) (by[c.r] ||= []).push(c)
    const out = []
    for (const g of Object.values(by)) if (g.length >= 2) out.push(...g.slice(0, g.length - (g.length % 2)))
    s.hand = without(s.hand, out)
    this.pile.push(...out)
    return out
  }
  async round() {
    this.log = []
    this.pile = []
    this.mark = null
    this.reveal = false
    const deck = this.rng.shuffle([...makeDeck(), { id: 'J16.0', s: 'J', r: 16, d: 0 }])
    const n = this.seats.length
    this.seats.forEach((s) => { s.hand = deck.filter((_, k) => k % n === s.i); s.out = false; s.badge = ''; s.bubble = ''; s.mood = '' })
    this.sfx('deal')
    this.info()
    this.tick()
    await this.sleep(1300)
    for (const s of this.seats) { const o = this.drop(s); this.say(s.i, `打出 ${o.length / 2} 对`) ; this.rng.shuffle(s.hand) }
    this.sfx('sweep')
    this.info()
    this.tick()
    await this.sleep(1300)
    this.hush()
    let i = this.rng.int(n), done = 0
    const names = []
    for (;;) {
      const live = this.seats.filter((s) => s.hand.length)
      if (live.length <= 1) break
      if (!this.seats[i].hand.length) { i = (i + 1) % n; continue }
      let t = (i + 1) % n
      while (!this.seats[t].hand.length) t = (t + 1) % n
      await this.draw(i, t)
      for (const s of this.seats) if (!s.hand.length && !s.out) { s.out = true; names.push(s.i); s.badge = `第 ${++done} 个脱身`; this.say(s.i, '脱身啦', 'happy') }
      this.info()
      i = (i + 1) % n
    }
    const L = this.seats.find((s) => s.hand.length)
    L.badge = '王八'
    this.reveal = true
    this.say(L.i, '怎么是我', 'sad')
    this.sfx('flip')
    await this.sleep(1300)
    const me = L.i === 0
    await this.finish({ title: me ? '王八留在你手里' : `${L.name}抽到了王八`, tone: me ? 'lose' : names[0] === 0 ? 'win' : 'win', sub: me ? '下次多看看对手的表情' : `你第 ${names.indexOf(0) + 1} 个脱身`, score: me ? -1 : 1 })
  }
  /** 被摸到某张牌时的神情：难度越高越会装 */
  react(t, c) {
    const s = this.seats[t]
    if (s.human) return
    const honest = this.rng.chance([0.92, 0.7, 0.45][this.level])
    const isJ = c.s === 'J'
    if (this.has(t)) {
      const glad = isJ === honest
      s.mood = glad ? 'happy' : 'nervous'
      s.bubble = glad ? this.rng.pick(['就它就它', '拿走拿走', '好眼光']) : this.rng.pick(['别……别拿那张', '嗯……', '换一张吧'])
    } else { s.mood = this.rng.chance(0.75) ? 'calm' : this.rng.pick(['happy', 'nervous']); s.bubble = this.rng.pick(['随便抽', '都一样', '请便']) }
  }
  async draw(i, t) {
    const s = this.seats[i], T = this.seats[t]
    const a = await this.choose(i, {
      title: `从${T.name}手里抽一张。点牌看反应，再点一次确认`, pick: { ids: new Set(T.hand.map((c) => c.id)), max: 1, cards: T.hand }, quick: 'draw', delay: 1000,
      buttons: [{ id: 'draw', label: '就抽这张', kind: 'primary' }], onSel: (cs) => { if (cs[0]) this.react(t, cs[0]) }, from: t,
    }, (lv) => {
      // 没人知道哪张是王八。困难会避开你刚抽进来、插在最边上的那张（大家都看得见）；电脑抽完会洗牌，所以对电脑没有这条线索
      let pool = T.hand
      if (lv === 2 && T.human && T.fresh && pool.length > 1) pool = pool.filter((c) => c !== T.fresh)
      return { id: 'draw', cards: [this.rng.pick(pool)], tip: '没有必胜法，留意对方的表情' }
    })
    const c = a.cards[0]
    T.bubble = ''
    T.mood = ''
    T.hand = without(T.hand, [c])
    const k = s.human ? s.hand.length : this.rng.int(s.hand.length + 1)
    s.hand = [...s.hand.slice(0, k), c, ...s.hand.slice(k)]
    s.fresh = c
    this.mark = i === 0 || t === 0 ? c.id : null
    this.note(i === 0 ? `你从${T.name}抽到 ${cardsText([c])}` : t === 0 ? `${s.name}从你手里抽走 ${cardsText([c])}` : `${s.name}从${T.name}手里抽了一张`)
    this.sfx('play')
    if (c.s === 'J' && i === 0) { this.flash('你抽到了王八，别露馅'); this.sfx('lose') }
    this.tick()
    await this.sleep(650)
    const o = this.drop(s)
    if (o.length) { this.note(`${s.name}打出 ${cardsText(o)}`); this.sfx('sweep') }
    if (!s.human) this.rng.shuffle(s.hand)
    this.mark = null
    this.info()
    this.tick()
    await this.sleep(420)
    this.hush()
  }
  scene(L) {
    const n = this.seats.length, seat = seating(n, L), cards = []
    const hy = L.H - L.ch - (L.small ? 12 : 20), ids = this.ui?.pick?.ids
    const hand = this.seats[0].hand
    cards.push(...fan(L, hand, { y: hy, z: 200, step: 0.72, hl: this.mark ? new Set([this.mark]) : undefined, rows: L.portrait && hand.length > 10 ? 2 : 1, maxW: Math.min(L.W - 20, L.cw * 9.5) }))
    let barY = hy - (L.small ? 40 : 48)
    for (let i = 1; i < n; i++) {
      const h = this.seats[i].hand, mine = this.ui?.from === i
      if (mine) cards.push(...fan(L, h, { cx: L.W / 2, y: L.H * 0.44 - L.ch / 2, up: false, z: 120, step: 0.66, hot: ids, sel: this.sel, maxW: L.W - 24 }))
      else cards.push(...fan(L, h, { cx: seat[i].x, y: seat[i].y + (L.small ? 30 : 42), up: this.reveal, s: 0.44, step: 0.4, minStep: 5, maxW: L.small ? 66 : 110, z: 20 }))
    }
    cards.push(...stack(this.pile || [], L.W / 2 - L.cw / 2, L.H * 0.36, { up: true, s: 0.7, z: 1, dx: 0.4, dy: 0.2, fade: !!this.ui?.from }))
    return { cards, boxes: [], seats: seat, barY }
  }
  describe() { return ['抽王八，小王是王八，最后拿着它的人输', `你的手牌 ${cardsText(this.seats[0].hand)}`, ...this.seats.slice(1).map((s) => `${s.name} ${s.hand.length} 张`), ...this.log.slice(-10)].join('\n') }
}

// ———————————————— 接竹竿 ————————————————
export class Bamboo extends Game {
  async main() {
    this.makeSeats(+(this.opt.players || 2))
    for (;;) await this.round()
  }
  info() { this.hud = [{ k: '竹竿', v: `${this.row.length} 节` }]; this.seats.forEach((s) => (s.info = `${s.hand.length} 张`)) }
  async round() {
    const n = this.seats.length
    this.log = []
    this.row = []
    const deck = this.rng.shuffle(makeDeck())
    this.seats.forEach((s) => { s.hand = deck.slice(Math.floor((52 / n) * s.i), Math.floor((52 / n) * (s.i + 1))); s.badge = ''; s.bubble = '' })
    this.sfx('deal')
    this.info()
    this.tick()
    await this.sleep(1000)
    let i = this.rng.int(n), flips = 0
    while (this.seats.filter((s) => s.hand.length).length > 1 && flips < 600) {
      const s = this.seats[i]
      if (!s.hand.length) { i = (i + 1) % n; continue }
      flips++
      const top = s.hand[s.hand.length - 1]
      await this.choose(i, { title: '翻开你最上面的一张', tapMap: { [top.id]: 'flip' }, buttons: [{ id: 'flip', label: '翻牌', kind: 'primary' }], delay: 480 }, () => ({ id: 'flip', tip: '全凭手气，翻吧' }))
      const c = s.hand.pop()
      const k = this.row.findIndex((x) => x.r === c.r)
      this.row.push(c)
      this.sfx('play')
      this.mark = k >= 0 ? new Set(this.row.slice(k).map((x) => x.id)) : null
      this.info()
      this.tick()
      await this.sleep(k >= 0 ? 850 : 200)
      if (k >= 0) {
        const got = this.row.splice(k)
        s.hand.unshift(...got.reverse())
        this.mark = null
        this.note(`${s.name}用 ${rankText(c.r)} 收走 ${got.length} 张`)
        this.say(i, `收 ${got.length} 张`)
        this.sfx('sweep')
        this.info()
        this.tick()
        await this.sleep(420)
        s.bubble = ''
        continue // 收牌者接着翻
      }
      if (!s.hand.length) { s.badge = '出局'; this.tick() }
      i = (i + 1) % n
    }
    const w = this.seats.reduce((a, b) => (b.hand.length > a.hand.length ? b : a))
    await this.finish({ title: w.i === 0 ? '竹竿全归你了' : `${w.name}收光了竹竿`, tone: w.i === 0 ? 'win' : 'lose', sub: `一共翻了 ${flips} 张`, score: w.i === 0 ? 1 : -1 })
  }
  scene(L) {
    const n = this.seats.length, seat = seating(n, L), cards = []
    const hy = L.H - L.ch - (L.small ? 12 : 20), ids = this.ui?.tapMap || {}
    this.seats.forEach((s, i) => { const f = stack(s.hand, i ? seat[i].x - L.cw * 0.25 : L.W / 2 - L.cw / 2, i ? seat[i].y + (L.small ? 28 : 42) : hy, { s: i ? 0.5 : 1, z: i ? 10 : 100, dy: 0.6 }); for (const e of f) e.hot = !!ids[e.c.id]; cards.push(...f) })
    // 竹竿蛇形排开
    const r = this.row || [], per = Math.max(6, Math.floor((L.W * (L.portrait ? 0.92 : 0.66) - L.cw) / (L.cw * 0.42)) + 1)
    const rows = Math.max(1, Math.ceil(r.length / per)), sc = rows > 2 ? 0.8 : 0.95
    const st = L.cw * 0.42, w = st * (Math.min(per, Math.max(r.length, 1)) - 1) + L.cw * sc
    const y0 = L.H * 0.42 - ((rows - 1) * L.ch * sc * 0.7 + L.ch * sc) / 2
    r.forEach((c, k) => { const row = Math.floor(k / per); cards.push({ c, x: L.W / 2 - w / 2 + (k % per) * st, y: y0 + row * L.ch * sc * 0.7, up: true, z: 30 + k, s: sc, rot: 0, hl: !!this.mark?.has(c.id) }) })
    return { cards, boxes: [], seats: seat, barY: hy - (L.small ? 34 : 40) }
  }
  describe() { return `接竹竿，纯运气。竹竿：${cardsText(this.row)}。${this.seats.map((s) => `${s.name} ${s.hand.length} 张`).join('，')}` }
}

// ———————————————— 吹牛 ————————————————
const SEQ = [14, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]
export class Cheat extends Game {
  async main() {
    this.makeSeats(+(this.opt.players || 4))
    for (;;) await this.round()
  }
  info() { this.hud = [{ k: '该报', v: rankText(SEQ[this.k % 13]), hot: true }, { k: '桌上', v: `${this.pile.length} 张` }]; this.seats.forEach((s) => (s.info = `${s.hand.length} 张`)) }
  sort(s) { s.hand.sort((a, b) => SEQ.indexOf(a.r) - SEQ.indexOf(b.r) || (a.s < b.s ? -1 : 1)) }
  async round() {
    const n = this.seats.length
    this.log = []
    this.pile = []
    this.claim = null
    this.k = 0
    const deck = this.rng.shuffle(makeDeck())
    this.seats.forEach((s) => { s.hand = deck.filter((_, x) => x % n === s.i); s.lies = 0; s.caught = 0; s.shown = 0; s.bubble = ''; this.sort(s) })
    this.sfx('deal')
    this.info()
    this.tick()
    await this.sleep(1100)
    let i = this.rng.int(n), w = -1
    for (let t = 0; t < 900; t++) {
      const r = SEQ[this.k % 13]
      this.info()
      const cs = await this.playOne(i, r)
      const caller = await this.doubt(i, cs, r)
      if (caller >= 0) await this.check(i, cs, r, caller)
      this.last = null
      if (!this.seats[i].hand.length) { w = i; break }
      this.k++
      i = (i + 1) % n
    }
    if (w < 0) w = this.seats.reduce((a, s) => (s.hand.length < this.seats[a].hand.length ? s.i : a), 0)
    await this.finish({ title: w === 0 ? '你把牌全吹出去了' : `${this.seats[w].name}先出完`, tone: w === 0 ? 'win' : 'lose', sub: '撒谎次数揭晓', head: ['玩家', '撒谎', '被抓', '剩牌'], rows: this.seats.map((s) => [s.name, s.lies, s.caught, s.hand.length]), score: w === 0 ? 1 : -1 })
  }
  async playOne(i, r) {
    const s = this.seats[i]
    const a = await this.choose(i, {
      title: `轮到你报 ${rankText(r)}：选 1–4 张扣着打出，真假随你`, pick: { ids: new Set(s.hand.map((c) => c.id)), max: 4, cards: s.hand }, delay: 900,
      buttons: [{ id: 'play', kind: 'primary', label: (cs) => (cs.length ? `报“${cs.length} 张 ${rankText(r)}”${cs.every((c) => c.r === r) ? '' : '（吹牛）'}` : '选牌') }],
    }, (lv) => {
      const have = s.hand.filter((c) => c.r === r)
      // 用得最晚的牌最适合拿来充数
      const wait = (c) => { let d = 0, q = this.k; const n = this.seats.length; do { q += n; d++ } while (SEQ[q % 13] !== c.r && d < 14); return d }
      const junk = s.hand.filter((c) => c.r !== r).sort((x, y) => wait(y) - wait(x))
      if (have.length) {
        const pad = lv === 2 ? (this.pile.length < 5 && have.length === 1 ? 0.3 : 0) : lv === 1 ? 0.12 : 0.3
        const cs = junk.length && have.length < 4 && s.hand.length > have.length && this.rng.chance(pad) ? [...have, junk[0]] : have
        return { id: 'play', cards: cs, tip: '手里有，老实报就好' }
      }
      const m = lv === 0 ? 1 + this.rng.int(3) : this.rng.chance(0.3) && s.hand.length > 3 ? 2 : 1
      return { id: 'play', cards: junk.slice(0, Math.min(m, junk.length)), tip: '手里没有这个点，只能少报一点混过去' }
    })
    const cs = a.cards
    s.hand = without(s.hand, cs)
    this.pile.push(...cs)
    this.last = { by: i, cs, up: false }
    if (cs.some((c) => c.r !== r)) s.lies++
    s.bubble = `${cs.length} 张 ${rankText(r)}`
    this.note(`${s.name}报：${cs.length} 张 ${rankText(r)}`)
    this.sfx('play')
    this.info()
    this.tick()
    await this.sleep(500)
    return cs
  }
  async doubt(i, cs, r) {
    const n = this.seats.length
    for (let k = 1; k < n; k++) {
      const j = (i + k) % n, me = this.seats[j]
      const own = me.hand.filter((c) => c.r === r).length
      const a = await this.choose(j, {
        title: `${this.seats[i].name}说是 ${cs.length} 张 ${rankText(r)}（你手里有 ${own} 张），信吗？`, delay: 330,
        buttons: [{ id: 'ok', label: '信，放过', kind: '' }, { id: 'no', label: '不信！', kind: 'primary' }],
      }, (lv) => {
        if (own + cs.length > 4) return { id: lv === 0 && this.rng.chance(0.3) ? 'ok' : 'no', tip: `你有 ${own} 张，他不可能有 ${cs.length} 张` }
        const left = this.seats[i].hand.length
        if (!left) return { id: lv === 0 && this.rng.chance(0.5) ? 'ok' : 'no', tip: '他要出完了，必须查' }
        if (lv === 0) return { id: this.rng.chance(0.12) ? 'no' : 'ok' }
        // 贝叶斯估计：真话 = 手里恰好这么多张；假话多半只敢报一两张
        const out = 4 - own, unk = 52 - me.hand.length, h = left + cs.length
        const p = Math.min(1, h / unk), have = (x) => (x > out ? 0 : binom(out, x) * p ** x * (1 - p) ** (out - x))
        const truth = have(cs.length), bluff = have(0) * [0, 0.72, 0.24, 0.04, 0][cs.length] || 0
        const lie = bluff / (truth + bluff || 1)
        // 质疑成功好处由所有人分享，失败代价自己扛，所以只在代价小或对手快走完时出手
        const near = left <= 3 ? 0.18 : 0
        const go = lv === 2 ? lie + near > 0.6 + this.pile.length * 0.03 && left < me.hand.length + 3 : lie > 0.55 && this.rng.chance(0.2)
        return { id: go ? 'no' : 'ok', tip: `按牌面估算，他吹牛的可能约 ${Math.round(lie * 100)}%` }
      })
      if (a.id === 'no') return j
    }
    return -1
  }
  async check(i, cs, r, j) {
    const s = this.seats[i], c = this.seats[j]
    this.say(j, '不信！', 'happy')
    this.last.up = true
    this.sfx('flip')
    this.tick()
    await this.sleep(1300)
    const lie = cs.some((x) => x.r !== r)
    const t = lie ? s : c
    if (lie) s.caught++
    this.flash(lie ? `${s.name}在吹牛，收回 ${this.pile.length} 张` : `是真的，${c.name}收走 ${this.pile.length} 张`)
    this.note(`${c.name}不信，翻开 ${cardsText(cs)}：${lie ? '吹牛' : '真话'}，${t.name}收走 ${this.pile.length} 张`)
    t.mood = 'sad'
    t.hand.push(...this.pile)
    this.sort(t)
    this.pile = []
    this.last = null
    this.sfx('sweep')
    this.info()
    this.tick()
    await this.sleep(1000)
    this.hush()
    this.tick()
  }
  scene(L) {
    const n = this.seats.length, seat = seating(n, L), cards = []
    const hy = L.H - L.ch - (L.small ? 12 : 20), hand = this.seats[0].hand
    const rows = hand.length > (L.portrait ? 13 : 22) ? 2 : 1
    const f = fan(L, hand, { y: hy, z: 200, rows, step: 0.56, hot: this.ui?.pick?.ids, sel: this.sel, maxW: Math.min(L.W - 20, L.cw * 10.5) })
    cards.push(...f)
    for (let i = 1; i < n; i++) cards.push(...fan(L, this.seats[i].hand, { cx: seat[i].x, y: seat[i].y + (L.small ? 30 : 42), up: false, s: 0.42, step: 0.3, minStep: 3, maxW: L.small ? 66 : 104, z: 20 }))
    const l = this.last, lay = new Set(l?.cs || [])
    const base = (this.pile || []).filter((c) => !lay.has(c)), cy = L.H * 0.4
    base.forEach((c, k) => cards.push({ c, x: L.W / 2 - L.cw / 2 + ((k * 37) % 23) - 11, y: cy - L.ch / 2 + ((k * 53) % 19) - 9, up: false, z: 30 + k, s: 0.86, rot: ((k * 47) % 40) - 20 }))
    if (l) cards.push(...fan(L, l.cs, { cx: L.W / 2, y: cy - L.ch * 0.3, up: l.up, z: 120, step: l.up ? 0.9 : 0.4 }))
    const top = f.length ? Math.min(...f.map((e) => e.y)) : hy
    return { cards, boxes: [], seats: seat, barY: top - (L.small ? 34 : 40) }
  }
  describe() { return ['吹牛（说谎）', `该报 ${rankText(SEQ[this.k % 13])}，桌上 ${this.pile.length} 张`, `你的手牌 ${cardsText(this.seats[0].hand)}`, ...this.seats.slice(1).map((s) => `${s.name} ${s.hand.length} 张，被抓 ${s.caught} 次`), ...this.log.slice(-14)].join('\n') }
}
const binom = (n, k) => { let r = 1; for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1); return r }
