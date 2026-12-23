// 斗地主系牌型：识别、比较、枚举，以及“还要几手才能走完”的拆牌估值
// v：比较用点数，3–14 照旧，2 → 15，小王 16，大王 17；15 以上不能进顺子
export const V = (c) => (c.r === 2 ? 15 : c.r)
export const count = (cards) => {
  const n = new Array(18).fill(0)
  for (const c of cards) n[V(c)]++
  return n
}
export const NAMES = {
  single: '单张', pair: '对子', triple: '三张', triple1: '三带一', triple2: '三带二', straight: '顺子', pairs: '连对',
  plane: '飞机', plane1: '飞机带单', plane2: '飞机带对', planeX: '飞机', four2: '四带二', four22: '四带两对', bomb: '炸弹', rocket: '王炸',
}

/** flags: tri1/tri2/tri0 是否允许、minPairs 连对最少几对、four 是否允许四带二、loose 最后一手可少带 */
export const DDZ = { tri0: true, tri1: true, tri2: true, minPairs: 3, four: true }
export const PDK = { tri0: false, tri1: false, tri2: true, minPairs: 2, four: false, loose: true }

const run = (vs) => vs[vs.length - 1] <= 14 && vs.every((v, i) => !i || v === vs[i - 1] + 1)

export function classify(cards, F = DDZ, last = false) {
  const n = cards.length
  if (!n) return null
  const cnt = count(cards)
  const vs = []
  for (let v = 3; v <= 17; v++) if (cnt[v]) vs.push(v)
  const max = Math.max(...vs.map((v) => cnt[v]))
  const mk = (type, main, len = 1) => ({ type, main, len, n })
  if (n === 1) return mk('single', vs[0])
  if (n === 2 && cnt[16] && cnt[17]) return mk('rocket', 17)
  if (vs.length === 1) {
    if (n === 2) return mk('pair', vs[0])
    if (n === 3) return F.tri0 || (F.loose && last) ? mk('triple', vs[0]) : null
    if (n === 4) return mk('bomb', vs[0])
  }
  if (max === 1 && n >= 5 && run(vs)) return mk('straight', vs[0], n)
  if (max === 2 && n >= F.minPairs * 2 && vs.every((v) => cnt[v] === 2) && run(vs)) return mk('pairs', vs[0], n / 2)
  // 三张系：从最长、最大的连续三张找起
  const tri = vs.filter((v) => cnt[v] >= 3)
  if (tri.length) {
    for (let k = tri.length; k >= 1; k--) {
      for (let i = tri.length - k; i >= 0; i--) {
        const seg = tri.slice(i, i + k)
        if (k > 1 && !run(seg)) continue
        const rest = n - 3 * k
        const P = k > 1
        if (rest === 0 && (P ? F.tri0 || (F.loose && last) : false)) return mk('plane', seg[0], k)
        if (rest === k && F.tri1) return mk(P ? 'plane1' : 'triple1', seg[0], k)
        if (rest === 2 * k && F.tri2) {
          const left = cnt.slice()
          for (const v of seg) left[v] -= 3
          if (F.loose || left.every((x) => x % 2 === 0)) return mk(P ? 'plane2' : 'triple2', seg[0], k)
        }
        if (F.loose && last && rest < 2 * k) return mk(P ? 'plane2' : 'triple2', seg[0], k)
      }
    }
  }
  if (F.four && max === 4) {
    const q = vs.filter((v) => cnt[v] === 4).pop()
    if (n === 6) return mk('four2', q)
    if (n === 8 && vs.every((v) => cnt[v] % 2 === 0)) return mk('four22', q)
  }
  return null
}

export function beats(a, b) {
  if (!b) return true
  if (a.type === 'rocket') return true
  if (b.type === 'rocket') return false
  if (a.type === 'bomb') return b.type !== 'bomb' || a.main > b.main
  return a.type === b.type && a.len === b.len && a.main > b.main
}

// —— 拆牌估值 ——
// 每一手的“控制力”= 打出去后大概率没人管的程度；cost = Σ(1 − 控制力)，即预计要额外夺回几次牌权
const cSingle = (v) => (v >= 17 ? 1 : v === 16 ? 0.86 : v === 15 ? 0.62 : v === 14 ? 0.3 : v === 13 ? 0.14 : (v - 3) * 0.011)
const cPair = (v) => (v === 15 ? 0.95 : v === 14 ? 0.68 : v === 13 ? 0.42 : v === 12 ? 0.27 : 0.05 + (v - 3) * 0.015)
const cTri = (v) => (v >= 14 ? 0.95 : v >= 12 ? 0.7 : 0.3 + (v - 3) * 0.035)
const STATIC = {
  s: Array.from({ length: 18 }, (_, v) => cSingle(v)),
  p: Array.from({ length: 18 }, (_, v) => cPair(v)),
  t: Array.from({ length: 18 }, (_, v) => cTri(v)),
  memo: new Map(),
}
/** 记牌：按还没露面的牌重新估计控制力（unseen 为各点数剩余张数） */
export function controlFrom(unseen) {
  const s = [], p = [], t = []
  let us = 0, up = 0, ut = 0
  for (let v = 17; v >= 0; v--) {
    s[v] = us === 0 ? 1 : Math.max(cSingle(v), 0.92 * 0.62 ** us)
    p[v] = up === 0 ? 0.97 : Math.max(cPair(v) * 0.9, 0.9 * 0.6 ** up)
    t[v] = ut === 0 ? 0.97 : Math.max(cTri(v), 0.9 * 0.78 ** ut)
    const n = unseen[v] || 0
    us += n
    if (n >= 2 && v <= 15) up += n >= 3 ? 1 : 0.6
    if (n >= 3 && v <= 15) ut += n === 4 ? 0.7 : 0.4
  }
  return { s, p, t, memo: new Map() }
}
const cRun = (v, len, base) => Math.min(0.95, base + (v - 3) * 0.045 + (len - 5) * 0.05)

function leaf(cnt, F, C, groups) {
  let cost = 0
  const singles = [], pairs = []
  let slots = 0
  if (cnt[16] && cnt[17]) { cost -= 0.95; groups?.push({ t: 'rocket', v: 17 }) }
  else if (cnt[16]) singles.push(16)
  else if (cnt[17]) singles.push(17)
  for (let v = 3; v <= 15; v++) {
    const n = cnt[v]
    if (n === 4) { cost -= 0.62; groups?.push({ t: 'bomb', v }) }
    else if (n === 3) { cost += 1 - C.t[v]; slots++; groups?.push({ t: 'triple', v }) }
    else if (n === 2) pairs.push(v)
    else if (n === 1) singles.push(v)
  }
  return cost + kick(singles, pairs, slots, F, C, groups)
}
/** 三张可以顺手带走小单牌/小对子，剩下的才需要单独走 */
function kick(singles, pairs, slots, F, C, groups) {
  singles.sort((a, b) => a - b)
  let si = 0, pi = 0, cost = 0
  while (slots > 0) {
    const sOK = (F.tri1 || F.loose) && si < singles.length && singles[si] < 15
    const pOK = F.tri2 && pi < pairs.length && pairs[pi] < 14
    if (sOK && (!pOK || singles[si] <= pairs[pi] + 2)) { groups?.push({ t: 'k1', v: singles[si] }); si += 1; if (F.loose) { if (si < singles.length && singles[si] < 15) { groups?.push({ t: 'k1', v: singles[si] }); si++ } } }
    else if (pOK) { groups?.push({ t: 'k2', v: pairs[pi] }); pi++ }
    else { if (!F.tri0) cost += 0.15; }
    slots--
  }
  for (; si < singles.length; si++) { cost += 1 - C.s[singles[si]]; groups?.push({ t: 'single', v: singles[si] }) }
  for (; pi < pairs.length; pi++) { cost += 1 - C.p[pairs[pi]]; groups?.push({ t: 'pair', v: pairs[pi] }) }
  return cost
}

export function planCost(cnt, F = DDZ, C = STATIC) {
  const memo = C.memo
  const key = cnt.join('') + (F.minPairs === 2 ? 'p' : '')
  const hit = memo.get(key)
  if (hit !== undefined) return hit
  if (memo.size > 60000) memo.clear()
  const c = search(cnt.slice(), F, C, 0, 0).cost
  memo.set(key, c)
  return c
}
/** 在“先拿走哪些顺子/连对/飞机”的组合里找最省手数的拆法 */
function search(cnt, F, C, from, depth) {
  let best = { cost: leaf(cnt, F, C), take: null, next: null }
  if (depth >= 4) return best
  // 用 (类型, 起点, 长度) 的字典序避免重复排列
  const consider = (code, t, v, len, need, c) => {
    for (let i = 0; i < len; i++) cnt[v + i] -= need
    const sub = search(cnt, F, C, code, depth + 1)
    for (let i = 0; i < len; i++) cnt[v + i] += need
    if (sub.cost + c < best.cost - 1e-9) best = { cost: sub.cost + c, take: { t, v, len }, next: sub }
  }
  for (let v = 3; v <= 13; v++) {
    let e = v
    while (e <= 14 && cnt[e] >= 3) e++
    for (let len = 2; len <= e - v; len++) {
      const code = 100 + v * 16 + len
      if (code < from) continue
      // 飞机可带翅膀，按每组再省下一手小牌折算
      consider(code, 'plane', v, len, 3, 1 - 0.7 - 0.55 * len)
    }
  }
  for (let v = 3; v <= 14 - F.minPairs + 1; v++) {
    let e = v
    while (e <= 14 && cnt[e] >= 2) e++
    for (let len = F.minPairs; len <= e - v; len++) {
      const code = 1000 + v * 16 + len
      if (code >= from) consider(code, 'pairs', v, len, 2, 1 - cRun(v, len + 3, 0.42))
    }
  }
  for (let v = 3; v <= 10; v++) {
    let e = v
    while (e <= 14 && cnt[e] >= 1) e++
    for (let len = 5; len <= e - v; len++) {
      const code = 2000 + v * 16 + len
      if (code >= from) consider(code, 'straight', v, len, 1, 1 - cRun(v, len, 0.3))
    }
  }
  return best
}

/** 具体拆成哪些组（快速推演时按组出牌） */
export function planGroups(hand, F = DDZ, C = STATIC) {
  const cnt = count(hand)
  const s = search(cnt.slice(), F, C, 0, 0)
  const groups = []
  let p = s
  while (p.take) {
    groups.push(p.take)
    const need = p.take.t === 'plane' ? 3 : p.take.t === 'pairs' ? 2 : 1
    for (let i = 0; i < p.take.len; i++) cnt[p.take.v + i] -= need
    p = p.next
  }
  leaf(cnt, F, C, groups)
  return groups
}

// —— 枚举可出的牌 ——
export function genPlays(hand, prev, F = DDZ) {
  const by = Array.from({ length: 18 }, () => [])
  for (const c of hand) by[V(c)].push(c)
  const cnt = by.map((x) => x.length)
  const out = []
  const take = (v, k) => by[v].slice(0, k)
  const chain = (v, len, k) => { const r = []; for (let i = 0; i < len; i++) r.push(...take(v + i, k)); return r }
  const want = (t) => !prev || prev.type === t
  const lo = (t) => (prev && prev.type === t ? prev.main + 1 : 3)

  const kickers = (used, k, size) => {
    // 挑最不值钱的翅膀：优先本来就落单的小牌
    const c = cnt.slice()
    for (const x of used) c[V(x)]--
    const cand = []
    for (let v = 3; v <= 17; v++) {
      if (c[v] >= size) cand.push({ v, w: v + (c[v] === size ? 0 : c[v] === 4 ? 30 : 7) + (v >= 15 ? 12 : 0) })
    }
    cand.sort((a, b) => a.w - b.w)
    const r = []
    const usedIds = new Set(used.map((x) => x.id))
    const avail = (v) => by[v].filter((x) => !usedIds.has(x.id))
    for (const { v } of cand) { if (r.length >= k * size) break; r.push(...avail(v).slice(0, size)) }
    if (size === 1 && r.length < k) for (const { v } of cand) for (const x of avail(v)) if (r.length < k && !r.includes(x)) r.push(x)
    return r.length === k * size ? r : null
  }

  if (want('single')) for (let v = lo('single'); v <= 17; v++) if (cnt[v]) out.push(take(v, 1))
  if (want('pair')) for (let v = lo('pair'); v <= 15; v++) if (cnt[v] >= 2) out.push(take(v, 2))
  for (let v = 3; v <= 15; v++) {
    if (cnt[v] < 3) continue
    const t = take(v, 3)
    if (F.tri0 && want('triple') && v >= lo('triple')) out.push(t)
    if (F.tri1 && want('triple1') && v >= lo('triple1')) { const k = kickers(t, 1, 1); if (k) out.push([...t, ...k]) }
    if (F.tri2 && want('triple2') && v >= lo('triple2')) {
      if (F.loose) { const k = kickers(t, 2, 1); if (k) out.push([...t, ...k]) }
      else { const k = kickers(t, 1, 2); if (k) out.push([...t, ...k]) }
    }
  }
  const chains = (type, need, min, wing) => {
    if (!want(type)) return
    for (let v = lo(type); v <= 14; v++) {
      let e = v
      while (e <= 14 && cnt[e] >= need) e++
      for (let len = min; len <= e - v; len++) {
        if (prev && len !== prev.len) continue
        const core = chain(v, len, need)
        if (!wing) out.push(core)
        else { const k = wing === 'loose' ? kickers(core, len * 2, 1) : kickers(core, len, wing); if (k) out.push([...core, ...k]) }
      }
    }
  }
  chains('straight', 1, 5)
  chains('pairs', 2, F.minPairs)
  if (F.tri0) chains('plane', 3, 2)
  if (F.tri1) chains('plane1', 3, 2, 1)
  if (F.tri2) chains('plane2', 3, 2, F.loose ? 'loose' : 2)
  if (F.four) for (let v = 3; v <= 15; v++) if (cnt[v] === 4) {
    if (want('four2') && v >= lo('four2')) { const k = kickers(take(v, 4), 2, 1); if (k) out.push([...take(v, 4), ...k]) }
    if (want('four22') && v >= lo('four22')) { const k = kickers(take(v, 4), 2, 2); if (k) out.push([...take(v, 4), ...k]) }
  }
  if (prev?.type !== 'rocket') {
    for (let v = prev?.type === 'bomb' ? prev.main + 1 : 3; v <= 15; v++) if (cnt[v] === 4) out.push(take(v, 4))
    if (cnt[16] && cnt[17]) out.push([by[16][0], by[17][0]])
  }
  // 最后一手可以少带（跑得快）
  if (!prev || F.loose) { const w = classify(hand, F, true); if (w && beats(w, prev)) out.push(hand.slice()) }
  const seen = new Set()
  return out.filter((p) => {
    const c = classify(p, F, p.length === hand.length)
    if (!c || !beats(c, prev)) return false
    const k = p.map((x) => x.id).sort().join()
    return !seen.has(k) && seen.add(k)
  })
}


/** 供快速推演用的“一手一手”列表 */
function toGroups(hand, F) {
  const g = planGroups(hand, F)
  const out = []
  let tri = []
  for (const x of g) {
    if (x.t === 'triple') { const o = { type: 'triple', main: x.v, len: 1, n: 3 }; out.push(o); tri.push(o) }
    else if (x.t === 'k1') { const o = tri.find((y) => y.type === 'triple'); if (o) { o.type = 'triple1'; o.n = 4 } else out.push({ type: 'single', main: x.v, len: 1, n: 1 }) }
    else if (x.t === 'k2') { const o = tri.find((y) => y.type === 'triple'); if (o) { o.type = 'triple2'; o.n = 5 } else out.push({ type: 'pair', main: x.v, len: 1, n: 2 }) }
    else if (x.t === 'bomb') out.push({ type: 'bomb', main: x.v, len: 1, n: 4 })
    else if (x.t === 'rocket') out.push({ type: 'rocket', main: 17, len: 1, n: 2 })
    else if (x.t === 'plane') out.push({ type: 'plane', main: x.v, len: x.len, n: 3 * x.len })
    else if (x.t === 'pairs') out.push({ type: 'pairs', main: x.v, len: x.len, n: 2 * x.len })
    else if (x.t === 'straight') out.push({ type: 'straight', main: x.v, len: x.len, n: x.len })
    else out.push({ type: x.t, main: x.v, len: 1, n: x.t === 'pair' ? 2 : 1 })
  }
  // 小单张塞进飞机翅膀
  for (const p of out.filter((o) => o.type === 'plane')) {
    const wings = out.filter((o) => o.type === 'single' && o.main < 14).sort((a, b) => a.main - b.main).slice(0, p.len)
    if (F.tri1 && wings.length === p.len) { p.type = 'plane1'; p.n += p.len; for (const w of wings) out.splice(out.indexOf(w), 1) }
  }
  for (const o of out) o.k = o.main
  return out.sort((a, b) => a.main - b.main)
}

export const makeRules = (F) => ({
  F,
  names: NAMES,
  val: V,
  classify: (cs, last) => classify(cs, F, last),
  beats,
  gen: (hand, prev) => genPlays(hand, prev, F),
  cost: (hand, C) => planCost(count(hand), F, C),
  control: controlFrom,
  tally: count,
  groups: (hand) => toGroups(hand, F),
  key: (t) => t.main,
  isBomb: (t) => t.type === 'bomb' || t.type === 'rocket',
  power: (t) => (t.type === 'single' ? cSingle(t.main) : t.type === 'pair' ? cPair(t.main) : t.type === 'bomb' || t.type === 'rocket' ? 1 : t.main >= 14 ? 0.8 : 0.2),
  sort: (hand) => hand.sort((a, b) => V(b) - V(a) || 'SHCD'.indexOf(a.s) - 'SHCD'.indexOf(b.s)),
})
