// 拉米类组合：同点组（≥3）与同花顺组（≥3，A 只作 1）
import { low, SUITS } from '../core/cards.js'
export const dw = (c) => Math.min(10, low(c))
export const deadSum = (cs) => cs.reduce((a, c) => a + dw(c), 0)

export function isMeld(cs) {
  if (cs.length < 3) return null
  if (cs.every((c) => c.r === cs[0].r)) return cs.length <= 4 ? 'set' : null
  if (!cs.every((c) => c.s === cs[0].s)) return null
  const v = cs.map(low).sort((a, b) => a - b)
  return v.every((x, i) => !i || x === v[i - 1] + 1) ? 'run' : null
}
function allMelds(hand) {
  const out = []
  const by = {}
  for (const c of hand) (by[c.r] ||= []).push(c)
  for (const g of Object.values(by)) {
    if (g.length >= 3) out.push(g.slice())
    if (g.length === 4) for (let i = 0; i < 4; i++) out.push(g.filter((_, k) => k !== i))
  }
  for (const s of SUITS) {
    const f = hand.filter((c) => c.s === s).sort((a, b) => low(a) - low(b))
    for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length && low(f[j]) === low(f[j - 1]) + 1; j++) if (j - i >= 2) out.push(f.slice(i, j + 1))
  }
  return out
}
/** 最优拆分：死木点数最小 */
export function best(hand) {
  const M = allMelds(hand).map((m) => ({ m, v: deadSum(m) })).sort((a, b) => b.v - a.v)
  const tot = deadSum(hand)
  let top = { v: 0, melds: [] }
  const used = new Set()
  const go = (i, v, picked) => {
    if (v > top.v) top = { v, melds: picked.slice() }
    for (let k = i; k < M.length; k++) {
      if (M[k].m.some((c) => used.has(c))) continue
      M[k].m.forEach((c) => used.add(c))
      picked.push(M[k].m)
      go(k + 1, v + M[k].v, picked)
      picked.pop()
      M[k].m.forEach((c) => used.delete(c))
    }
  }
  go(0, 0, [])
  const inM = new Set(top.melds.flat())
  return { melds: top.melds, dead: hand.filter((c) => !inM.has(c)).sort((a, b) => dw(b) - dw(a)), sum: tot - top.v }
}
export const canLay = (card, meld) => !!isMeld([...meld, card])
export function layoffs(dead, melds) {
  const left = dead.slice(), ms = melds.map((m) => m.slice()), laid = []
  for (let go = true; go; ) {
    go = false
    for (const c of left.slice().sort((a, b) => dw(b) - dw(a))) { const k = ms.findIndex((m) => canLay(c, m)); if (k >= 0) { ms[k].push(c); left.splice(left.indexOf(c), 1); laid.push({ c, k }); go = true } }
  }
  return { left, melds: ms, laid }
}
export const sortMeld = (m) => m.slice().sort((a, b) => low(a) - low(b) || (a.s < b.s ? -1 : 1))

/** 选弃牌：弃后死木最小；同分时看保留潜力与是否喂对手。danger(c) 越大越不想弃 */
export function pickDiscard(hand, { danger = () => 0, potential = 1, ban } = {}) {
  let bestC = null, bv = Infinity
  for (const c of hand) {
    if (c === ban) continue
    const rest = hand.filter((x) => x !== c)
    const b = best(rest)
    // 半成品：对子、同花相邻，留着有机会成组
    let pot = 0
    for (let i = 0; i < b.dead.length; i++) for (let j = i + 1; j < b.dead.length; j++) { const x = b.dead[i], y = b.dead[j]; if (x.r === y.r) pot += 2; else if (x.s === y.s && Math.abs(low(x) - low(y)) <= 2) pot += Math.abs(low(x) - low(y)) === 1 ? 2 : 1 }
    const v = b.sum - pot * potential + danger(c)
    if (v < bv) { bv = v; bestC = c }
  }
  return bestC
}
