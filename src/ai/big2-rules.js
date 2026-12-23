// 锄大地牌型：2 最大 3 最小，花色 黑桃>红心>梅花>方块；五张牌型 顺子<同花<葫芦<铁支<同花顺
const SV = { D: 0, C: 1, H: 2, S: 3 }
export const rv = (c) => (c.r === 2 ? 15 : c.r) // 3..15
export const kv = (c) => rv(c) * 4 + SV[c.s]
const FIVE = { straight5: 1, flush: 2, house: 3, quads: 4, sflush: 5 }
export const NAMES = { single: '单张', pair: '对子', triple: '三条', straight5: '顺子', flush: '同花', house: '葫芦', quads: '铁支', sflush: '同花顺' }

export function classify(cards) {
  const n = cards.length
  const cs = cards.slice().sort((a, b) => kv(b) - kv(a))
  if (n === 1) return { type: 'single', main: kv(cs[0]), len: 1, n }
  const same = cs.every((c) => c.r === cs[0].r)
  if (n === 2 && same) return { type: 'pair', main: kv(cs[0]), len: 1, n }
  if (n === 3 && same) return { type: 'triple', main: kv(cs[0]), len: 1, n }
  if (n !== 5) return null
  const flush = cs.every((c) => c.s === cs[0].s)
  // 顺子按自然点数判断，A2345 与 23456 视为小顺（以最大单牌比较）
  const nat = cards.map((c) => c.r).sort((a, b) => a - b)
  let st = nat.every((v, i) => !i || v === nat[i - 1] + 1)
  let key = st ? nat[4] * 4 + SV[cards.find((c) => c.r === nat[4]).s] : 0
  if (!st && nat.join() === '2,3,4,5,14') { st = true; key = 5 * 4 + SV[cards.find((c) => c.r === 5).s] }
  if (flush && st) return { type: 'sflush', main: 5000 + key, len: 5, n, five: 5 }
  const by = {}
  for (const c of cs) (by[rv(c)] ||= []).push(c)
  const g = Object.entries(by).sort((a, b) => b[1].length - a[1].length)
  if (g[0][1].length === 4) return { type: 'quads', main: 4000 + +g[0][0], len: 5, n, five: 4 }
  if (g[0][1].length === 3 && g[1][1].length === 2) return { type: 'house', main: 3000 + +g[0][0], len: 5, n, five: 3 }
  if (flush) return { type: 'flush', main: 2000 + SV[cs[0].s] * 100 + rv(cs[0]), len: 5, n, five: 2 }
  if (st) return { type: 'straight5', main: 1000 + key, len: 5, n, five: 1 }
  return null
}
export const beats = (a, b) => !b || (a.n === b.n && a.main > b.main)

function fives(hand) {
  const out = []
  const by = {}
  for (const c of hand) (by[c.r] ||= []).push(c)
  const lowest = (cs) => cs.slice().sort((a, b) => kv(a) - kv(b))
  // 顺子
  for (let t = 5; t <= 14; t++) {
    const rs = t === 5 ? [14, 2, 3, 4, 5] : [t - 4, t - 3, t - 2, t - 1, t]
    if (!rs.every((r) => by[r])) continue
    const cs = rs.map((r) => lowest(by[r])[0])
    out.push(cs)
    const hi = lowest(by[t])
    if (hi.length > 1) out.push([...cs.slice(0, 4), hi[hi.length - 1]])
    for (const s of 'SHCD') { const f = rs.map((r) => by[r].find((c) => c.s === s)); if (f.every(Boolean)) out.push(f) }
  }
  // 同花
  for (const s of 'SHCD') {
    const f = hand.filter((c) => c.s === s).sort((a, b) => kv(a) - kv(b))
    if (f.length >= 5) { out.push(f.slice(0, 5)); out.push([...f.slice(0, 4), f[f.length - 1]]) }
  }
  const g = Object.values(by)
  for (const t of g) {
    if (t.length >= 3) {
      const tri = lowest(t).slice(0, 3)
      const p = g.filter((x) => x !== t && x.length >= 2).sort((a, b) => a.length - b.length || rv(a[0]) - rv(b[0]))[0]
      if (p) out.push([...tri, ...lowest(p).slice(0, 2)])
    }
    if (t.length === 4) {
      const k = hand.filter((c) => c.r !== t[0].r).sort((a, b) => by[a.r].length - by[b.r].length || kv(a) - kv(b))[0]
      if (k) out.push([...t, k])
    }
  }
  return out
}
export function gen(hand, prev) {
  const out = []
  const by = {}
  for (const c of hand) (by[c.r] ||= []).push(c)
  const n = prev?.n
  if (!prev || n === 1) for (const c of hand) out.push([c])
  if (!prev || n === 2) for (const g of Object.values(by)) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) out.push([g[i], g[j]])
  if (!prev || n === 3) for (const g of Object.values(by)) if (g.length >= 3) out.push(...(g.length === 3 ? [g.slice()] : g.map((_, k) => g.filter((__, i) => i !== k))))
  if (!prev || n === 5) out.push(...fives(hand))
  if (!prev) { const t = classify(hand); if (t) out.push(hand.slice()) }
  const seen = new Set()
  return out.filter((p) => {
    const t = classify(p)
    if (!t || !beats(t, prev)) return false
    const k = p.map((x) => x.id).sort().join()
    return !seen.has(k) && seen.add(k)
  })
}
const pS = (k) => Math.max(0, (k - 40) / 24) ** 2 // 单张控制力：♠2(63)≈0.92
const pP = (k) => (k >= 60 ? 0.95 : k >= 56 ? 0.7 : k >= 52 ? 0.42 : (k - 12) / 200)
export const power = (t) => t.type === 'single' ? (t.main === 63 ? 1 : pS(t.main)) : t.type === 'pair' ? pP(t.main) : t.type === 'triple' ? 0.5 + (t.main - 12) / 110 : [0, 0.42, 0.55, 0.72, 0.92, 0.97][t.five]
function leaf(cs) {
  const by = {}
  for (const c of cs) (by[c.r] ||= []).push(c)
  let cost = 0
  for (const g of Object.values(by)) {
    const m = Math.max(...g.map(kv))
    if (g.length === 1) cost += 1 - (m === 63 ? 1 : pS(m))
    else if (g.length === 2) cost += 1 - pP(m)
    else if (g.length === 3) cost += 1 - (0.5 + (m - 12) / 110)
    else cost += 2 * (1 - pP(m))
  }
  return cost
}
let memo = new Map()
export function cost(hand) {
  const key = hand.map((c) => c.id).sort().join()
  if (memo.has(key)) return memo.get(key)
  if (memo.size > 40000) memo = new Map()
  let best = leaf(hand)
  const F = hand.length >= 5 ? fives(hand).map((f) => ({ f, p: 1 - power(classify(f)) })) : []
  for (const a of F) {
    const rest = hand.filter((c) => !a.f.includes(c))
    best = Math.min(best, a.p + leaf(rest))
    if (rest.length >= 5) for (const b of F) if (!b.f.some((c) => a.f.includes(c))) best = Math.min(best, a.p + b.p + leaf(rest.filter((c) => !b.f.includes(c))))
  }
  memo.set(key, best)
  return best
}
function groups(hand) {
  let best = { c: leaf(hand), take: [] }
  const F = hand.length >= 5 ? fives(hand).map((f) => ({ f, t: classify(f) })) : []
  for (const x of F) x.p = 1 - power(x.t)
  for (const a of F) {
    const rest = hand.filter((c) => !a.f.includes(c))
    const c1 = a.p + leaf(rest)
    if (c1 < best.c) best = { c: c1, take: [a] }
    if (rest.length >= 5) for (const b of F) if (!b.f.some((c) => a.f.includes(c))) {
      const c2 = a.p + b.p + leaf(rest.filter((c) => !b.f.includes(c)))
      if (c2 < best.c) best = { c: c2, take: [a, b] }
    }
  }
  const out = best.take.map((x) => ({ ...x.t }))
  const by = {}
  for (const c of hand) if (!best.take.some((x) => x.f.includes(c))) (by[c.r] ||= []).push(c)
  for (const g of Object.values(by)) out.push(classify(g.slice(0, 3)))
  for (const o of out) o.k = key(o)
  return out.sort((a, b) => a.main - b.main)
}
const key = (t) => (t.n < 5 ? t.main / 4 : 4 + t.five * 2)
export const RULES = {
  groups, key,
  names: NAMES, classify, beats, gen, cost, power, val: kv, isBomb: () => false,
  sort: (h) => h.sort((a, b) => kv(b) - kv(a)),
  arrange: (cs, t) => { const n = {}; for (const c of cs) n[c.r] = (n[c.r] || 0) + 1; return cs.slice().sort((a, b) => (t.type === 'house' || t.type === 'quads' ? n[b.r] - n[a.r] : 0) || kv(b) - kv(a)) },
}
