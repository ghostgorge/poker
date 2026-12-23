// 吃墩类推演引擎。牌编码为整数 花色*13 + (点数-2)，便于快速模拟
const SI = { C: 0, D: 1, H: 2, S: 3 }
export const enc = (c) => SI[c.s] * 13 + c.r - 2
const suit = (x) => (x / 13) | 0
const rank = (x) => x % 13
const SQ = 3 * 13 + 10

export const beatsTrick = (a, b, trump) => (suit(a) === suit(b) ? a > b : suit(a) === trump)

/** st: { H:手牌×4, trick:[{p,x}], lead花色, trump, gone:已出标记, hearts:是否已破心, team, first } */
export function legalOf(st, p) {
  const h = st.H[p]
  if (st.trick.length) {
    const s = suit(st.trick[0].x)
    const f = h.filter((x) => suit(x) === s)
    if (f.length) return f
    if (st.kind === 'hearts' && st.first) { const o = h.filter((x) => suit(x) !== 2 && x !== SQ); return o.length ? o : h }
    return h
  }
  if (st.kind === 'hearts') { if (st.first && h.includes(0)) return [0]; if (!st.broken) { const o = h.filter((x) => suit(x) !== 2); return o.length ? o : h } }
  if (st.kind === 'spades' && !st.broken) { const o = h.filter((x) => suit(x) !== 3); return o.length ? o : h }
  return h
}
export function winnerOf(trick, trump) {
  let w = trick[0]
  for (let i = 1; i < trick.length; i++) if (beatsTrick(trick[i].x, w.x, trump)) w = trick[i]
  return w
}
const lowest = (a) => a.reduce((m, x) => (rank(x) < rank(m) ? x : m))
const highest = (a) => a.reduce((m, x) => (rank(x) > rank(m) ? x : m))
/** 这张是否已是该花色在外的最大牌 */
const master = (st, x) => { for (let y = x + 1; suit(y) === suit(x) && y < 52; y++) if (!st.gone[y] && !st.mine?.includes(y)) return false; return true }

export function heartsPolicy(st, p) {
  const L = legalOf(st, p)
  if (L.length === 1) return L[0]
  const h = st.H[p]
  const hasQ = h.includes(SQ)
  if (!st.trick.length) {
    let best = null, bs = 1e9
    for (const x of L) {
      const s = suit(x), n = h.filter((y) => suit(y) === s).length
      let v = rank(x) * 1.0 + n * 0.5
      if (s === 3 && !st.gone[SQ]) v += x > SQ ? 30 : x === SQ ? 40 : hasQ ? 6 : -4
      if (s === 2) v += rank(x) > 5 ? 6 : 1
      if (v < bs) { bs = v; best = x }
    }
    return best
  }
  const w = winnerOf(st.trick, -1), s = suit(st.trick[0].x)
  const last = st.trick.length === 3
  const pts = st.trick.reduce((a, t) => a + (suit(t.x) === 2 ? 1 : t.x === SQ ? 13 : 0), 0)
  if (suit(L[0]) !== s) {
    if (L.includes(SQ)) return SQ
    if (!st.gone[SQ]) { const big = L.filter((x) => x > SQ); if (big.length) return highest(big) }
    const he = L.filter((x) => suit(x) === 2)
    if (he.length && rank(highest(he)) > 4) return highest(he)
    return highest(L)
  }
  const under = L.filter((x) => x < w.x)
  if (s === 3 && L.includes(SQ) && w.x > SQ) return SQ
  if (last && pts === 0) { const o = L.filter((x) => x !== SQ); return o.length ? highest(o) : L[0] }
  if (under.length) return highest(under)
  const o = L.filter((x) => x !== SQ)
  if (!o.length) return L[0]
  if (last) return highest(o)
  if (s === 3 && !st.gone[SQ]) { const safe = o.filter((x) => x < SQ); if (safe.length) return highest(safe) }
  return st.first ? highest(o) : lowest(o)
}

export function trumpPolicy(st, p) {
  const L = legalOf(st, p)
  if (L.length === 1) return L[0]
  const h = st.H[p], T = st.trump
  st.mine = h
  const mate = (p + 2) % 4
  const nil = st.nil?.[p]
  if (!st.trick.length) {
    if (nil) return lowest(L)
    const win = L.filter((x) => suit(x) !== T && master(st, x))
    if (win.length) return win.reduce((a, b) => (cntS(h, b) < cntS(h, a) ? b : a))
    const tr = L.filter((x) => suit(x) === T)
    if (tr.length > 3 && st.drawer === p % 2 && master(st, highest(tr))) return highest(tr)
    const side = L.filter((x) => suit(x) !== T)
    const pool = side.length ? side : L
    let bs = -1e9, best = pool[0]
    for (const x of pool) { const n = cntS(h, x); const v = (T >= 0 && n === 1 && tr.length ? 6 : n) * 2 - rank(x) * 0.5; if (v > bs) { bs = v; best = x } }
    return best
  }
  const w = winnerOf(st.trick, T), last = st.trick.length === 3
  const winners = L.filter((x) => beatsTrick(x, w.x, T))
  if (nil) { const u = L.filter((x) => !beatsTrick(x, w.x, T)); return u.length ? highest(u) : lowest(L) }
  const pal = w.p === mate && !st.nil?.[mate]
  const dump = () => { const o = L.filter((x) => suit(x) !== T); return lowest(o.length ? o : L) }
  if (st.nil?.[mate] && w.p === mate && winners.length) return lowest(winners)
  if (pal && (last || master(st, w.x) || rank(w.x) >= 10)) return dump()
  if (!winners.length) return dump()
  const follow = suit(L[0]) === suit(st.trick[0].x)
  if (!follow) return pal ? dump() : lowest(winners.filter((x) => suit(x) === T))
  if (last) return lowest(winners)
  const top = highest(winners)
  if (st.trick.length === 1) return master(st, top) ? top : lowest(L)
  return master(st, top) ? top : pal ? lowest(L) : top
}
const cntS = (h, x) => { const s = suit(x); let n = 0; for (const y of h) if (suit(y) === s) n++; return n }

/** 依照“谁已断门”“谁手里确定有什么”随机补全手牌 */
function sample(o, rng) {
  const H = [[], [], [], []]
  H[o.me] = o.H[o.me].slice()
  let pool = o.unseen.slice()
  for (const k in o.known || {}) if (+k !== o.me) { H[k] = o.known[k].slice(); const s = new Set(H[k]); pool = pool.filter((x) => !s.has(x)) }
  for (let t = 0; t < 12; t++) {
    const G = H.map((h) => h.slice())
    rng.shuffle(pool)
    const strict = t < 10
    // 先安排选择最少的牌
    const cards = pool.map((x) => ({ x, n: [0, 1, 2, 3].filter((p) => p !== o.me && G[p].length < o.left[p] && !o.voids[p][suit(x)]).length })).sort((a, b) => a.n - b.n)
    let ok = true
    for (const { x } of cards) {
      const c = []
      for (let p = 0; p < 4; p++) if (p !== o.me && G[p].length < o.left[p] && (!strict || !o.voids[p][suit(x)])) c.push(p)
      if (!c.length) { ok = false; break }
      // 按空位数加权
      let tot = 0
      for (const p of c) tot += o.left[p] - G[p].length
      let r = rng.next() * tot, pick = c[0]
      for (const p of c) { r -= o.left[p] - G[p].length; if (r <= 0) { pick = p; break } }
      G[pick].push(x)
    }
    if (ok) return G
  }
  return null
}

export function simulate(st, turn, policy, points) {
  const tricks = [0, 0, 0, 0], pts = [0, 0, 0, 0]
  while (st.trick.length || st.H[turn].length) {
    if (st.trick.length < 4) {
      const x = policy(st, turn)
      const h = st.H[turn]
      h.splice(h.indexOf(x), 1)
      st.trick.push({ p: turn, x })
      st.gone[x] = 1
      if (st.kind === 'hearts' ? suit(x) === 2 : suit(x) === 3) st.broken = true
      turn = (turn + 1) & 3
    }
    if (st.trick.length === 4) {
      const w = winnerOf(st.trick, st.trump)
      tricks[w.p]++
      if (points) for (const t of st.trick) pts[w.p] += points(t.x)
      st.trick = []
      st.first = false
      turn = w.p
    }
  }
  return { tricks, pts }
}

/**
 * o: { kind, H(只需自己的), me, trick, trump, gone, broken, first, unseen, left, voids, known, nil, drawer,
 *      policy, points, payoff(tricks, pts) }
 */
export function mcCard(o, rng, budget = 140, maxIt = 260) {
  const base = { kind: o.kind, trick: o.trick, trump: o.trump, broken: o.broken, first: o.first }
  const L = legalOf({ ...base, H: { [o.me]: o.H[o.me] } }, o.me)
  if (L.length === 1) return L[0]
  // 相邻等价牌只留一张
  const mine = o.H[o.me]
  const cand = L.filter((x) => { for (let y = x + 1; y < 52 && suit(y) === suit(x); y++) { if (o.gone[y]) continue; return !(mine.includes(y) && L.includes(y)) || o.points?.(x) !== o.points?.(y) } return true })
  if (cand.length === 1) return cand[0]
  const sum = cand.map(() => 0)
  const t0 = performance.now()
  let it = 0
  for (; it < maxIt && (it < 8 || performance.now() - t0 < budget); it++) {
    const G = sample(o, rng)
    if (!G) break
    cand.forEach((x, k) => {
      const H = G.map((h) => h.slice())
      H[o.me].splice(H[o.me].indexOf(x), 1)
      const gone = o.gone.slice()
      gone[x] = 1
      const st = { ...base, H, trick: [...o.trick, { p: o.me, x }], gone, nil: o.nil, drawer: o.drawer }
      if (o.kind === 'hearts' ? suit(x) === 2 : suit(x) === 3) st.broken = true
      const r = simulate(st, (o.me + 1) & 3, o.policy, o.points)
      sum[k] += o.payoff(r.tricks, r.pts)
    })
  }
  if (!it) return o.policy({ ...base, H: { [o.me]: mine }, gone: o.gone, nil: o.nil, drawer: o.drawer }, o.me)
  let b = 0
  for (let k = 1; k < cand.length; k++) if (sum[k] > sum[b] + 1e-9) b = k
  return cand[b]
}
export const heartPts = (x) => (suit(x) === 2 ? 1 : x === SQ ? 13 : 0)
export { SQ, suit, rank }
