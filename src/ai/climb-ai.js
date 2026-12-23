// 出牌爬梯类的通用电脑：枚举能出的牌 → 看出完后“还差几手” → 结合敌我张数决定出不出

/**
 * view: { hand, prev(牌型)|null, prevBy, me, left:[各家余牌数], mate(i)->是否同队, must 能管必管, unseen:[未露面的牌] }
 * 只使用玩家本来就能看到的信息，任何难度都不偷看别人的手牌。
 */
export function choosePlay(R, view, level, rng) {
  const plays = R.gen(view.hand, view.prev)
  if (!plays.length) return null
  const { hand, prev, me, left } = view
  const all = plays.find((p) => p.length === hand.length)
  if (all) return all
  const n = left.length
  const foes = left.map((_, i) => i).filter((i) => i !== me && left[i] > 0 && !view.mate(i))
  const mates = left.map((_, i) => i).filter((i) => i !== me && left[i] > 0 && view.mate(i))
  const foeMin = Math.min(...foes.map((i) => left[i]))
  let nxt = (me + 1) % n
  while (left[nxt] === 0) nxt = (nxt + 1) % n
  const C = level >= 2 && R.control && view.unseen ? R.control(R.tally(view.unseen)) : undefined
  const base = R.cost(hand, C)
  const noise = level === 0 ? 1.7 : level === 1 ? 0.12 : 0
  // 简单：时常凭感觉出牌，不做整手规划
  if (level === 0 && rng.chance(0.3)) {
    if (prev && !view.must && rng.chance(0.4)) return null
    const plain = plays.filter((p) => !R.isBomb(R.classify(p, false, prev) || {}) && p.length <= 5)
    if (plain.length) return rng.pick(plain)
  }
  const scored = plays.map((cards) => {
    const t = R.classify(cards, cards.length === hand.length, prev) || { type: '?', main: 0, len: 1 }
    const rest = hand.filter((c) => !cards.includes(c))
    const after = R.cost(rest, C)
    const pw = C && t.type === 'single' ? C.s[t.main] : C && t.type === 'pair' ? C.p[t.main] : R.power(t)
    const bomb = R.isBomb(t)
    let s
    if (!prev) {
      s = -after + cards.length * 0.02
      if (bomb) s -= after < 0.6 ? 0 : 0.8
      if (level >= 1) {
        if (foeMin === 1 && t.type === 'single') s -= (1 - pw) * 1.6
        if (foeMin === 2 && t.type === 'pair') s -= (1 - pw) * 0.9
        // 下家是只剩一张的队友：送他走
        if (mates.includes(nxt) && left[nxt] === 1 && t.type === 'single') s += 3 - pw * 2
        if (mates.includes(nxt) && left[nxt] === 2 && t.type === 'pair') s += 1.6 - pw * 2
      }
    } else {
      s = base - after // 省下的手数
      const urgency = foeMin <= 1 ? 2.4 : foeMin <= 2 ? 1.7 : foeMin <= 4 ? 1 : foeMin <= 7 ? 0.45 : 0.1
      if (bomb) {
        // 炸弹：要么能一路走完，要么对手快走完了
        s = after < 0.55 ? 1.5 : after < 1.2 ? 0.5 : R.bombRich ? 0.35 - after * 0.42 : -1.1
        s += foeMin <= 2 ? 1.8 : foeMin <= 5 ? 1 : foeMin <= 8 ? 0.2 : -0.6
        if (R.power(prev) < 0.3 && foeMin > 5) s -= 0.4
        s -= (t.weight || 0) * 0.12
      } else {
        s -= pw * (foeMin > 9 ? 0.75 : foeMin > 5 ? 0.45 : 0.1)
        s += urgency * (0.55 + pw * 0.45)
        if (foeMin === 1 && prev.type === 'single') s += pw * 1.4
        if (after <= 0.1) s += 2
      }
      if (view.mate(view.prevBy)) {
        // 队友的牌：只在顺手过小牌且不破坏结构时才接
        if (level === 0) s -= 0.5
        else if (bomb) s -= 4
        else if (after <= 0.1) s += 0.5
        else {
          s -= urgency * 0.6 + 0.55 + R.power(prev) * 1.2 + (left[view.prevBy] <= 4 ? 1.2 : 0)
          if (R.power(t) < 0.25) s += 0.35
        }
      }
    }
    return { cards, t, s: s + (rng.next() - 0.5) * noise, after }
  })
  scored.sort((a, b) => b.s - a.s)
  let best = scored[0]
  const mayPass = !!prev && !view.must
  if (level >= 2 && R.groups && view.sim && hand.length + foes.concat(mates).reduce((x, i) => x + left[i], 0) <= (view.simMax || 60)) {
    const picked = rollout(R, view, scored, mayPass, rng, C)
    if (picked !== undefined) return picked
  }
  if (mayPass && best.s <= (level === 0 ? 0.1 : 0.02)) return null
  if (mayPass && level === 0 && rng.chance(0.12)) return null
  return best.cards
}

// —— 困难：按已知信息随机补全别家手牌，快速推演到底，选胜率最高的一手 ——
const isB = (g) => g.type === 'bomb' || g.type === 'rocket' || g.power > 0
const gBeat = (a, b) => (a.power > 0 || b.power > 0 ? (a.power || 0) > (b.power || 0) : a.type === 'rocket' ? true : b.type === 'rocket' ? false : a.type === 'bomb' ? b.type !== 'bomb' || a.main > b.main : a.type === b.type && a.len === b.len && a.main > b.main)

function playout(gs, turn, last, lastBy, mate, n) {
  const cnt = gs.map((g) => g.reduce((s, x) => s + x.n, 0))
  for (let step = 0; step < 160; step++) {
    if (cnt[turn] > 0) {
      const g = gs[turn]
      let foe = 99
      for (let i = 0; i < n; i++) if (i !== turn && cnt[i] > 0 && !mate(turn, i)) foe = Math.min(foe, cnt[i])
      let pick = -1
      if (!last || lastBy === turn) {
        // 领出：最弱的一组先走；对手报单时先走非单张或最大的单张
        let bs = 1e9
        for (let i = 0; i < g.length; i++) {
          const x = g[i]
          let s = x.k - x.n * 0.6 + (isB(x) ? 60 : 0)
          if (foe === 1 && x.type === 'single') s = 40 - x.k
          if (foe === 2 && x.type === 'pair') s += 20
          if (s < bs) { bs = s; pick = i }
        }
      } else {
        const pal = mate(turn, lastBy)
        for (let i = 0; i < g.length; i++) if (!isB(g[i]) && gBeat(g[i], last)) { pick = i; break }
        if (pal && pick >= 0 && g.length > 1 && (last.k > 10 || g[pick].k > 13)) pick = -1
        if (pick >= 0 && !pal && foe > 8 && g[pick].k >= 15 && g.length > 3) pick = -1
        if (pick < 0 && !pal) {
          if (last.type === 'single' && foe <= 4) {
            // 拆对子/三张去顶
            for (let i = g.length - 1; i >= 0; i--) if ((g[i].type === 'pair' || g[i].type === 'triple') && g[i].main > last.main) {
              const x = g[i]
              g.splice(i, 1, x.type === 'pair' ? { type: 'single', main: x.main, k: x.k, len: 1, n: 1 } : { type: 'pair', main: x.main, k: x.k, len: 1, n: 2 })
              cnt[turn]--
              last = { type: 'single', main: x.main, k: x.k, len: 1 }
              lastBy = turn
              pick = -2
              break
            }
          }
          if (pick === -1 && (foe <= 5 || g.length <= 2)) for (let i = 0; i < g.length; i++) if (isB(g[i]) && gBeat(g[i], last)) { pick = i; break }
        }
      }
      if (pick >= 0) {
        const x = g[pick]
        g.splice(pick, 1)
        cnt[turn] -= x.n
        last = x
        lastBy = turn
        if (cnt[turn] <= 0) return turn
      }
    }
    turn = (turn + 1) % n
    if (lastBy === turn) last = null
  }
  return -1
}

function rollout(R, view, scored, mayPass, rng, C) {
  const { me, left, hand } = view
  const n = left.length
  const cands = scored.slice(0, 5).map((x) => ({ cards: x.cards, t: x.t, prior: x.s, rest: hand.filter((c) => !x.cards.includes(c)) }))
  if (mayPass) cands.push({ cards: null, t: null, prior: 0.02, rest: hand })
  if (cands.length < 2) return cands[0]?.cards
  for (const c of cands) { c.g = R.groups(c.rest); c.w = 0; c.n = 0 }
  const pool = view.unseen.slice()
  const known = view.known || {} // 例如地主亮出的底牌
  const t0 = performance.now()
  const budget = view.budget ?? 160
  let it = 0
  while (it < 400 && (it < 12 || performance.now() - t0 < budget)) {
    it++
    const free = rng.shuffle(pool.filter((c) => !Object.values(known).some((k) => k.includes(c))))
    const hands = left.map((k, i) => {
      if (i === me) return null
      const h = (known[i] || []).slice(0, k)
      while (h.length < k && free.length) h.push(free.pop())
      return h
    })
    const groups = hands.map((h) => h && R.groups(h))
    for (const c of cands) {
      const gs = groups.map((g, i) => (i === me ? c.g.map((x) => ({ ...x })) : g.map((x) => ({ ...x }))))
      const w = playout(gs, (me + 1) % n, c.cards ? { ...c.t, k: R.key(c.t) } : view.prev && { ...view.prev, k: R.key(view.prev) }, c.cards ? me : view.prevBy, view.mates, n)
      c.n++
      if (w === me || (w >= 0 && view.mate(w))) c.w++
    }
  }
  const best = Math.max(...cands.map((c) => c.prior))
  for (const c of cands) c.v = c.w / c.n + Math.max(-0.35, (c.prior - best) * (view.priorW ?? 0.08))
  cands.sort((a, b) => b.v - a.v)
  return cands[0].cards
}
