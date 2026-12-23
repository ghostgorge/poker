import { GAMES, gameOf } from '../src/games/index.js'
import { makeRng } from '../src/core/rng.js'

export { GAMES, gameOf, makeRng }

/** 无界面跑若干局，返回玩法实例和每局结算 */
export async function play(id, { level = 1, rounds = 2, seed = 1, options = {}, onTick, before, ms = 20000 } = {}) {
  const meta = gameOf(id)
  const results = []
  const G = new meta.cls({ headless: true, level, options, rng: makeRng(seed), maxRounds: rounds })
  G.simBudget = 3
  const finish = G.finish.bind(G)
  G.finish = async (r) => { results.push(r); await finish(r) }
  G.onTick = () => onTick?.(G)
  before?.(G)
  const t = setTimeout(() => G.kill(), ms)
  await G.run()
  clearTimeout(t)
  return { G, results, meta }
}
