// 升级（两副牌）：主副牌分组、对子/拖拉机拆解、跟牌约束与比较
export const isPoint = (c) => (c.r === 5 ? 5 : c.r === 10 || c.r === 13 ? 10 : 0)

export function makeRules(lv, trump) {
  const group = (c) => (c.s === 'J' || c.r === lv || c.s === trump ? 'T' : c.s)
  const idx = (r) => (r > lv ? r - 3 : r - 2) // 去掉级牌后的连续序号 0..11
  const ord = (c) => {
    if (c.s === 'J') return (c.r === 17 ? 15 : 14) - (trump ? 0 : 1)
    if (c.r === lv) return trump && c.s === trump ? 13 : 12
    return idx(c.r)
  }
  const key = (c) => c.s + c.r
  const sorted = (cs) => cs.slice().sort((a, b) => ord(b) - ord(a) || (a.s < b.s ? -1 : a.s > b.s ? 1 : 0))

  /** 拆成 [{ k: 对数(0=单张), top: 序号, cards }]，拖拉机优先 */
  function parts(cards) {
    const by = {}
    for (const c of cards) (by[key(c)] ||= []).push(c)
    const pairs = [], out = []
    for (const g of Object.values(by)) { if (g.length >= 2) pairs.push(g.slice(0, 2)); else out.push({ k: 0, top: ord(g[0]), cards: g }) }
    pairs.sort((a, b) => ord(b[0]) - ord(a[0]))
    const used = new Set()
    for (let i = 0; i < pairs.length; i++) {
      if (used.has(i)) continue
      const run = [i]
      let o = ord(pairs[i][0])
      for (let j = i + 1; j < pairs.length; j++) { if (used.has(j)) continue; const q = ord(pairs[j][0]); if (q === o - 1) { run.push(j); o = q } }
      run.forEach((x) => used.add(x))
      out.push({ k: run.length, top: ord(pairs[i][0]), cards: run.flatMap((x) => pairs[x]) })
    }
    return out.sort((a, b) => b.k - a.k || b.top - a.top)
  }
  const kind = (p) => (p.k === 0 ? '单张' : p.k === 1 ? '对子' : `拖拉机`)

  /** 领出的牌：同组即可；多于一个部件就是甩牌 */
  function readLead(cards) {
    if (!cards.length) return null
    const g = group(cards[0])
    if (!cards.every((c) => group(c) === g)) return null
    const ps = parts(cards)
    return { g, n: cards.length, parts: ps, pairs: ps.reduce((a, p) => a + p.k, 0), tract: Math.max(0, ...ps.map((p) => (p.k >= 2 ? p.k : 0))) }
  }
  const pairCount = (ps) => ps.reduce((a, p) => a + p.k, 0)

  /** 甩牌里能被某家同组管住的最小部件；没有则返回 null */
  function throwFail(lead, others) {
    if (lead.parts.length === 1) return null
    const bad = lead.parts.filter((p) => others.some((h) => {
      const q = parts(h.filter((c) => group(c) === lead.g))
      if (p.k === 0) return q.some((x) => x.top > p.top)
      return q.some((x) => x.k >= p.k && x.top > p.top)
    }))
    return bad.length ? bad.sort((a, b) => a.k - b.k || a.top - b.top)[0] : null
  }

  function canFollow(cards, hand, lead) {
    if (cards.length !== lead.n) return `要跟 ${lead.n} 张`
    const mine = hand.filter((c) => group(c) === lead.g)
    const inG = cards.filter((c) => group(c) === lead.g)
    const must = Math.min(mine.length, lead.n)
    if (inG.length < must) return `还有${lead.g === 'T' ? '主牌' : '同门牌'}，必须先跟`
    if (mine.length >= lead.n) {
      const have = parts(mine), play = parts(inG)
      if (pairCount(play) < Math.min(lead.pairs, pairCount(have))) return '有对子要跟对子'
      if (lead.tract) { const a = Math.max(0, ...have.map((p) => p.k)), b = Math.max(0, ...play.map((p) => p.k)); if (b < Math.min(a, lead.tract) && a >= 2) return '有拖拉机要跟拖拉机' }
    }
    return ''
  }

  /** 以 lead 的结构衡量一手牌；结构不符返回 -1，否则返回比较值（主牌 +100） */
  function strength(cards, lead) {
    const g = group(cards[0])
    if (!cards.every((c) => group(c) === g) || (g !== lead.g && g !== 'T')) return -1
    const pool = parts(cards).map((p) => ({ k: p.k, top: p.top }))
    let main = -1
    for (const q of lead.parts) {
      if (q.k === 0) { if (main < 0) main = Math.max(...cards.map(ord)); continue }
      const i = pool.findIndex((p) => p.k >= q.k)
      if (i < 0) return -1
      if (main < 0) main = pool[i].top
      const p = pool[i]
      if (p.k === q.k) pool.splice(i, 1)
      else { p.k -= q.k; p.top -= q.k; pool.sort((a, b) => b.k - a.k || b.top - a.top) }
    }
    return main + (g === 'T' ? 100 : 0)
  }

  /** 按偏好构造一手合法跟牌：val(c) 越小越先出 */
  function follow(hand, lead, val) {
    const mine = hand.filter((c) => group(c) === lead.g)
    const pick = []
    const add = (cs) => { for (const c of cs) if (!pick.includes(c)) pick.push(c) }
    if (mine.length <= lead.n) {
      add(mine)
      const rest = hand.filter((c) => !pick.includes(c)).sort((a, b) => val(a) - val(b))
      add(rest.slice(0, lead.n - pick.length))
      return pick
    }
    const ps = parts(mine)
    let need = lead.pairs
    if (lead.tract) {
      const t = ps.filter((p) => p.k >= 2).sort((a, b) => (b.k >= lead.tract) - (a.k >= lead.tract) || val(a.cards[0]) - val(b.cards[0]))[0]
      if (t) { const k = Math.min(t.k, lead.tract); const seg = t.cards.slice(t.cards.length - 2 * k); add(seg); need -= k }
    }
    if (need > 0) {
      const prs = []
      for (const p of ps) for (let i = 0; i < p.k; i++) { const two = p.cards.slice(2 * i, 2 * i + 2); if (!pick.includes(two[0])) prs.push(two) }
      prs.sort((a, b) => val(a[0]) - val(b[0]))
      for (const two of prs) { if (need <= 0 || pick.length + 2 > lead.n) break; add(two); need-- }
    }
    const inPair = new Set(ps.filter((p) => p.k).flatMap((p) => p.cards))
    const rest = mine.filter((c) => !pick.includes(c)).sort((a, b) => val(a) + (inPair.has(a) ? 3 : 0) - val(b) - (inPair.has(b) ? 3 : 0))
    add(rest.slice(0, lead.n - pick.length))
    return pick
  }

  /** 找能压过 best 的最省的一手（同门更大，或断门用主牌杀） */
  function winning(hand, lead, best) {
    const mine = hand.filter((c) => group(c) === lead.g)
    const g = mine.length ? lead.g : 'T'
    if (mine.length && mine.length < lead.n) return null
    const pool = hand.filter((c) => group(c) === g)
    if (pool.length < lead.n) return null
    const ps = parts(pool)
    if (lead.parts.length === 1) {
      const q = lead.parts[0]
      let opt = null
      const tryIt = (cs) => { const s = strength(cs, lead); if (s > best && (!opt || s < opt.s) && !canFollow(cs, hand, lead)) opt = { cs, s } }
      if (q.k === 0) for (const c of pool) tryIt([c])
      else for (const p of ps) for (let i = 0; i + q.k <= p.k; i++) tryIt(p.cards.slice(2 * i, 2 * (i + q.k)))
      return opt
    }
    // 甩牌：只有断门且主牌结构齐全时才能杀
    if (g !== 'T' || lead.g === 'T') return null
    const cs = []
    const left = ps.map((p) => ({ k: p.k, cards: p.cards.slice() }))
    for (const q of lead.parts.filter((x) => x.k)) { const p = left.filter((x) => x.k >= q.k).pop(); if (!p) return null; cs.push(...p.cards.splice(-2 * q.k)); p.k -= q.k }
    const singles = pool.filter((c) => !cs.includes(c)).sort((a, b) => ord(a) - ord(b)).slice(0, lead.n - cs.length)
    cs.push(...singles)
    const s = cs.length === lead.n ? strength(cs, lead) : -1
    return s > best ? { cs, s } : null
  }
  const SO = { S: 4, H: 3, C: 2, D: 1 }
  const sort = (h) => h.sort((a, b) => (group(b) === 'T') - (group(a) === 'T') || (group(a) === 'T' ? ord(b) - ord(a) || SO[b.s] - SO[a.s] : SO[b.s] - SO[a.s] || ord(b) - ord(a)))
  return { lv, trump, group, ord, parts, kind, readLead, throwFail, canFollow, strength, follow, winning, sort, sorted }
}
