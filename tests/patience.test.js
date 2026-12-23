import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gameOf, makeRng } from './util.js'

const start = async (id, level, seed = level + 1) => {
  const G = new (gameOf(id).cls)({ headless: true, level, rng: makeRng(seed) })
  await G.run()
  G.leave = () => {}
  G.tools()
  return G
}
const step = async (G) => {
  const h = await G.findHint()
  if (!h) return false
  const w = h.cards[0] && G.where(h.cards[0].id)
  if (h.to === 's' || w?.p.kind === 's') { G.tapStock(); return true }
  const cs = w.p.cards.slice(w.i), to = G.pile(h.to)
  assert.ok(G.canDrop(cs, to), `提示了一步不合法的走法：${h.tip}`)
  G.move(w.p, cs.length, to)
  return true
}
for (const [id, n] of [['klondike', 52], ['freecell', 52], ['spider', 104]]) for (const level of [0, 1, 2]) {
  test(`${id} 难度 ${level}：跟着提示走 150 步，牌不多不少，撤销能回到开局`, async () => {
    const G = await start(id, level)
    const first = G.snap()
    let k = 0
    for (; k < 150 && !G.isWon(); k++) {
      if (!(await step(G))) break
      const ids = G.piles.flatMap((p) => p.cards.map((c) => c.id))
      assert.equal(ids.length, n)
      assert.equal(new Set(ids).size, n)
    }
    assert.ok(k > 5)
    if (G.hist.length < 600) { while (G.hist.length) G.undo(); assert.equal(G.snap(), first) }
  })
}
test('空当接龙：跟着提示能通关', async () => {
  for (const level of [0, 1]) {
    const G = await start('freecell', level)
    let k = 0
    while (!G.isWon() && k++ < 400 && (await step(G)));
    assert.ok(G.isWon(), `难度 ${level} 走了 ${k} 步没通关`)
  }
})
