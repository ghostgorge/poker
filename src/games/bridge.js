import { SUIT_CH } from '../core/cards.js'
import { trumpPolicy } from '../ai/trick-ai.js'
import { bridgeScore, chooseCall, evaluate, lvl, mk, str } from '../ai/bridge-bid.js'
import { TrickGame } from './trick.js'

const SN = ['C', 'D', 'H', 'S', 'N']
export const callText = (b) => (b === 0 ? '不叫' : b === 'X' ? '加倍' : b === 'XX' ? '再加倍' : `${lvl(b)}${SN[str(b)] === 'N' ? 'NT' : SUIT_CH[SN[str(b)]]}`)
const DIR = ['南', '东', '北', '西']

export class Bridge extends TrickGame {
  policy = trumpPolicy
  payoff = (me) => (t) => {
    const d = this.declarer, need = this.contract.level + 6
    const got = this.seats[d].tricks + this.seats[(d + 2) % 4].tricks + t[d] + t[(d + 2) % 4]
    const v = got * 0.25 + (got >= need ? 3 : 0)
    return me % 2 === d % 2 ? v : -v
  }
  /** 叫牌阶段在桌面中央列出叫牌过程 */
  extra(L, seat, { cy }) {
    if (!this.calls || this.dummy >= 0 || this.seats[0].hand.length < 13) return {}
    const pre = Array(this.dealer).fill('')
    return { boxes: [{ id: 'auc', kind: 'auction', x: L.W / 2, y: cy - (L.small ? 30 : 10), head: ['你', ...this.seats.slice(1).map((s) => s.name)], data: [...pre, ...this.calls.map(callText)] }] }
  }
  // 你是庄家一方时，由你同时打两手牌
  controller(i) {
    if (this.declarer < 0) return i
    if (this.declarer % 2 === 0 && i % 2 === 0) return 0
    return i === this.dummy ? this.declarer : i
  }
  sees = (i) => (this.declarer >= 0 && i % 2 === this.declarer % 2 && this.dummy >= 0 && this.seats[0].hand.length < 14 ? [this.dummy === i ? this.declarer : this.dummy] : [])
  async main() {
    this.makeSeats(4)
    this.pt = [0, 0]
    this.board = 0
    for (;;) await this.round(this.board++)
  }
  info() {
    const c = this.contract
    this.hud = [
      { k: '定约', v: c ? `${callText(mk(c.level, c.strain))}${c.dbl === 1 ? ' 加倍' : c.dbl === 2 ? ' 再加倍' : ''} ${DIR[this.declarer]}` : '叫牌中', hot: !!c },
      { k: '局况', v: this.vul === 0 ? '双方无局' : this.vul === 3 ? '双方有局' : this.vul === 1 ? '南北有局' : '东西有局' },
    ]
    if (c) { const got = this.seats[this.declarer].tricks + this.seats[this.dummy].tricks; this.hud.push({ k: '庄方得墩', v: `${got}/${c.level + 6}` }) }
    this.hud.push({ k: '总分', v: `${this.pt[0]} : ${this.pt[1]}` })
    this.seats.forEach((s, i) => (s.info = `${DIR[i]} · ${s.tricks} 墩`))
  }
  async round(b) {
    const dealer = b % 4
    this.vul = [0, 1, 2, 3][b % 4]
    this.contract = null
    this.declarer = this.dummy = -1
    this.trump = -1
    this.calls = []
    this.dealer = dealer
    this.deal()
    this.info()
    this.tick()
    await this.sleep(1000)
    const c = await this.auction(dealer)
    if (!c) { this.flash('四家都不叫，重新发牌'); await this.sleep(1000); return }
    this.contract = c
    this.declarer = c.by
    this.dummy = (c.by + 2) % 4
    this.drawer = c.by % 2
    this.trump = c.strain === 4 ? -1 : c.strain
    // 将牌放在最左边，便于查看
    if (this.trump >= 0) for (const s of this.seats) { const T = SN[c.strain]; s.hand.sort((x, y) => (y.s === T) - (x.s === T)) }
    this.seats.forEach((s, i) => (s.badge = i === this.declarer ? '庄家' : i === this.dummy ? '明手' : ''))
    this.info()
    this.note(`定约 ${callText(mk(c.level, c.strain))}，庄家 ${this.seats[c.by].name}`)
    this.flash(`${this.seats[c.by].name}主打 ${callText(mk(c.level, c.strain))}，需要 ${c.level + 6} 墩`)
    await this.sleep(1300)
    this.hush()
    let i = (c.by + 1) % 4
    this.cardsDown = false
    while (this.seats.some((s) => s.hand.length)) i = await this.playTrick(i)
    const got = this.seats[this.declarer].tricks + this.seats[this.dummy].tricks
    const v = this.vul === 3 || (this.vul === 1 && c.by % 2 === 0) || (this.vul === 2 && c.by % 2 === 1)
    const s = bridgeScore({ ...c, tricks: got, vul: v })
    const mine = c.by % 2 === 0 ? s : -s
    this.pt[mine > 0 ? 0 : 1] += Math.abs(s)
    this.info()
    const diff = got - c.level - 6
    await this.finish({
      title: `${callText(mk(c.level, c.strain))} ${diff >= 0 ? `做成${diff ? `，超 ${diff} 墩` : ''}` : `宕 ${-diff}`}`, tone: mine > 0 ? 'win' : 'lose', score: mine,
      sub: `${this.seats[c.by].name}主打，拿到 ${got} 墩`, head: ['阵营', '得墩', '本副', '总分'],
      rows: [0, 1].map((k) => [k ? '东西（对方）' : '南北（我方）', this.seats[k].tricks + this.seats[k + 2].tricks, (k === 0) === mine > 0 ? `+${Math.abs(s)}` : 0, this.pt[k]]), next: '下一副',
    })
  }
  onCard() {
    if (!this.cardsDown && this.dummy >= 0) { this.cardsDown = true; this.open.add(this.dummy) }
  }
  onTrick() { this.info() }
  async auction(dealer) {
    let high = 0, by = -1, dbl = 0, passes = 0
    const first = {}
    for (let k = 0; ; k++) {
      const i = (dealer + k) % 4
      const canX = high && by % 2 !== i % 2 && dbl === 0
      const canXX = high && by % 2 === i % 2 && dbl === 1
      const a = await this.choose(i, {
        title: '叫牌', bidding: { min: high + 1, canX, canXX }, delay: 700, buttons: [],
      }, (lv) => {
        const b = chooseCall(this.seats[i].hand, this.calls, dealer, i, lv, this.rng)
        const okb = b === 0 || (b === 'X' ? canX : b === 'XX' ? canXX : b > high)
        const v = okb ? b : 0
        const e = evaluate(this.seats[i].hand)
        return { id: 'call', value: v, tip: `建议：${callText(v)}（你有 ${e.hcp} 个大牌点）` }
      })
      const b = a.value
      this.calls.push(b)
      this.say(i, callText(b))
      this.note(`${this.seats[i].name}（${DIR[i]}）叫 ${callText(b)}`)
      if (b === 0) passes++
      else {
        passes = 0
        if (b === 'X') dbl = 1
        else if (b === 'XX') dbl = 2
        else { high = b; by = i; dbl = 0; const key = `${i % 2}${str(b)}`; first[key] ??= i }
      }
      this.tick()
      await this.sleep(260)
      if (high && passes === 3) return { level: lvl(high), strain: str(high), dbl, by: first[`${by % 2}${str(high)}`] }
      if (!high && passes === 4) return null
    }
  }
  describe() {
    return `叫牌过程（从${DIR[this.dealer]}开始）：${this.calls.map(callText).join(' ')}\n${this.contract ? `定约：${callText(mk(this.contract.level, this.contract.strain))}，庄家${DIR[this.declarer]}` : '还在叫牌'}\n你坐南。\n${super.describe()}`
  }
}
