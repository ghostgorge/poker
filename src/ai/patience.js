// 接龙求解器。牌编码：花色*13 + (点数 1–13 − 1)；花色 0♠ 1♥ 2♣ 3♦，红黑由奇偶区分
import { low } from '../core/cards.js'
const SI = { S: 0, H: 1, C: 2, D: 3 }
export const code = (c) => SI[c.s] * 13 + low(c) - 1
const su = (x) => (x / 13) | 0
const rk = (x) => (x % 13) + 1
const red = (x) => su(x) & 1
const fits = (x, y) => rk(x) + 1 === rk(y) && red(x) !== red(y)

/**
 * 空当接龙：加权最佳优先搜索。st = { t: number[][], f: number[4], c: number[] }
 * 返回第一步起的完整走法 [{from, to, n}]，from/to: 't3' 'c1' 'f'
 */
export function solveFreecell(st, cells, { nodes = 60000, ms = 700 } = {}) {
  const t0 = performance.now()
  const key = (s) => s.t.map((x) => x.join('.')).sort().join('|') + '#' + s.c.slice().sort((a, b) => a - b).join('.')
  const est = (s) => {
    let h = 52 - s.f[0] - s.f[1] - s.f[2] - s.f[3]
    h *= 2
    for (const col of s.t) {
      // 压在小牌上面的大牌越多越糟
      let mn = 99
      for (const x of col) { const r = rk(x); if (r > mn) h += 1; else mn = r }
      for (let i = 1; i < col.length; i++) if (!fits(col[i], col[i - 1])) h += 1
    }
    return h + s.c.length * 1.5
  }
  const auto = (s, path) => {
    // 安全的牌立即上基础堆
    for (let go = true; go; ) {
      go = false
      const ok = (x) => { if (s.f[su(x)] !== rk(x) - 1) return false; const r = rk(x), o = red(x) ? [0, 2] : [1, 3]; return r <= 2 || o.every((k) => s.f[k] >= r - 1) }
      s.t.forEach((col, i) => { const x = col[col.length - 1]; if (x !== undefined && ok(x)) { col.pop(); s.f[su(x)]++; path.push({ from: `t${i}`, to: 'f', n: 1, x }); go = true } })
      s.c.slice().forEach((x) => { if (ok(x)) { s.c.splice(s.c.indexOf(x), 1); s.f[su(x)]++; path.push({ from: 'c', to: 'f', n: 1, x }); go = true } })
    }
  }
  const start = { t: st.t.map((x) => x.slice()), f: st.f.slice(), c: st.c.slice() }
  const p0 = []
  auto(start, p0)
  const root = { s: start, path: p0, prev: null, d: 0 }
  const buckets = []
  const push = (n) => { const h = Math.min(400, Math.round(est(n.s) + n.d * 0.2)); (buckets[h] ||= []).push(n) }
  push(root)
  const seen = new Set([key(start)])
  let count = 0
  while (count++ < nodes) {
    if (count % 200 === 0 && performance.now() - t0 > ms) return null
    let i = 0
    while (i < buckets.length && !buckets[i]?.length) i++
    if (i >= buckets.length) return null
    const n = buckets[i].pop(), s = n.s
    if (s.f[0] + s.f[1] + s.f[2] + s.f[3] === 52) { const out = []; for (let q = n; q; q = q.prev) out.unshift(...q.path); return out }
    const free = cells - s.c.length, empty = s.t.filter((c) => !c.length).length
    const child = (fn, mv) => {
      const m = { t: s.t.map((x) => x.slice()), f: s.f.slice(), c: s.c.slice() }
      fn(m)
      const path = [mv]
      auto(m, path)
      const k = key(m)
      if (seen.has(k)) return
      seen.add(k)
      push({ s: m, path, prev: n, d: n.d + 1 })
    }
    for (let a = 0; a < 8; a++) {
      const col = s.t[a]
      if (!col.length) continue
      const x = col[col.length - 1]
      if (s.f[su(x)] === rk(x) - 1) child((m) => { m.t[a].pop(); m.f[su(x)]++ }, { from: `t${a}`, to: 'f', n: 1, x })
      let run = 1
      while (run < col.length && fits(col[col.length - run], col[col.length - run - 1])) run++
      let didEmpty = false
      for (let b = 0; b < 8; b++) {
        if (a === b) continue
        const dst = s.t[b]
        if (dst.length) {
          const y = dst[dst.length - 1], need = rk(y) - rk(x)
          if (need < 1 || need > run) continue
          const h = col[col.length - need]
          if (!fits(h, y) || need > (free + 1) * 2 ** empty) continue
          child((m) => m.t[b].push(...m.t[a].splice(-need)), { from: `t${a}`, to: `t${b}`, n: need, x: h })
        } else if (!didEmpty) {
          didEmpty = true
          const k = Math.min(run, (free + 1) * 2 ** (empty - 1))
          if (k < col.length) child((m) => m.t[b].push(...m.t[a].splice(-k)), { from: `t${a}`, to: `t${b}`, n: k, x: col[col.length - k] })
        }
      }
      if (free > 0) child((m) => m.c.push(m.t[a].pop()), { from: `t${a}`, to: 'c', n: 1, x })
    }
    for (const x of s.c) {
      if (s.f[su(x)] === rk(x) - 1) child((m) => { m.c.splice(m.c.indexOf(x), 1); m.f[su(x)]++ }, { from: 'c', to: 'f', n: 1, x })
      let didEmpty = false
      for (let b = 0; b < 8; b++) {
        const d = s.t[b]
        if (d.length ? fits(x, d[d.length - 1]) : !didEmpty) { if (!d.length) didEmpty = true; child((m) => { m.c.splice(m.c.indexOf(x), 1); m.t[b].push(x) }, { from: 'c', to: `t${b}`, n: 1, x }) }
      }
    }
  }
  return null
}

/** 克朗代克：带随机的贪心试玩，若能走通则此局必有解（用于“简单”发牌） */
export function klondikeWinnable(deck, rng, tries = 12) {
  for (let q = 0; q < tries; q++) if (playout(deck, rng)) return true
  return false
}
function playout(deck, rng) {
  const cs = deck.map(code)
  const down = [], up = []
  let p = 0
  for (let i = 0; i < 7; i++) { down.push(cs.slice(p, p + i)); up.push([cs[p + i]]); p += i + 1 }
  const talon = cs.slice(28), f = [0, 0, 0, 0]
  let idle = 0
  for (let step = 0; step < 400; step++) {
    let moved = false
    const flip = (i) => { if (!up[i].length && down[i].length) up[i].push(down[i].pop()) }
    const toF = (x) => f[su(x)] === rk(x) - 1
    const safe = (x) => { const r = rk(x); return r <= 2 || [0, 1, 2, 3].every((k) => (k & 1) === red(x) || f[k] >= r - 2) }
    for (let i = 0; i < 7; i++) { const x = up[i][up[i].length - 1]; if (x !== undefined && toF(x) && (safe(x) || rng.chance(0.6))) { up[i].pop(); f[su(x)]++; flip(i); moved = true } }
    // 翻暗牌优先
    const ord = [0, 1, 2, 3, 4, 5, 6].sort((a, b) => down[b].length - down[a].length + rng.next() - 0.5)
    for (const i of ord) {
      if (!up[i].length) continue
      const h = up[i][0]
      if (!down[i].length && rk(h) === 13) continue
      if (!down[i].length && rng.chance(0.6)) continue
      const j = [0, 1, 2, 3, 4, 5, 6].find((k) => k !== i && (up[k].length ? fits(h, up[k][up[k].length - 1]) : !down[k].length && rk(h) === 13))
      if (j !== undefined) { up[j].push(...up[i].splice(0)); flip(i); moved = true; break }
    }
    if (!moved) {
      const start = rng.int(Math.max(1, talon.length))
      for (let k = 0; k < talon.length && !moved; k++) {
        const q = (start + k) % talon.length, x = talon[q]
        if (toF(x)) { f[su(x)]++; talon.splice(q, 1); moved = true; break }
        const j = [0, 1, 2, 3, 4, 5, 6].find((c) => (up[c].length ? fits(x, up[c][up[c].length - 1]) : !down[c].length && rk(x) === 13))
        if (j !== undefined && (rng.chance(0.75))) { up[j].push(x); talon.splice(q, 1); moved = true }
      }
    }
    if (f[0] + f[1] + f[2] + f[3] === 52) return true
    if (!moved && ++idle > 6) return false
    if (moved) idle = 0
  }
  return false
}
