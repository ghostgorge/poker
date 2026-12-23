// 桥牌自然叫牌：把每个叫品翻译成“点力范围 + 花色长度”，再据此估算联手实力、选定约
// 叫品编码：0 = 不叫，1..35 = 阶数花色（1♣=1 … 7NT=35），'X' 加倍，'XX' 再加倍
export const STRAIN = ['C', 'D', 'H', 'S', 'N']
export const lvl = (b) => Math.floor((b - 1) / 5) + 1
export const str = (b) => (b - 1) % 5
export const mk = (l, s) => (l - 1) * 5 + s + 1
const HCP = { 14: 4, 13: 3, 12: 2, 11: 1 }

export function evaluate(hand) {
  const len = ['C', 'D', 'H', 'S'].map((s) => hand.filter((c) => c.s === s).length)
  const hcp = hand.reduce((a, c) => a + (HCP[c.r] || 0), 0)
  const qual = ['C', 'D', 'H', 'S'].map((s) => hand.filter((c) => c.s === s).reduce((a, c) => a + (HCP[c.r] || 0) + (c.r === 10 ? 0.5 : 0), 0))
  const bal = Math.min(...len) >= 2 && len.filter((x) => x === 2).length <= 1
  const long = len.reduce((a, x) => a + Math.max(0, x - 4), 0)
  const short = len.reduce((a, x) => a + (x === 0 ? 4 : x === 1 ? 2 : x === 2 ? 0.7 : 0), 0)
  const stop = len.map((n, i) => { const h = hand.filter((c) => c.s === STRAIN[i]).map((c) => c.r); return h.includes(14) || (h.includes(13) && n >= 2) || (h.includes(12) && n >= 3) || (h.includes(11) && n >= 4) })
  return { len, hcp, qual, bal, long, short, stop }
}

/** 从叫牌过程读出每家大致的牌力与长度（所有人都能推断的公开信息） */
export function readAuction(calls, dealer) {
  const I = [0, 1, 2, 3].map(() => ({ min: 0, max: 37, len: [0, 0, 0, 0], bids: 0, nt: false }))
  let high = 0, by = -1, opened = -1
  calls.forEach((b, k) => {
    const p = (dealer + k) % 4, me = I[p], pal = I[(p + 2) % 4]
    if (b === 'X' || b === 'XX') return
    if (b === 0) { if (me.bids === 0) me.max = Math.min(me.max, opened < 0 ? 11 : pal.bids && by === (p + 2) % 4 ? 5 : 14); return }
    const l = lvl(b), s = str(b)
    const min = (x) => (me.min = Math.max(me.min, x)), max = (x) => (me.max = Math.min(me.max, x))
    if (opened < 0) {
      if (s === 4) { min(l === 1 ? 15 : l === 2 ? 20 : 24); max(l === 1 ? 17 : l === 2 ? 22 : 27); me.nt = true; me.len = me.len.map((x) => Math.max(x, 2)) }
      else if (l === 1) { min(12); max(21); me.len[s] = Math.max(me.len[s], s >= 2 ? 5 : 3) }
      else if (l <= 3) { min(6); max(10); me.len[s] = l === 2 ? 6 : 7 } else { min(8); me.len[s] = 8 }
    } else if (pal.bids && me.bids === 0) {
      if (s === 4) { if (pal.nt) { min(l === 2 ? 8 : 10); max(l === 2 ? 9 : 16) } else { min([0, 6, 11, 13][l] ?? 16); max([0, 10, 12, 16][l] ?? 25) } me.nt = true }
      else if (pal.len[s] >= 3 && !pal.nt) { const j = l - lvlOf(high, s); min(j <= 0 ? 6 : j === 1 ? 10 : 12); max(j <= 0 ? 9 : j === 1 ? 12 : 16); me.len[s] = Math.max(me.len[s], pal.len[s] >= 5 ? 3 : 4) }
      else if (pal.nt) { if (l >= 3) min(10); else max(8); me.len[s] = Math.max(me.len[s], l >= 4 ? 6 : 5) }
      else { min(l === 1 ? 6 : 10); me.len[s] = Math.max(me.len[s], l === 1 ? 4 : 5) }
    } else if (me.bids === 0) {
      if (s === 4) { min(15); max(18); me.nt = true } else { min(l === 1 ? 8 : 11); max(16); me.len[s] = Math.max(me.len[s], l >= 3 ? 7 : 5) }
    } else {
      if (s < 4) { if (me.len[s] >= 3) { me.len[s] = Math.max(me.len[s], 6); if (l - lvlOf(high, s) > 0) min(16) } else me.len[s] = Math.max(me.len[s], pal.len[s] >= 4 ? 4 : 4) }
      else if (l === 1) max(14); else if (l === 2) { min(17) }
    }
    me.bids++
    high = b; by = p
    if (opened < 0) opened = p
  })
  return { I, high, by, opened }
}
const lvlOf = (high, s) => { let l = 1; while (mk(l, s) <= high) l++; return l } // 该花色最低可叫阶数

/** 返回叫品 */
export function chooseCall(hand, calls, dealer, me, level, rng) {
  const e = evaluate(hand)
  if (level === 0) e.hcp += rng.int(5) - 2
  const { I, high, by, opened } = readAuction(calls, dealer)
  const pal = I[(me + 2) % 4], my = I[me]
  const ok = (l, s) => l <= 7 && mk(l, s) > high
  const low = (s) => lvlOf(high, s)
  const pts = e.hcp + e.long * 0.8
  const order = [3, 2, 1, 0]
  const longest = (min, set = order) => set.filter((s) => e.len[s] >= min).sort((a, b) => e.len[b] - e.len[a] || b - a)[0]
  const oppBid = by >= 0 && by % 2 !== me % 2

  // 1) 开叫
  if (opened < 0) {
    if (e.bal && e.hcp >= 15 && e.hcp <= 17) return mk(1, 4)
    if (e.bal && e.hcp >= 20 && e.hcp <= 22) return mk(2, 4)
    if (e.bal && e.hcp >= 23) return mk(3, 4)
    if (pts >= 12.5 || e.hcp >= 12) {
      const M = longest(5, [3, 2])
      if (e.hcp >= 21 && M !== undefined && e.len[M] >= 6) return mk(4, M)
      if (M !== undefined) return mk(1, M)
      return mk(1, e.len[1] > e.len[0] || (e.len[1] === e.len[0] && e.len[1] >= 4) ? 1 : 0)
    }
    if (e.hcp >= 6 && e.hcp <= 10) {
      const s7 = longest(7)
      if (s7 !== undefined && e.qual[s7] >= 4) return mk(3, s7)
      const s6 = longest(6, [3, 2, 1])
      if (s6 !== undefined && e.qual[s6] >= 5) return mk(2, s6)
    }
    return 0
  }

  const place = () => {
    // 2) 综合信息定目标定约
    const mid = pal.min + Math.min(4, (pal.max - pal.min) / 3)
    let best = null
    const fitM = [3, 2].filter((s) => e.len[s] + pal.len[s] >= 8).sort((a, b) => e.len[b] + pal.len[b] - e.len[a] - pal.len[a])[0]
    const fitm = [1, 0].filter((s) => e.len[s] + pal.len[s] >= 8)[0]
    const tot = (fit) => e.hcp + mid + (fit !== undefined ? e.short * 0.8 + (e.len[fit] + pal.len[fit] - 8) : e.long * 0.6)
    if (fitM !== undefined) {
      const t = tot(fitM)
      const sure = t - mid + pal.min + 1
      best = { s: fitM, l: sure >= 38 ? 7 : sure >= 34 ? 6 : t >= 26.3 ? 4 : t >= 24 ? 3 : 2, t }
    } else {
      const t = tot()
      const stopped = I.every((x, p) => p % 2 === me % 2 || x.len.every((n, s) => n < 5 || e.stop[s]))
      if (fitm !== undefined && (t < 24.5 || !stopped || e.short > 3.5)) { const u = tot(fitm); best = { s: fitm, l: u >= 34 ? 6 : u >= 29.5 ? 5 : u >= 23.5 ? 3 : 2, t: u } }
      else { const sure = e.hcp + pal.min + 0.5; best = { s: 4, l: sure >= 37 ? 7 : sure >= 33 ? 6 : t >= 25.4 ? 3 : t >= 23.4 ? 2 : 1, t } }
    }
    return best
  }

  const palLast = by === (me + 2) % 4
  // 3) 搭档尚未开口
  if (!pal.bids) {
    if (my.bids) {
      // 自己开叫后被争叫：长套或强牌才再叫
      const s = longest(6)
      if (s !== undefined && ok(low(s), s) && low(s) <= (e.hcp >= 16 ? 3 : 2) && oppBid) return mk(low(s), s)
      return 0
    }
    if (e.bal && e.hcp >= 15 && e.hcp <= 18 && high < 5 && oppBid && I[by].len.every((n, s) => n < 3 || e.stop[s])) return mk(1, 4)
    const s = longest(5)
    if (s !== undefined && oppBid) {
      const l = low(s)
      if (l === 1 && e.hcp >= 8 && e.hcp <= 17 && e.qual[s] >= 3) return mk(1, s)
      if (l === 2 && e.hcp >= 11 && e.hcp <= 17 && (e.len[s] >= 6 || e.qual[s] >= 6)) return mk(2, s)
      if (l === 3 && e.hcp >= 14 && e.len[s] >= 6) return mk(3, s)
    }
    if (oppBid && lvl(high) >= 4 && e.hcp >= 15 && !calls.slice(-3).includes('X')) return 'X'
    return 0
  }
  // 4) 应叫
  if (!my.bids && palLast && pal.bids === 1) {
    if (pal.nt && lvl(high) === 1) {
      const M = longest(5, [3, 2])
      if (e.hcp <= 7) return M !== undefined && ok(2, M) ? mk(2, M) : 0
      if (M !== undefined && e.len[M] >= 6 && e.hcp >= 9 && e.hcp <= 15) return mk(4, M)
      if (M !== undefined && e.hcp >= 10 && ok(3, M)) return mk(3, M)
      return e.hcp <= 9 ? mk(2, 4) : e.hcp <= 15 ? mk(3, 4) : e.hcp <= 19 ? mk(6, 4) : mk(7, 4)
    }
    if (pal.min >= 12 || lvl(high) === 1) {
      const opener = opened === (me + 2) % 4
      if (pts < 6 && e.hcp < 6) return 0
      const S = [0, 1, 2, 3].find((s) => pal.len[s] >= 3)
      const need = pal.len[S] >= 5 ? 3 : 5
      if (S !== undefined && S >= 2 && e.len[S] >= need) {
        const p = e.hcp + e.short + (opener ? 0 : -2)
        const l = p >= 13 ? 4 : p >= 10 ? 3 : 2
        if (l === 4 && p >= 19) return ok(6, S) ? mk(6, S) : 0
        if (ok(l, S)) return mk(l, S)
        return 0
      }
      // 新花：一阶 4 张，二阶 5 张且 10 点以上
      const up = [0, 1, 2, 3].filter((s) => e.len[s] >= 4 && s !== S && ok(1, s))
      if (up.length) { const s = up.sort((a, b) => e.len[b] - e.len[a] || (e.len[a] >= 5 ? b - a : a - b))[0]; return mk(1, s) }
      if (e.hcp >= 10) { const s = longest(5); if (s !== undefined && s !== S && low(s) === 2) return mk(2, s) }
      if (S !== undefined && S < 2 && e.len[S] >= 5 && ok(e.hcp >= 10 ? 3 : 2, S)) return mk(e.hcp >= 10 ? 3 : 2, S)
      const nt = e.hcp >= 13 ? 3 : e.hcp >= 11 ? 2 : 1
      return ok(nt, 4) ? mk(nt, 4) : 0
    }
  }
  // 5) 后续：按目标定约推进
  const T = place()
  const mySide = by % 2 === me % 2
  const forced = palLast && pal.bids === 1 && opened === me && str(high) < 4 && pal.len[str(high)] <= 5 && lvl(high) <= 2 && my.len[str(high)] < 3
  if (forced && my.bids === 1) {
    const S = str(high)
    if (e.len[S] >= 4 || (pal.len[S] >= 5 && e.len[S] >= 3)) { const p = e.hcp + e.short; const l = p >= 19 ? 4 : p >= 16 ? 3 : 2; if (ok(Math.max(l, low(S)), S)) return mk(Math.max(l, low(S)), S) }
    if (e.bal) { const l = e.hcp >= 18 ? 2 : 1; if (ok(l, 4)) return mk(l, 4); if (ok(2, 4)) return mk(2, 4) }
    const s6 = longest(6)
    if (s6 !== undefined) return mk(low(s6) + (e.hcp >= 16 && low(s6) < 3 ? 1 : 0), s6)
    const s2 = [0, 1, 2, 3].filter((s) => e.len[s] >= 4 && my.len[s] < 3 && s !== S && (low(s) === 1 || (low(s) === 2 && (s < my.len.indexOf(Math.max(...my.len)) || e.hcp >= 16))))[0]
    if (s2 !== undefined) return mk(low(s2), s2)
    const s5 = longest(5)
    if (s5 !== undefined && low(s5) === 2) return mk(2, s5)
    return ok(low(4), 4) && low(4) <= 2 ? mk(low(4), 4) : 0
  }
  const curL = lvl(high), curS = str(high)
  if (mySide) {
    if (curS === T.s) { if (T.l > curL && (T.l >= 4 || (T.s === 4 && T.l >= 3) || T.t >= 23) && ok(T.l, T.s)) return mk(T.l, T.s); return 0 }
    const game = T.s === 4 ? 3 : T.s >= 2 ? 4 : 5
    if (curL >= (curS === 4 ? 3 : curS >= 2 ? 4 : 5) && T.l < 6) return 0
    if (T.l >= game && ok(T.l, T.s)) return mk(T.l, T.s)
    // 改到更合适的将牌
    if (palLast && T.s < 4 && e.len[curS] !== undefined && e.len[curS] + pal.len[curS] < 7 && low(T.s) <= Math.max(2, T.l)) return mk(low(T.s), T.s)
    return 0
  }
  const l = low(T.s)
  if (l <= T.l) return mk(T.l > l && T.l >= 4 ? T.l : l, T.s)
  if (T.s >= 2 && T.s < 4 && l === 3 && e.len[T.s] + pal.len[T.s] >= 9 && T.t >= 19) return mk(3, T.s)
  if (lvl(high) >= 3 && T.t >= 24 && !calls.slice(-3).includes('X')) return 'X'
  return 0
}

/** 复式计分：正数归定约方 */
export function bridgeScore({ level, strain, dbl, tricks, vul }) {
  const need = level + 6
  if (tricks < need) {
    const d = need - tricks
    if (!dbl) return -d * (vul ? 100 : 50)
    let s = 0
    for (let i = 1; i <= d; i++) s += vul ? (i === 1 ? 200 : 300) : i === 1 ? 100 : i <= 3 ? 200 : 300
    return -s * (dbl === 2 ? 2 : 1)
  }
  const per = strain < 2 ? 20 : 30
  const base = (per * level + (strain === 4 ? 10 : 0)) * (dbl ? dbl * 2 : 1)
  let s = base + (base >= 100 ? (vul ? 500 : 300) : 50)
  if (level === 6) s += vul ? 750 : 500
  if (level === 7) s += vul ? 1500 : 1000
  if (dbl) s += 50 * dbl
  const over = tricks - need
  s += over * (dbl ? (vul ? 200 : 100) * dbl : per)
  return s
}
