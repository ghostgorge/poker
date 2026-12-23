import { makeRng } from './rng.js'

export class Aborted extends Error {}

export const LEVELS = ['简单', '普通', '困难']
const BOTS = ['阿梅', '老周', '小满', '石头', '秋棠', '大鹏', '书珩', '九叔']

/**
 * 所有玩法的基类。一局牌写成一段顺序执行的异步流程：
 *   轮到真人时 await choose(...) 等界面回传动作；轮到电脑时同一个 choose 走 ai 函数。
 * 因此“提示”“托管”“无界面自动对局测试”对每种玩法都自动可用。
 */
export class Game {
  constructor(o = {}) {
    this.level = o.level ?? 1
    this.opt = o.options || {}
    this.rng = o.rng || makeRng(o.seed)
    this.speed = o.speed ?? 1
    this.headless = !!o.headless
    this.maxRounds = o.maxRounds ?? Infinity
    this.levels = o.levels || null // 测试用：给每个座位单独指定难度
    this.onTick = o.onTick || (() => {})
    this.onResult = o.onResult || (() => {})
    this.sfx = o.sfx || (() => {})
    this.memory = o.memory || {} // 跨局保存（筹码等）
    this.seats = []
    this.hud = []
    this.log = []
    this.ui = null
    this.sel = new Set()
    this.auto = false
    this.result = null
    this.toast = null
    this.dead = false
    this.version = 0
    this.rounds = 0
    this.waiters = new Set()
    this.thinking = -1
  }

  // —— 生命周期 ——
  async run() {
    try {
      await this.main()
    } catch (e) {
      if (!(e instanceof Aborted)) throw e
    }
  }
  kill() {
    this.dead = true
    for (const w of [...this.waiters]) w(new Aborted())
    this.waiters.clear()
  }
  tick() {
    this.version++
    this.onTick()
  }
  hold(setup) {
    if (this.dead) throw new Aborted()
    return new Promise((res, rej) => {
      const done = (fn) => (v) => { this.waiters.delete(fail); fn(v) }
      const fail = (e) => { this.waiters.delete(fail); rej(e) }
      this.waiters.add(fail)
      setup(done(res))
    })
  }
  async sleep(ms) {
    if (this.headless) return
    await this.hold((ok) => setTimeout(ok, ms / this.speed))
  }
  /** 在长计算中让出主线程，保持动画流畅 */
  async breathe() {
    if (this.headless) return
    await this.hold((ok) => setTimeout(ok, 0))
  }

  // —— 座位 ——
  makeSeats(n, names) {
    const bots = this.rng.shuffle([...BOTS])
    this.seats = Array.from({ length: n }, (_, i) => ({
      i, name: names?.[i] || (i === 0 ? '你' : bots[i - 1]), human: i === 0, hand: [], face: i === 0 ? -1 : BOTS.indexOf(bots[i - 1]),
      bubble: '', badge: '', info: '', score: 0, mood: '', out: false,
    }))
  }
  say(i, text, mood) {
    const s = this.seats[i]
    s.bubble = text
    if (mood !== undefined) s.mood = mood
    this.tick()
  }
  hush() { for (const s of this.seats) { s.bubble = ''; s.mood = '' } }
  note(text) {
    this.log.push(text)
    if (this.log.length > 400) this.log.shift()
  }
  flash(text) {
    this.toast = { text, k: (this.toast?.k || 0) + 1 }
    this.tick()
  }
  levelOf(i) { return this.levels ? this.levels[i] : this.level }

  // —— 决策 ——
  /**
   * spec: { title, pick:{ids,min,max}, buttons:[{id,label,kind,ok(cards)}], slider, quick, always }
   * ai(level) 返回 { id, cards?, value?, tip? }
   */
  async choose(i, spec, ai) {
    const human = this.seats[i]?.human && !this.headless
    if (!human || this.auto) {
      this.thinking = i
      this.tick()
      const t0 = Date.now()
      const lvl = human ? 2 : this.levelOf(i)
      const a = await ai(lvl)
      const min = spec.delay ?? 620
      await this.sleep(Math.max(60, min - (Date.now() - t0)))
      this.thinking = -1
      return a
    }
    return this.ask({ ...spec, ai, who: i })
  }
  async ask(spec) {
    this.sel.clear()
    this.thinking = spec.who ?? 0
    try {
      return await this.hold((ok) => {
        this.ui = { ...spec, value: spec.slider?.value, resolve: ok }
        this.tick()
      })
    } finally {
      this.ui = null
      this.thinking = -1
      this.sel.clear()
    }
  }
  selected() {
    if (!this.sel.size) return []
    const pool = this.ui?.pick?.cards || this.seats[this.ui?.who ?? 0]?.hand || []
    return pool.filter((c) => this.sel.has(c.id))
  }
  canPress(b) {
    if (!this.ui) return false
    const cs = this.selected()
    const p = this.ui.pick
    if (b.needs !== false && p && b.kind === 'primary' && (cs.length < (p.min ?? 1) || cs.length > (p.max ?? 99))) return false
    return b.ok ? !!b.ok(cs, this.ui.value) : true
  }
  press(id) {
    const ui = this.ui
    if (!ui) return
    const b = ui.buttons?.find((x) => x.id === id)
    if (b && !this.canPress(b)) { if (b.why) this.flash(b.why(this.selected())); return }
    ui.resolve({ id, cards: this.selected(), value: ui.value })
  }
  tapCard(id) {
    const ui = this.ui
    const p = ui?.pick
    if (!p || !p.ids.has(id)) return false
    if (this.sel.has(id)) {
      if (p.max === 1 && ui.quick) { this.press(ui.quick); return true }
      this.sel.delete(id)
    } else {
      if (p.max === 1) this.sel.clear()
      if (this.sel.size < (p.max ?? 99)) this.sel.add(id)
    }
    ui.onSel?.(this.selected())
    this.sfx('tick')
    this.tick()
    return true
  }
  async hint() {
    const ui = this.ui
    if (!ui?.ai) return null
    const a = await ui.ai(2)
    if (this.ui !== ui || !a) return null
    this.sel.clear()
    for (const c of a.cards || []) this.sel.add(c.id)
    ui.hl = a.id
    if (a.value !== undefined && ui.slider) ui.value = a.value
    ui.onSel?.(this.selected())
    const b = ui.buttons?.find((x) => x.id === a.id)
    this.toast = { text: a.tip || (b ? `建议：${typeof b.label === 'function' ? b.label(this.selected(), ui.value) : b.label}` : '已为你标出建议'), k: (this.toast?.k || 0) + 1 }
    this.tick()
    return a
  }
  async setAuto(on) {
    this.auto = on
    this.tick()
    if (on && this.result) return
    const ui = this.ui
    if (on && ui?.ai) {
      const a = await ui.ai(2)
      if (this.ui === ui && this.auto) ui.resolve(a)
    }
  }

  // —— 结算 ——
  /** r: { title, tone: win|lose|draw, sub, head, rows, next, score } */
  async finish(r) {
    this.rounds++
    this.result = r
    this.auto = false
    this.sfx(r.tone === 'win' ? 'win' : r.tone === 'lose' ? 'lose' : 'chip')
    if (!r.quiet) this.onResult({ tone: r.tone, score: r.score })
    this.tick()
    if (this.headless) {
      if (this.rounds >= this.maxRounds) throw new Aborted()
      this.result = null
      return
    }
    await this.hold((ok) => { this.nextRound = ok })
    this.result = null
    this.tick()
  }

  // —— 供界面读取，子类覆盖 ——
  scene() { return { cards: [], boxes: [], seats: [] } }
  /** 给大模型教练的局面文字描述，只含玩家看得见的信息 */
  describe() { return this.log.slice(-30).join('\n') }
}
