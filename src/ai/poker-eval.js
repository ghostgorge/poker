// 标准扑克牌型。score 返回可直接比大小的整数，cat 0 高牌 … 8 同花顺
export const CATS = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺']
const SI = { S: 0, H: 1, C: 2, D: 3 }
const B = 15
const rc = new Int8Array(15), sc = new Int8Array(4)
const topStraight = (mask) => { for (let h = 14; h >= 6; h--) if (((mask >> (h - 4)) & 31) === 31) return h; return (mask & 0b100000000111100) === 0b100000000111100 ? 5 : 0 }
/** 5–7 张里取最好的 5 张 */
export function score(cards) {
  rc.fill(0); sc.fill(0)
  let mask = 0
  for (const c of cards) { rc[c.r]++; sc[SI[c.s]]++; mask |= 1 << c.r }
  let fl = -1
  for (let i = 0; i < 4; i++) if (sc[i] >= 5) fl = i
  if (fl >= 0) {
    let fm = 0
    for (const c of cards) if (SI[c.s] === fl) fm |= 1 << c.r
    const sf = topStraight(fm)
    if (sf) return 8 * B ** 5 + sf * B ** 4
    let v = 5, k = 0
    for (let r = 14; r >= 2 && k < 5; r--) if (fm & (1 << r)) { v = v * B + r; k++ }
    const f = v
    const q = best4(cards.length) // 葫芦、四条比同花大，需先排除
    return q > f ? q : f
  }
  const q = best4(cards.length)
  if (q >= 6 * B ** 5) return q
  const st = topStraight(mask)
  if (st) return 4 * B ** 5 + st * B ** 4
  return q
}
function best4() {
  let q = 0, t = 0, t2 = 0, p = 0, p2 = 0
  for (let r = 14; r >= 2; r--) { const n = rc[r]; if (n === 4 && !q) q = r; else if (n >= 3) { if (!t) t = r; else if (!t2) t2 = r } else if (n === 2) { if (!p) p = r; else if (!p2) p2 = r } }
  const kick = (n, ...ex) => { const o = []; for (let r = 14; r >= 2 && o.length < n; r--) if (rc[r] && !ex.includes(r)) o.push(r); while (o.length < n) o.push(0); return o }
  const mk = (cat, ks) => { let v = cat; for (let i = 0; i < 5; i++) v = v * B + (ks[i] || 0); return v }
  if (q) return mk(7, [q, ...kick(1, q)])
  if (t && (t2 || p)) return mk(6, [t, Math.max(t2, p)])
  if (t) return mk(3, [t, ...kick(2, t)])
  if (p && p2) return mk(2, [p, p2, ...kick(1, p, p2)])
  if (p) return mk(1, [p, ...kick(3, p)])
  return mk(0, kick(5))
}
export const catOf = (s) => Math.floor(s / B ** 5)
export const nameOf = (s) => (s >= 8 * B ** 5 + 14 * B ** 4 ? '皇家同花顺' : CATS[catOf(s)])

/** 奥马哈：恰好 2 张底牌 + 3 张公共牌 */
export function omahaScore(hole, board) {
  let best = 0
  for (let a = 0; a < hole.length; a++) for (let b = a + 1; b < hole.length; b++)
    for (let i = 0; i < board.length; i++) for (let j = i + 1; j < board.length; j++) for (let k = j + 1; k < board.length; k++) {
      const s = score([hole[a], hole[b], board[i], board[j], board[k]])
      if (s > best) best = s
    }
  return best
}
/** 找出构成 score 的那 5 张（高亮用） */
export function bestFive(hole, board, omaha) {
  const all = [...hole, ...board]
  if (all.length <= 5) return all
  let best = 0, pick = all.slice(0, 5)
  const n = all.length
  for (let m = 0; m < 1 << n; m++) {
    let c = 0
    for (let x = m; x; x &= x - 1) c++
    if (c !== 5) continue
    const cs = all.filter((_, i) => m & (1 << i))
    if (omaha && cs.filter((x) => hole.includes(x)).length !== 2) continue
    const s = score(cs)
    if (s > best) { best = s; pick = cs }
  }
  return pick
}

/** 起手牌强度 0–1，用于给对手的范围加权 */
export function preflop(h) {
  if (h.length === 4) { // 奥马哈粗略估计
    let v = 0
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) v += preflop([h[i], h[j]])
    return v / 6
  }
  const [a, b] = h[0].r >= h[1].r ? h : [h[1], h[0]]
  if (a.r === b.r) return Math.min(1, 0.52 + (a.r - 2) * 0.042)
  let v = (a.r * 1.5 + b.r) / 35 * 0.72
  if (a.s === b.s) v += 0.06
  const gap = a.r - b.r
  v += gap === 1 ? 0.06 : gap === 2 ? 0.035 : gap === 3 ? 0.01 : gap > 5 ? -0.05 : 0
  return Math.max(0, Math.min(1, v))
}

/** 蒙特卡洛胜率。o: {hole, board, opp:[对手起手下限], deck:未见的牌, total:公共牌总数, omaha, upcards:[对手明牌], five:梭哈总张数} */
export function equity(o, rng, iters = 300, budget = 60) {
  const { hole, board = [], opp, deck } = o
  const d = deck.slice()
  let win = 0, n = 0
  const t0 = performance.now()
  for (; n < iters && (n % 16 || performance.now() - t0 < budget); n++) {
    let k = d.length
    const draw = () => { const j = Math.floor(rng.next() * k); k--; const t = d[j]; d[j] = d[k]; d[k] = t; return t }
    let mine, bestO = 0, ties = 0, bd = board
    if (o.five) {
      const my = hole.slice()
      while (my.length < o.five) my.push(draw())
      mine = score(my)
      for (const [q, up] of o.upcards.entries()) {
        const h = up.slice(), lean = o.lean?.[q] || 0
        if (lean && rng.next() < lean) {
          // 一路加注的人，底牌多半和牌面有关联：成对，或是一张大牌
          let c
          for (let t = 0; t < 5; t++) { const kk = k; c = draw(); if (t === 4 || c.r >= 13 || up.some((x) => x.r === c.r)) break; k = kk }
          h.push(c)
        }
        while (h.length < o.five) h.push(draw()); const s = score(h); if (s > bestO) { bestO = s; ties = 1 } else if (s === bestO) ties++
      }
    } else {
      const hs = opp.map((min) => {
        let h
        for (let t = 0; t < 6; t++) {
          const kk = k
          h = hole.map(draw)
          if (min <= 0 || preflop(h) >= min || t === 5) break
          k = kk
        }
        return h
      })
      bd = board.slice()
      while (bd.length < 5) bd.push(draw())
      mine = o.omaha ? omahaScore(hole, bd) : score([...hole, ...bd])
      for (const h of hs) { const s = o.omaha ? omahaScore(h, bd) : score([...h, ...bd]); if (s > bestO) { bestO = s; ties = 1 } else if (s === bestO) ties++ }
    }
    if (mine > bestO) win++
    else if (mine === bestO) win += 1 / (ties + 1)
  }
  return n ? win / n : 0.5
}

// —— 炸金花 ——
export const JH = ['单张', '对子', '顺子', '金花', '顺金', '豹子']
export function jhScore(cs) {
  const r = cs.map((c) => c.r).sort((a, b) => b - a)
  const fl = cs.every((c) => c.s === cs[0].s)
  let st = r[0] - r[1] === 1 && r[1] - r[2] === 1 ? r[0] : r.join() === '14,3,2' ? 3 : 0
  if (r[0] === r[2]) return 5 * 1e6 + r[0]
  if (st && fl) return 4 * 1e6 + st
  if (fl) return 3 * 1e6 + r[0] * 225 + r[1] * 15 + r[2]
  if (st) return 2 * 1e6 + st
  if (r[0] === r[1] || r[1] === r[2]) return 1e6 + r[1] * 225 + (r[0] === r[1] ? r[2] : r[0])
  return r[0] * 225 + r[1] * 15 + r[2]
}
export const jhName = (s) => JH[Math.floor(s / 1e6)]
/** a 是否赢 b；杂色 235 只赢豹子 */
export function jhBeats(a, b) {
  const x = jhScore(a), y = jhScore(b)
  const odd = (h) => h.map((c) => c.r).sort((p, q) => p - q).join() === '2,3,5' && new Set(h.map((c) => c.s)).size > 1
  if (odd(a) && y >= 5e6) return true
  if (odd(b) && x >= 5e6) return false
  return x > y
}
