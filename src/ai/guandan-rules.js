// 掼蛋牌型。lv 为当前级牌点数；红心级牌是“逢人配”，可代替除大小王外的任意牌
export const NAMES = { single: '单张', pair: '对子', triple: '三张', triple2: '三带二', straight: '顺子', tube: '三连对', plate: '钢板', bomb: '炸弹', sflush: '同花顺', kings: '天王炸' }
const nat = (i) => (i === 1 ? 14 : i) // 顺子里 1 位即 A

export function makeRules(lv) {
  const wild = (c) => c.s === 'H' && c.r === lv
  const ov = (r) => (r >= 16 ? r : r === lv ? 15 : r) // 大小
  const cSingle = (o) => (o === 17 ? 0.97 : o === 16 ? 0.8 : o === 15 ? 0.55 : o === 14 ? 0.3 : o === 13 ? 0.14 : (o - 2) * 0.012)
  const cPair = (o) => (o >= 16 ? 0.95 : o === 15 ? 0.75 : o === 14 ? 0.5 : o === 13 ? 0.28 : 0.03 + (o - 2) * 0.012)
  const cTri = (o) => (o === 15 ? 0.85 : o === 14 ? 0.65 : 0.12 + (o - 2) * 0.03)
  const cRun = (s) => 0.25 + s * 0.05

  /** 需要的点数表能否由自然牌 + 逢人配凑出 */
  const fits = (cnt, w, need) => {
    let miss = 0
    for (const r in need) miss += Math.max(0, need[r] - (cnt[r] || 0))
    for (const r in cnt) if (cnt[r] > (need[r] || 0)) return false
    return miss === w
  }
  const seq = (s, len, k) => { const o = {}; for (let i = 0; i < len; i++) o[nat(s + i)] = k; return o }

  function all(cards) {
    const n = cards.length
    const ws = cards.filter(wild).length
    const nats = cards.filter((c) => !wild(c))
    const cnt = {}
    for (const c of nats) cnt[c.r] = (cnt[c.r] || 0) + 1
    const rs = Object.keys(cnt).map(Number)
    const out = []
    const mk = (type, main, len = 1, p = 0) => out.push({ type, main, len, n, power: p })
    const one = rs.length <= 1
    const r0 = rs.length ? rs[0] : lv
    if (n === 1) mk('single', ov(cards[0].r))
    if (n === 2 && one && (r0 < 16 || !ws)) mk('pair', ov(r0))
    if (n === 3 && one && r0 < 16) mk('triple', ov(r0))
    if (n === 4 && rs.every((r) => r >= 16) && !ws) mk('kings', 99, 1, 5000)
    if (n >= 4 && one && r0 < 16) mk('bomb', ov(r0), 1, n * 100 + ov(r0))
    if (n === 5) {
      const same = nats.every((c) => c.s === nats[0]?.s)
      for (let s = 10; s >= 1; s--) if (fits(cnt, ws, seq(s, 5, 1))) { if (same) mk('sflush', s, 5, 550 + s); mk('straight', s, 5) }
      const cand = new Set([...rs, lv])
      for (const t of cand) for (const p of cand) if (t !== p && t < 16 && (p < 16 || cnt[p] === 2) && fits(cnt, ws, { [t]: 3, [p]: 2 })) mk('triple2', ov(t))
    }
    if (n === 6) {
      for (let s = 12; s >= 1; s--) if (fits(cnt, ws, seq(s, 3, 2))) mk('tube', s, 3)
      for (let s = 13; s >= 1; s--) if (fits(cnt, ws, seq(s, 2, 3))) mk('plate', s, 2)
    }
    return out
  }
  const isBomb = (t) => t.power > 0
  const beats = (a, b) => {
    if (!b) return true
    if (isBomb(a)) return !isBomb(b) || a.power > b.power
    return !isBomb(b) && a.type === b.type && a.main > b.main
  }
  const classify = (cards, _last, prev) => {
    const o = all(cards).sort((a, b) => (b.power - a.power) || b.main - a.main)
    if (!o.length) return null
    return (prev && o.find((t) => beats(t, prev))) || o[0]
  }

  function gen(hand, prev) {
    const ws = hand.filter(wild)
    const by = {}
    for (const c of hand) if (!wild(c)) (by[c.r] ||= []).push(c)
    const out = []
    const build = (need, maxW = ws.length, suit) => {
      const r = []
      let w = 0
      for (const k in need) {
        const src = (by[k] || []).filter((c) => !suit || c.s === suit)
        const t = src.slice(0, need[k])
        r.push(...t)
        w += need[k] - t.length
      }
      if (w > maxW || w === r.length + w) return null
      r.push(...ws.slice(0, w))
      return r
    }
    const want = (t) => !prev || prev.type === t
    const push = (r) => r && out.push(r)
    const ranks = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]
    if (want('single')) { for (const r in by) push(by[r].slice(0, 1)); if (ws.length) push([ws[0]]) }
    if (want('pair')) { for (const r of ranks) push(build({ [r]: 2 })); for (const r of [16, 17]) if (by[r]?.length === 2) push(by[r].slice()) ; if (ws.length === 2) push(ws.slice()) }
    if (want('triple')) for (const r of ranks) push(build({ [r]: 3 }))
    if (want('triple2')) for (const r of ranks) {
      const t = build({ [r]: 3 })
      if (!t) continue
      const left = ws.length - t.filter(wild).length
      const p = ranks.concat(16, 17).filter((x) => x !== r && ((by[x]?.length || 0) >= 2 || (left && x < 16 && by[x]?.length === 1)))
        .sort((a, b) => cost2(a) - cost2(b))[0]
      function cost2(x) { const k = by[x].length; return ov(x) + (k === 2 ? 0 : k === 1 ? 8 : k === 3 ? 9 : 20) }
      if (p) push([...t, ...(by[p].length >= 2 ? by[p].slice(0, 2) : [by[p][0], ws[ws.length - left]])])
    }
    if (want('straight')) for (let s = 1; s <= 10; s++) push(build(seq(s, 5, 1), 1))
    if (want('tube')) for (let s = 1; s <= 12; s++) push(build(seq(s, 3, 2), 1))
    if (want('plate')) for (let s = 1; s <= 13; s++) push(build(seq(s, 2, 3), 1))
    for (const s of 'SHCD') for (let i = 1; i <= 10; i++) push(build(seq(i, 5, 1), ws.length, s))
    for (const r of ranks) { const k = by[r]?.length || 0; for (let n = 4; n <= k + ws.length; n++) if (k) push(build({ [r]: n })) }
    if (by[16]?.length === 2 && by[17]?.length === 2) push([...by[16], ...by[17]])
    if (!prev || hand.length <= 10) push(hand.slice())
    const seen = new Set()
    return out.filter((p) => {
      const t = classify(p, false, prev)
      if (!t || !beats(t, prev)) return false
      const k = p.map((x) => x.id).sort().join()
      return !seen.has(k) && seen.add(k)
    })
  }

  // —— 拆牌估值 ——
  function leaf(cnt, w, g) {
    let cost = 0
    const tri = [], pair = [], one = []
    for (let r = 2; r <= 17; r++) {
      const k = cnt[r]
      if (!k) continue
      if (k === 3) tri.push(r)
      else if (k === 2) pair.push(r)
      else if (k === 1) one.push(r)
    }
    const byOv = (a, b) => ov(a) - ov(b)
    tri.sort(byOv); pair.sort(byOv); one.sort(byOv)
    while (w > 0) {
      if (tri.length) { const r = tri.pop(); cost -= 0.6; g?.push({ type: 'bomb', main: ov(r), len: 1, n: 4, power: 400 + ov(r) }) }
      else if (pair.length && pair[pair.length - 1] < 16) { tri.push(pair.pop()) }
      else if (one.length && one[0] < 16) { pair.push(one.shift()); pair.sort(byOv) }
      else { cost += 0.45; g?.push({ type: 'single', main: 15, len: 1, n: 1 }) }
      w--
    }
    let pi = 0
    for (const r of tri) {
      cost += 1 - cTri(ov(r))
      if (pi < pair.length && pair[pi] < 14) { g?.push({ type: 'triple2', main: ov(r), len: 1, n: 5 }); pi++ } else g?.push({ type: 'triple', main: ov(r), len: 1, n: 3 })
    }
    for (; pi < pair.length; pi++) { cost += 1 - cPair(ov(pair[pi])); g?.push({ type: 'pair', main: ov(pair[pi]), len: 1, n: 2 }) }
    for (const r of one) { cost += 1 - cSingle(ov(r)); g?.push({ type: 'single', main: ov(r), len: 1, n: 1 }) }
    return cost
  }
  function dfs(cnt, w, from, depth) {
    let best = { c: leaf(cnt, w) }
    if (depth >= 3) return best
    const tryIt = (code, type, s, len, k, c) => {
      if (code < from) return
      for (let i = 0; i < len; i++) if ((cnt[nat(s + i)] || 0) < k) return
      for (let i = 0; i < len; i++) cnt[nat(s + i)] -= k
      const sub = dfs(cnt, w, code, depth + 1)
      for (let i = 0; i < len; i++) cnt[nat(s + i)] += k
      if (sub.c + c < best.c - 1e-9) best = { c: sub.c + c, t: { type, main: s, len, n: len * k }, sub }
    }
    for (let s = 1; s <= 13; s++) tryIt(s, 'plate', s, 2, 3, 1 - 0.55 - s * 0.03)
    for (let s = 1; s <= 12; s++) tryIt(20 + s, 'tube', s, 3, 2, 1 - 0.45 - s * 0.04)
    for (let s = 1; s <= 10; s++) tryIt(40 + s, 'straight', s, 5, 1, 1 - cRun(s))
    return best
  }
  function solve(hand) {
    const nats = hand.filter((c) => !wild(c))
    const w = hand.length - nats.length
    const run = (cs) => {
      const cnt = new Array(18).fill(0)
      for (const c of cs) cnt[c.r]++
      let c0 = 0
      const g = []
      if (cnt[16] === 2 && cnt[17] === 2) { c0 -= 1; g.push({ type: 'kings', main: 99, len: 1, n: 4, power: 5000 }); cnt[16] = cnt[17] = 0 }
      for (let r = 2; r <= 14; r++) if (cnt[r] >= 4) { c0 -= 0.55 + (cnt[r] - 4) * 0.15; g.push({ type: 'bomb', main: ov(r), len: 1, n: cnt[r], power: cnt[r] * 100 + ov(r) }); cnt[r] = 0 }
      const d = dfs(cnt, w, 0, 0)
      return { c: c0 + d.c, g, d, cnt }
    }
    let best = run(nats)
    // 试着留出一手同花顺
    for (const s of 'SHCD') {
      const own = {}
      for (const c of nats) if (c.s === s) own[c.r] ||= c
      for (let i = 1; i <= 10; i++) {
        const f = [0, 1, 2, 3, 4].map((k) => own[nat(i + k)])
        if (!f.every(Boolean)) continue
        const x = run(nats.filter((c) => !f.includes(c)))
        x.c -= 0.72
        x.g.push({ type: 'sflush', main: i, len: 5, n: 5, power: 550 + i })
        if (x.c < best.c) best = x
      }
    }
    return { best, w }
  }
  let memo = new Map()
  function cost(hand) {
    const key = hand.map((c) => c.id).sort().join()
    if (memo.has(key)) return memo.get(key)
    if (memo.size > 20000) memo = new Map()
    const c = solve(hand).best.c
    memo.set(key, c)
    return c
  }
  const key = (t) => (isBomb(t) ? 14 : ['straight', 'tube', 'plate'].includes(t.type) ? t.main + 3 : t.main)
  function groups(hand) {
    const { best, w } = solve(hand)
    const g = best.g.slice()
    const cnt = best.cnt
    let p = best.d
    while (p.t) { g.push(p.t); const k = p.t.n / p.t.len; for (let i = 0; i < p.t.len; i++) cnt[nat(p.t.main + i)] -= k; p = p.sub }
    leaf(cnt, w, g)
    for (const o of g) o.k = key(o)
    return g.sort((a, b) => (a.power || 0) - (b.power || 0) || a.k - b.k)
  }
  const power = (t) => isBomb(t) ? 1 : t.type === 'single' ? cSingle(t.main) : t.type === 'pair' ? cPair(t.main) : t.type === 'triple' || t.type === 'triple2' ? cTri(t.main) : cRun(t.main)
  return {
    lv, wild, ov, bombRich: true, names: NAMES, classify, beats, gen, cost, groups, key, power, isBomb, val: (c) => ov(c.r),
    sort: (h) => h.sort((a, b) => ov(b.r) - ov(a.r) || 'SHCD'.indexOf(a.s) - 'SHCD'.indexOf(b.s)),
    arrange: (cs, t) => {
      const n = {}
      for (const c of cs) n[c.r] = (n[c.r] || 0) + 1
      const w = cs.filter(wild), o = cs.filter((c) => !wild(c))
      if (t.type === 'triple2') o.sort((a, b) => n[b.r] - n[a.r] || ov(b.r) - ov(a.r))
      else if (t.main === 1 && t.len > 1) o.sort((a, b) => (b.r === 14 ? 1 : b.r) - (a.r === 14 ? 1 : a.r))
      else o.sort((a, b) => b.r - a.r)
      return [...o, ...w]
    },
  }
}
